---
name: durable-quotas
description: >-
  Operator-pluggable durable quotas for MCP tools/call via the
  server.setMcpQuotaHandler registration hook, with a race-safe counter pattern.
metadata:
  mode: generate
  sources:
    - reference/v5/mcp/configuration.md#Durable quota handler
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: 648a926c342149b6
---

# Durable Quotas for MCP Tools

Instructions for the agent to implement operator-pluggable durable quota enforcement for `tools/call` via `server.setMcpQuotaHandler`, backed by an internal table with a race-safe counter pattern.

## When to Use

Apply this rule when you need persistent, cross-restart quota enforcement for cost-bearing MCP tools (such as LLM-backed operations) that in-memory rate limiting cannot provide. Use this when per-identity call budgets must survive worker restarts or span multiple workers. See [rate-limiting.md](rate-limiting.md) for in-memory bucket rate limiting, which complements but does not replace durable quotas.

## How It Works

1. **Define an internal counter table**: Create a `@table` type with no `@export` directive so it is invisible to every transport. Clients cannot read or reset it.

   ```graphql
   # schema.graphql
   type QuotaCounter @table {
   	id: ID @primaryKey
   	used: Int
   }
   ```

2. **Export only the cost-bearing tool resource**: The public surface is the exported `Resource` class. The quota policy is never itself an exposed resource.

   ```javascript
   export class Answerer extends Resource {
   	static mcpTools = [{ name: 'answer', description: 'Answer a question', method: 'doAnswer' }];
   	async doAnswer(args) {
   		return { answered: args?.q ?? '' };
   	}
   }
   ```

3. **Register the quota handler with `server.setMcpQuotaHandler`**: Call this once in `resources.js`. The handler receives `{ identity, tool, user, profile, sessionId }` before each admitted `tools/call`.
   - Return `true` (or any truthy non-object) to allow the call.
   - Return `{ allowed: false, message?, retryAfterSeconds? }` to deny. Denials surface as an `isError` tool result with `kind: 'quota_exceeded'` plus your `message` and `retryAfterSeconds`.
   - Pass `undefined` to clear the handler.
   - Registration is opt-in: no handler means all calls are allowed.

   ```javascript
   const DAILY_LIMIT = 100;

   server.setMcpQuotaHandler(async ({ identity, tool, user, profile, sessionId }) => {
   	if (profile !== 'application') return true; // gate per profile in code
   	const id = identity ?? 'unknown';
   	const existing = await tables.QuotaCounter.get(id);
   	const used = (existing?.used ?? 0) + 1;
   	await tables.QuotaCounter.put({ id, used });
   	if (used > DAILY_LIMIT) {
   		return { allowed: false, message: 'daily quota reached', retryAfterSeconds: 3600 };
   	}
   	return true;
   });
   ```

4. **Keep the storage table unexported**: Because the policy is a plain function and not a Resource, it exposes no `update_/delete_` MCP tools or REST surface — unlike an exported class, whose inherited CRUD would let a permitted client reset its own counter. Keep the storage table unexported (no `@export`), as above, so it stays off every transport.

5. **Make the read-modify-write atomic for production**: The naive `get` → increment → `put` pattern above can undercount under concurrency. The handler may run concurrently for the same identity — both within a worker (interleaving across `await` boundaries) and across workers. Use a transaction that serializes conflicting writers, a compare-and-set retry loop, or a store with native atomic increments to make the read-modify-write safe.

6. **Rely on Fail-closed semantics**: If the handler throws, Harper **denies** the call. The raw error goes to the server log only; the client receives a sanitized message. Do not suppress exceptions — a quota handler that silently disables itself on a bug provides no cost protection.

## Examples

Full end-to-end setup in `resources.js` with an internal counter table:

```graphql
# schema.graphql — internal only, no @export
type QuotaCounter @table {
	id: ID @primaryKey
	used: Int
}
```

```javascript
// resources.js
const DAILY_LIMIT = 100;

export class Answerer extends Resource {
	static mcpTools = [{ name: 'answer', description: 'Answer a question', method: 'doAnswer' }];
	async doAnswer(args) {
		return { answered: args?.q ?? '' };
	}
}

server.setMcpQuotaHandler(async ({ identity, tool, user, profile, sessionId }) => {
	if (profile !== 'application') return true;
	const id = identity ?? 'unknown';
	const existing = await tables.QuotaCounter.get(id);
	const used = (existing?.used ?? 0) + 1;
	await tables.QuotaCounter.put({ id, used });
	if (used > DAILY_LIMIT) {
		return { allowed: false, message: 'daily quota reached', retryAfterSeconds: 3600 };
	}
	return true;
});
```

## Notes

- `identity` may be `undefined` when no socket IP or header value is available. `sessionId` is `undefined` on a stateless application profile. Guard both.
- The handler runs **after** in-memory buckets admit the call, so rate-limited clients cannot spam a table-backed handler.
- The latest `setMcpQuotaHandler` registration wins; a reloaded component replaces the previous handler. Because a single handler receives `profile`, gate operations and application profiles in code rather than registering multiple handlers.
- Never export the backing table (`@export`). An exported class inherits CRUD tools that would let a permitted client reset its own counter.
- Counting strategy (increment on check vs. on success) is the handler's responsibility — Harper calls the handler once per attempted tool call.

| Return value                                       | Effect                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| `true` (or truthy non-object)                      | Call is allowed                                                            |
| `{ allowed: false, message?, retryAfterSeconds? }` | Call is denied; client sees `isError` result with `kind: 'quota_exceeded'` |
| Handler throws                                     | Fail-closed: call is denied; raw error logged server-side only             |
| `undefined` passed to `setMcpQuotaHandler`         | Clears the handler; all calls allowed                                      |

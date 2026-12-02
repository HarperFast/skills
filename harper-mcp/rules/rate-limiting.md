---
name: rate-limiting
description: >-
  MCP tools/call rate limiting - per-tool, per-session, and per-client-identity
  token buckets, and the identityHeader trust model.
metadata:
  mode: generate
  sources:
    - reference/v5/mcp/configuration.md#`mcp.<profile>.rateLimit.*`
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: c41a223b95786e6b
---

# Rate Limiting MCP Tool Calls

Instructions for the agent to configure per-tool, per-session, and per-client token-bucket rate limits on Harper MCP `tools/call` invocations.

## When to Use

Apply this rule when configuring `mcp.<profile>.rateLimit.*` keys to throttle `tools/call` invocations. Use it when you need to protect a worker from runaway sessions, prevent session-cycling abuse via per-client buckets, or control the rate of new session creation. Also apply it when setting up client identity resolution behind a reverse proxy.

## How It Works

1. **Understand the rate-limit response model**: When a token bucket is exhausted, `tools/call` returns `result.isError = true` with `kind: "rate_limited"` — not a JSON-RPC error — so the LLM can read the message and back off without tearing down the transport. The sole exception is `initialize` throttling, which returns HTTP `429`.

2. **Configure per-tool throttling**: Set `mcp.<profile>.rateLimit.perToolPerSecond` to control the sustained refill rate of the per-tool bucket. Set `mcp.<profile>.rateLimit.perToolBurst` for burst capacity. Both apply per `(session, tool)` pair.

   ```yaml
   mcp.operations.rateLimit.perToolPerSecond: 10
   mcp.operations.rateLimit.perToolBurst: 20
   ```

   Set either to `0` to disable that bucket.

3. **Configure per-session throttling**: Use `mcp.<profile>.rateLimit.sessionPerSecond` to cap the combined rate across all tools for a single session — this catches sessions that spread calls across many distinct tools to dodge `perTool*` limits. Use `mcp.<profile>.rateLimit.sessionConcurrency` to cap in-flight `tools/call` invocations. Exceeding `sessionConcurrency` returns `kind: "rate_limited"` with `scope: "concurrency"`.

   ```yaml
   mcp.operations.rateLimit.sessionPerSecond: 100
   mcp.operations.rateLimit.sessionConcurrency: 25
   ```

4. **Configure per-client throttling**: Use `mcp.<profile>.rateLimit.perClientPerSecond` to key rate limits on client identity rather than session. This survives the session-cycling pattern (`initialize` → call → drop → repeat). Denials return `kind: 'rate_limited'` with `scope: 'per_client'`. Default is `0` (disabled).

   ```yaml
   mcp.operations.rateLimit.perClientPerSecond: 5
   mcp.operations.rateLimit.perClientBurst: 10
   ```

   If `perClientBurst` is unset, it defaults to the `perClientPerSecond` value, floored at `1`.

5. **Configure session-creation throttling**: Use `mcp.<profile>.rateLimit.initializePerSecond` to limit how fast a client identity can open new sessions. This is **on by default** at `10`. A denied `initialize` gets HTTP `429` with a `Retry-After` header — there is no `kind: "rate_limited"` on an `initialize` denial.

   ```yaml
   mcp.operations.rateLimit.initializePerSecond: 10
   mcp.operations.rateLimit.initializeBurst: 50
   ```

   Set `initializePerSecond` to `0` to disable. `Retry-After` is `ceil(1 / initializePerSecond)` seconds.

6. **Resolve client identity behind a proxy**: By default, client identity is the socket IP. When Harper sits behind a reverse proxy, every socket IP is the proxy's — set `mcp.<profile>.rateLimit.identityHeader` to the name of the trusted header that carries the real client IP. Typically `x-forwarded-for`.

   ```yaml
   mcp.operations.rateLimit.identityHeader: x-forwarded-for
   ```

   **Only set this when the fronting proxy strips or replaces the header on untrusted traffic.** A client-controlled identity header lets callers mint fresh identities per request and bypass per-client limits entirely. Harper logs a startup warning when this key is configured.

7. **Understand identity canonicalization**: Harper normalizes client identity before counting:
   - An IPv4 address with a port, and an IPv4-mapped IPv6 address (`::ffff:192.0.2.1`), count as the plain IPv4 address.
   - Any other IPv6 address counts as its `/64`.
   - A request with no identity shares one bucket per profile.
   - Past 100,000 tracked identities per profile and worker, new identities also share that bucket.

8. **Know the state model**: All buckets are in-memory per worker. They do not survive a restart and are not shared across workers. For durable quotas that persist across restarts, see [durable-quotas.md](durable-quotas.md).

### Rate Limit Configuration Parameters

| Key                   | Type        | Default (operations / application)  | Description                                         |
| --------------------- | ----------- | ----------------------------------- | --------------------------------------------------- |
| `perToolPerSecond`    | number ≥ 0  | `10` / `25`                         | Sustained per-tool refill rate                      |
| `perToolBurst`        | number ≥ 0  | `20` / `50`                         | Per-tool burst capacity                             |
| `sessionConcurrency`  | integer ≥ 0 | `25` / `50`                         | Max in-flight `tools/call` per session              |
| `sessionPerSecond`    | number ≥ 0  | `100` / `200`                       | Sustained rate across all tools per session         |
| `perClientPerSecond`  | number ≥ 0  | `0` (disabled)                      | Sustained rate per client identity                  |
| `perClientBurst`      | number ≥ 0  | `perClientPerSecond` floored at `1` | Per-client burst capacity                           |
| `initializePerSecond` | number ≥ 0  | `10`                                | Sustained session-creation rate per client identity |
| `initializeBurst`     | number ≥ 1  | `50`                                | Burst capacity for session creation                 |
| `identityHeader`      | string      | unset (socket IP)                   | Header name supplying client identity               |

Every numeric key accepts a quoted number (`"0.5"`) as well as a plain number.

## Examples

**Full rate-limit config for the operations profile with proxy identity:**

```yaml
mcp.operations.rateLimit.perToolPerSecond: 10
mcp.operations.rateLimit.perToolBurst: 20
mcp.operations.rateLimit.sessionPerSecond: 100
mcp.operations.rateLimit.sessionConcurrency: 25
mcp.operations.rateLimit.perClientPerSecond: 5
mcp.operations.rateLimit.perClientBurst: 10
mcp.operations.rateLimit.initializePerSecond: 10
mcp.operations.rateLimit.initializeBurst: 50
mcp.operations.rateLimit.identityHeader: x-forwarded-for
```

**Low-frequency per-client limit (6 calls per minute):**

```yaml
mcp.operations.rateLimit.perClientPerSecond: '0.1'
# perClientBurst defaults to 1 (floored from 0.1)
```

**Denied `initialize` response (HTTP 429):**

```json
{
	"jsonrpc": "2.0",
	"id": 1,
	"error": {
		"code": -32600,
		"message": "MCP initialize rate limit reached; back off and try again"
	}
}
```

**Typical `rate_limited` tool result (non-initialize):**

```json
{
	"result": {
		"isError": true,
		"kind": "rate_limited"
	}
}
```

## Notes

- `rate_limited` results are returned as tool results, not JSON-RPC errors, so the LLM can handle them gracefully without transport teardown.
- `perClientPerSecond` is disabled by default (`0`). Enabling it is the primary defense against session-cycling evasion.
- `identityHeader` is typically `x-forwarded-for` in proxy deployments, but must only be set when the proxy enforces it — otherwise clients can spoof identities and bypass per-client limits entirely.
- For quotas that must survive restarts or be shared across workers, see [durable-quotas.md](durable-quotas.md).

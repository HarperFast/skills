---
name: enabling-mcp
description: >-
  How to enable and configure Harper's MCP server profiles (application and
  operations).
metadata:
  mode: generate
  sources:
    - reference/v5/mcp/overview.md
    - reference/v5/mcp/configuration.md
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: dacd8736dc30f5d8
---

# Enabling and Configuring Harper MCP Server Profiles

Instructions for the agent to enable and configure Harper's MCP server profiles (operations and application) in `harper-config.yaml`.

## When to Use

Apply this rule when adding MCP support to a Harper deployment, configuring which operations or resources are exposed to LLM hosts, or tuning rate limits and session behavior for either the operations or application MCP profile. Use it any time the `mcp:` block in `harper-config.yaml` needs to be created or modified.

## How It Works

1. **Enable profiles via presence of their sub-block.** A profile is enabled by the **presence** of its sub-block under `mcp:` — there is no separate `enabled` flag. A minimal config that boots both profiles with defaults:

   ```yaml
   mcp:
     operations: {}
     application: {}
   ```

   - The operations profile mounts at `/mcp` on the **operations server** (default port `9925`).
   - The application profile mounts at `/mcp` on the **application HTTP server** (default port `9926`).
   - Unknown keys under `mcp`, `mcp.operations`, `mcp.application`, their `rateLimit`, or `mcp.session` fail validation and stop Harper from starting.

2. **Configure the operations profile** (`mcp.operations.*`): Controls the MCP endpoint that wraps Harper's operation catalog.

   | Key         | Type              | Default                                                                                                                                             | Purpose                                                               |
   | ----------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
   | `mountPath` | `string`          | `/mcp`                                                                                                                                              | URL path the endpoint mounts on                                       |
   | `allow`     | `array<string>`   | `['describe_*', 'list_*', 'search_*', 'get_job', 'get_status', 'get_analytics', 'get_metrics', 'system_information', 'read_log', 'read_audit_log']` | Operations exposed as tools; **replaces** the default, does not merge |
   | `deny`      | `array<string>`   | `[]`                                                                                                                                                | Operations filtered out after `allow` is applied                      |
   | `maxTools`  | `integer` (min 1) | `200`                                                                                                                                               | Max tools per `tools/list` page                                       |

   Setting `mcp.operations.allow` **replaces** the default list entirely — it does not merge. To expose destructive operations (e.g. `set_configuration`, `drop_table`), add them explicitly. Do not add `get_*` as a glob — it exposes `get_configuration` (which can return TLS / S3 / authentication secrets) and other sensitive operations. Avoid widening `allow` on nodes with `agent.enabled` without reading the agent operations docs first.

3. **Configure the application profile** (`mcp.application.*`): Controls the MCP endpoint that walks exported `Resource` classes. All `mcp.operations.*` keys (`mountPath`, `allow`, `deny`, `maxTools`, `rateLimit.*`) also apply to `mcp.application`. Components can publish their own content under author-chosen URIs with a static `mcpResources` array. To exclude a Resource from the MCP surface entirely, set `exportTypes.mcp = false` in its registration.

   Additional keys specific to the application profile:

   | Key                               | Type                        | Default | Purpose                                                                                     |
   | --------------------------------- | --------------------------- | ------- | ------------------------------------------------------------------------------------------- |
   | `generatedTools`                  | `boolean`                   | `true`  | Set `false` to suppress verb tools from exported Resources, exposing only custom `mcpTools` |
   | `searchMaxResults`                | `integer` (min 1)           | `1000`  | Hard cap on records a `search_<resource>` tool returns per call                             |
   | `stateless`                       | `boolean`                   | `false` | Serve without sessions for multi-node DNS load-balanced deployments                         |
   | `instructions`                    | `string` (max 16,384 chars) | unset   | Text returned as `instructions` in `initialize` result                                      |
   | `authentication.required`         | `boolean`                   | `false` | When `true`, rejects unauthenticated requests with `401`                                    |
   | `authentication.resourceMetadata` | `string`                    | unset   | URL of the protected-resource metadata document named in `401` challenges                   |

   `allow`, `deny`, and `generatedTools` are read when the application tool set is rebuilt (at startup and on schema/Resource changes), not on every request.

4. **Set rate limits** (`mcp.<profile>.rateLimit.*`): Token-bucket limits apply per `(session, tool)` pair and per session across all tools. Exhausted buckets return `result.isError = true` with `kind: "rate_limited"` — not a JSON-RPC error — so the LLM can back off without the transport tearing down. Numeric rate-limit values accept quoted strings (`"0.5"`) as well as plain numbers in `harper-config.yaml`.

   | Key                   | Type              | Default (operations / application)  | Purpose                                                                                  |
   | --------------------- | ----------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- |
   | `perToolPerSecond`    | `number` (min 0)  | `10` / `25`                         | Sustained per-tool refill rate; `0` disables per-tool throttling                         |
   | `perToolBurst`        | `number` (min 0)  | `20` / `50`                         | Burst capacity of the per-tool bucket                                                    |
   | `sessionConcurrency`  | `integer` (min 0) | `25` / `50`                         | Max concurrent `tools/call` per session                                                  |
   | `sessionPerSecond`    | `number` (min 0)  | `100` / `200`                       | Sustained per-session rate across all tools                                              |
   | `perClientPerSecond`  | `number` (min 0)  | `0` (disabled)                      | Sustained rate keyed on client identity (5.2.0+)                                         |
   | `perClientBurst`      | `number` (min 0)  | `perClientPerSecond` floored at `1` | Burst capacity of the per-client bucket                                                  |
   | `initializePerSecond` | `number` (min 0)  | `10`                                | Sustained session-creation rate per client identity; `0` disables                        |
   | `initializeBurst`     | `number` (min 1)  | `50`                                | Burst capacity of the per-client `initialize` bucket                                     |
   | `identityHeader`      | `string`          | unset (socket IP)                   | Trusted header supplying client identity (e.g. `x-forwarded-for`) behind a reverse proxy |

   A denied `initialize` returns HTTP `429` with `Retry-After` and a JSON-RPC error body — not a tool result. See [rate-limiting](rate-limiting.md) for further detail.

5. **Configure session lifecycle** (`mcp.session.*`): Applies to both profiles; ignored by a stateless application profile.

   | Key                  | Type              | Default | Purpose                                                                 |
   | -------------------- | ----------------- | ------- | ----------------------------------------------------------------------- |
   | `idleTimeoutSeconds` | `integer` (min 1) | `1800`  | Idle window before a session in `system.mcp_session` is TTL-evicted     |
   | `allowClientDelete`  | `boolean`         | `false` | When `true`, accepts client-issued `DELETE /mcp` to terminate a session |

6. **Supply instructions from a component (optional).** Call `server.setMcpInstructions` at module load; `mcp.application.instructions` in config takes precedence over it:

   ```javascript
   // resources.js
   server.setMcpInstructions(
   	'Read-only access to your organizations and clusters. To change anything, open the Studio link a result gives you.',
   );
   ```

7. **Secure `Origin` validation**: The MCP endpoint validates the `Origin` header to defend against DNS-rebinding attacks. Rules:
   - CORS disabled or enabled with `*` → any `Origin` is accepted.
   - CORS enabled with an explicit allow-list → `Origin` not in the list returns `403 Forbidden`.
   - No `Origin` header (e.g. `curl` or server-to-server traffic) → always accepted.

   CORS config per profile:
   - Application profile: `http.cors` + `http.corsAccessList`
   - Operations profile: `operationsApi.network.cors` + `operationsApi.network.corsAccessList`

   Both profiles accept any `Origin` out of the box. Any deployment that exposes the MCP endpoint to browsers beyond loopback should enable CORS with an explicit (non-`*`) allow-list to activate DNS-rebinding protection.

8. **Register a durable quota handler** (optional, `5.2.0+`): Call `server.setMcpQuotaHandler(handler)` in a component to enforce durable per-identity quotas that survive rate-limit bypasses (e.g. session cycling). The handler runs **after** in-memory buckets admit the call. Return `true` to allow or `{ allowed: false, message?, retryAfterSeconds? }` to deny. Denials surface as `isError` tool result with `kind: 'quota_exceeded'`. A handler that throws **denies** the call (fail-closed). Pass `undefined` to clear the handler. The latest registration wins. Keep any backing table unexported.

## Examples

### Minimal — both profiles on with defaults

```yaml
mcp:
  operations: {}
  application: {}
```

### Full deployment example

Locks down the operations profile to an explicit allow list, enables graceful client logout, raises per-tool throughput for the application profile, and lowers how fast one client can open application-profile sessions:

```yaml
mcp:
  operations:
    allow:
      - describe_all
      - describe_database
      - system_information
      - get_job
    rateLimit:
      perToolPerSecond: 5
      perToolBurst: 10
  application:
    searchMaxResults: 500
    rateLimit:
      perToolPerSecond: 50
      perToolBurst: 100
      initializePerSecond: 2
      initializeBurst: 20
  session:
    idleTimeoutSeconds: 3600
    allowClientDelete: true
```

### Durable quota handler with an internal counter table

```graphql
# schema.graphql — internal counter, no @export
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

- The operations profile mounts on port `9925`; the application profile mounts on port `9926`. Both default to the `/mcp` path.
- **presence** of a profile's sub-block is what enables it — omitting the sub-block disables the profile entirely.
- `mcp.application.stateless: true` requires the boolean `true`, not the string `"true"`. Enable it on all nodes simultaneously. Per-client rate limits (`perClientPerSecond`) are available in **5.2.0+**; `initializePerSecond` is on by default (5.4.0+).
- Only set `identityHeader` when the fronting proxy strips or replaces the header on untrusted traffic — a client-controlled identity header bypasses per-client limits entirely. Harper logs a startup warning when this key is configured.
- The durable quota handler is fail-closed: a handler that throws denies the call. Race-safety (atomic read-modify-write) is the handler's responsibility.
- For connecting LLM host clients to the MCP endpoint, see [connecting-clients](connecting-clients.md).

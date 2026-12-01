# Harper MCP

Guidelines for exposing a Harper instance as a Model Context Protocol (MCP) server and for building the tools, prompts, and resources AI clients consume. Harper implements MCP Streamable HTTP (spec rev 2025-06-18) with two independent profiles: `application` (your app's surface) and `operations` (Harper administration).

## 1. Setup & Connection

### 1.1 Enabling and Configuring Harper MCP Server Profiles

Instructions for the agent to enable and configure Harper's MCP server profiles (operations and application) in `harper-config.yaml`.

#### When to Use

Apply this rule when adding MCP support to a Harper deployment, configuring which operations or resources are exposed to LLM hosts, or tuning rate limits and session behavior for either the operations or application MCP profile. Use it any time the `mcp:` block in `harper-config.yaml` needs to be created or modified.

#### How It Works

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

#### Examples

##### Minimal — both profiles on with defaults

```yaml
mcp:
  operations: {}
  application: {}
```

##### Full deployment example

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

##### Durable quota handler with an internal counter table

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

#### Notes

- The operations profile mounts on port `9925`; the application profile mounts on port `9926`. Both default to the `/mcp` path.
- **presence** of a profile's sub-block is what enables it — omitting the sub-block disables the profile entirely.
- `mcp.application.stateless: true` requires the boolean `true`, not the string `"true"`. Enable it on all nodes simultaneously. Per-client rate limits (`perClientPerSecond`) are available in **5.2.0+**; `initializePerSecond` is on by default (5.4.0+).
- Only set `identityHeader` when the fronting proxy strips or replaces the header on untrusted traffic — a client-controlled identity header bypasses per-client limits entirely. Harper logs a startup warning when this key is configured.
- The durable quota handler is fail-closed: a handler that throws denies the call. Race-safety (atomic read-modify-write) is the handler's responsibility.
- For connecting LLM host clients to the MCP endpoint, see [connecting-clients](connecting-clients.md).

### 1.2 Connecting Clients

The wire-level contract an MCP client (or your own HTTP code) must follow against a Harper MCP endpoint.

#### When to Use

Use this skill when configuring an MCP client against Harper, writing integration tests that drive `/mcp` directly, or debugging 400/404 responses from the endpoint.

#### How It Works

Harper implements MCP **Streamable HTTP** (spec rev 2025-06-18; rev 2025-03-26 also accepted):

1. **Initialize.** POST a JSON-RPC `initialize` to the mount path with `Accept: application/json, text/event-stream`. The response carries the negotiated `protocolVersion`, the server's capabilities, and — critically — an `Mcp-Session-Id` response header.
2. **Session header.** Every subsequent request MUST send that `Mcp-Session-Id` back. Missing/unknown ids get 400/404 (a 404 means re-initialize — sessions idle out after `mcp.session.idleTimeoutSeconds`, default 30 minutes).
3. **Protocol-version header.** Requests after initialize should send `MCP-Protocol-Version: <negotiated version>`. A header naming a _different_ supported version than the session negotiated is rejected (400). A **missing** header is accepted as the session's own negotiated version (5.2.0+, patched into 5.1.x; older 5.1 releases treated a missing header as `2025-03-26` and rejected it as a mismatch on `2025-06-18` sessions).
4. **Server-push SSE.** A GET on the mount path (with `Accept: text/event-stream`) opens the server→client stream used for `notifications/*/list_changed`, resource-update notifications, progress, and server-initiated requests. Some flows require it: `resources/subscribe` is rejected until the session has an open SSE stream.
5. **Authentication.** Standard Harper authentication applies (Basic auth, tokens, mTLS — whatever the instance is configured with). Anonymous sessions are accepted when the deployment allows them; see the [Security Posture](security-posture.md) skill for what anonymous callers can reach.

#### Examples

Full curl handshake:

```bash
# 1. initialize — capture the session id from the response headers
curl -si http://localhost:9926/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -u admin:password \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{
        "protocolVersion":"2025-06-18","capabilities":{},
        "clientInfo":{"name":"my-client","version":"1.0"}}}'
# → 200, header: Mcp-Session-Id: <uuid>

# 2. subsequent calls carry the session + protocol headers
curl -s http://localhost:9926/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H 'mcp-session-id: <uuid>' \
  -H 'mcp-protocol-version: 2025-06-18' \
  -u admin:password \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

Claude Desktop / MCP-client configuration is just the URL (plus auth): point a Streamable HTTP transport at `http://<host>:9926/mcp`.

Debugging cheat sheet:

- `400 missing Mcp-Session-Id header` — you skipped step 2.
- `404` on a previously working session — idle timeout; re-initialize.
- `400 MCP-Protocol-Version mismatch` — you sent a header naming a different version than the session negotiated.
- `406` — missing the required `Accept` media type (JSON for POST, `text/event-stream` for GET).
- `403 origin_not_allowed` — browser-origin request rejected by CORS-tied origin validation; see [Security Posture](security-posture.md).

## 2. Tools & Prompts

### 2.1 Automatic Verb Tools

The zero-code tool surface: every `@export`ed table becomes a family of CRUD tools on the application profile.

#### When to Use

Use this skill when deciding what an MCP client will see for a given schema, when tools are unexpectedly missing from `tools/list`, or when trimming a large generated surface.

#### How It Works

1. **Generation.** For each exported table `Widget`, the application profile registers `get_Widget`, `search_Widget`, `create_Widget`, `update_Widget`, and `delete_Widget` tools. Names preserve the Resource path's case (`/` and `.` become `_`, other non-identifier characters are dropped); path collisions get a deterministic database-name prefix. Input/output schemas are derived from the table's typed attributes, so clients get real parameter validation and result shapes.
2. **RBAC is enforced, twice.** `tools/list` is filtered per authenticated user (a user with no read permission on a table does not see its `get_`/`search_` tools), and calls run through the same permission enforcement as REST — including per-record `allow*` predicates on Resource subclasses. This is the key contrast with [custom tools](custom-mcp-tools.md), which are visible to everyone.
3. **`exportTypes` gating.** A Resource registered with `exportTypes: { mcp: false }` is excluded from MCP enumeration entirely, independent of its REST exposure.
4. **Surface controls.** On the application profile, trim per Resource with `exportTypes: { mcp: false }`; `maxTools` sets the `tools/list` page size (default 200, cursor pages overflow). The `allow`/`deny` glob filters belong to the **operations** profile's tool generation, not this one. Prefer trimming to what the AI actually needs — every tool costs client context.
5. **Live registration (5.1.18+).** The tool registry rebuilds lazily when the underlying Resource registry changes (schema changes, deploys, components that finish loading after boot), so tools stay in sync without restarts; connected sessions receive `notifications/tools/list_changed` when their visible set actually changes. On earlier 5.1.x, registration depends on schema-creation events — a restart on an existing data root can come up with an **empty custom-tool registry** (the tables already exist, so no event fires); upgrading is the fix.
6. **Plain `Resource` classes get partial tool families.** An exported non-table `Resource` subclass surfaces verb tools only for the REST verbs it actually has (typically a lone `create_*` from the base `post`). To host `mcpTools`/`mcpResources` without any verb surface, register the class via `server.resources.set(name, Class, { mcp: false })`-style exportTypes at registration — note a `static exportTypes` field on the class is NOT read.

#### Examples

```graphql
# schema.graphql
type Widget @table @export {
	id: ID @primaryKey
	name: String @indexed
	price: Float
}
```

With `mcp.application.mountPath` set, `tools/list` (as a user with read/write on Widget) includes:

```json
{ "name": "search_Widget", "inputSchema": { "properties": { "conditions": { "...": "..." } } } }
{ "name": "get_Widget", "inputSchema": { "properties": { "id": { "type": "string" } } } }
{ "name": "create_Widget", "...": "..." }
```

Excluding an exported Resource from MCP while keeping its REST surface — set the `mcp` exportType at registration (a `static exportTypes` field on the class is NOT read):

```javascript
server.resources.set('internal-thing', InternalThing, { mcp: false });
```

To expose read-only _data_, rely on RBAC: a role without write permissions never sees `create_`/`update_`/`delete_` tools for the table.

### 2.2 Custom MCP Tools

Instructions for the agent to follow when exposing custom instance methods as MCP tools via a static `mcpTools` array on a Resource class.

#### When to Use

Apply this rule when a component needs to expose non-verb instance methods as callable MCP tools. Use it whenever you need to add custom business logic (e.g., reconciliation, aggregation, side-effecting operations) to the MCP tool surface beyond the auto-generated verb tools.

#### How It Works

1. **Declare `mcpTools` on the Resource class**: Add a static `mcpTools` array to your Resource subclass. Each entry names the tool, maps it to an instance method, provides a description, and defines an `inputSchema`.

   ```javascript
   class Orders extends Tables.orders {
   	static mcpTools = [
   		{
   			name: 'reconcile_unsettled',
   			method: 'reconcileUnsettled',
   			description: 'Reconcile all orders flagged as unsettled and emit a summary',
   			inputSchema: {
   				type: 'object',
   				properties: { since: { type: 'string', description: 'ISO 8601 timestamp' } },
   			},
   		},
   	];

   	async reconcileUnsettled({ since }) {
   		/* ... */
   	}
   }
   ```

2. **Understand the security model — no automatic auth**: The MCP transport audits the `tools/call` but invokes the custom instance method directly. It does **not** open a Resource transaction or run an `allow*` gate automatically. Custom tools are exposed to any MCP session — including `anonymous`, unauthenticated ones. The tool is listed to every session and its method executes even when no user is logged in (`context.user` may be empty).

3. **Enforce access control inside the method**: Because no `allow*` gate runs automatically, access control is entirely the method's responsibility. Check `context.user` inside the method and throw when the caller doesn't qualify.

   ```javascript
   async reconcileUnsettled({ since }) {
     if (!context.user?.id) throw new Error('Authentication required');
     // role check example:
     if (!context.user.roles?.includes('finance')) throw new Error('Forbidden');
     /* ... */
   }
   ```

4. **Pass an armed context when delegating to static Resource operations**: The MCP-created instance context carries the authenticated user and a one-shot `authorize` flag. Use `this.getContext()` for the first delegated call:

   ```javascript
   const result = await Orders.get(target, this.getContext());
   ```

   For every subsequent delegated operation, set `target.checkPermission = true` on a `RequestTarget` so authorization derives from `context.user`, and pass `this.getContext()`:

   ```javascript
   target.checkPermission = true;
   const next = await Orders.get(target, this.getContext());
   ```

5. **Never accept `checkPermission` from tool arguments or client input**: Always set `target.checkPermission` in server-side code only. Do not read it from the tool's input arguments or any other client-supplied data.

#### Examples

Full class with a custom MCP tool that enforces authentication and delegates with proper context:

```javascript
class Orders extends Tables.orders {
	static mcpTools = [
		{
			name: 'reconcile_unsettled',
			method: 'reconcileUnsettled',
			description: 'Reconcile all orders flagged as unsettled and emit a summary',
			inputSchema: {
				type: 'object',
				properties: { since: { type: 'string', description: 'ISO 8601 timestamp' } },
			},
		},
	];

	async reconcileUnsettled({ since }) {
		// Enforce auth — context.user may be empty for anonymous sessions
		if (!context.user?.id) throw new Error('Authentication required');

		// First delegated operation uses the one-shot authorize flag
		const target = { checkPermission: true, since };
		const unsettled = await Orders.get(target, this.getContext());

		// Subsequent delegated operations set checkPermission server-side
		target.checkPermission = true;
		// ... further operations
	}
}
```

#### Notes

- Unlike auto-generated verb tools, which are RBAC-filtered per user at `tools/list` time and enforce table permissions on call, custom `mcpTools` entries bypass all of that — the method runs for any caller, including `anonymous` sessions.
- The `allow*` gates that protect standard verb operations do not apply to custom tools. All authorization logic must live inside the method itself, using `context.user`.
- The one-shot `authorize` flag on the MCP-created context is consumed by the first static Resource operation. Set `target.checkPermission = true` for every subsequent call.
- Consider applying [rate-limiting](rate-limiting.md) and [durable-quotas](durable-quotas.md) to custom tools that perform expensive or side-effecting operations, since no built-in throttling is applied automatically.

### 2.3 Custom MCP Prompts

Publish parameterized prompt templates that MCP clients surface to their users (slash-command style).

#### When to Use

Use this skill when your application wants to hand well-crafted, data-aware prompts to any connected AI client — "summarize this account", "draft a reply about order X" — instead of hoping each client writes a good one.

#### How It Works

1. **Declare `static mcpPrompts`** on a Resource class. Each entry carries a `render` **function** (not a method name):

```javascript
export class Support extends tables.Ticket {
	static mcpPrompts = [
		{
			name: 'draft_reply',
			title: 'Draft support reply',
			description: 'Draft a support reply for a ticket',
			arguments: [{ name: 'ticketId', description: 'Ticket to reply to', required: true }],
			async render(args) {
				const ticket = await Support.get(args.ticketId);
				if (!ticket) throw new Error(`ticket not found: ${args.ticketId}`);
				return {
					messages: [
						{
							role: 'user',
							content: { type: 'text', text: `Draft a courteous reply to: ${ticket.body}` },
						},
					],
				};
			},
		},
	];
}
```

2. **Entry shape.** `name` and `render` are required (invalid entries are skipped with a warning); `title`, `description`, and `arguments` (`{ name, description?, required? }`) are optional metadata surfaced to clients.
3. **Render contract.** `render(args)` receives the client-supplied argument values (strings) and returns the MCP prompt result shape — a `messages` array of `{ role, content }` entries (`content.type`: `text`, `image`, `audio`, or `resource`). It runs server-side and can read tables, so prompts can embed live data.
4. **Surface.** Prompts appear in `prompts/list` and render via `prompts/get`; declared arguments are served through `completion/complete`. Connected sessions get `notifications/prompts/list_changed` when the set changes (reload/deploy).
5. **Exposure.** Like custom tools, prompts are listed to every session on the profile, including anonymous ones — keep secrets out of prompt text and gate inside `render` if needed.

#### Examples

A data-aware prompt beats a static template: fetch current state (ticket, order, account) inside the render method so the client's LLM starts from live facts rather than asking for them turn by turn.

## 3. Resources

### 3.1 Resources Surface

What `resources/list`, `resources/read`, `resources/templates/list`, and `resources/subscribe` expose from a Harper instance.

#### When to Use

Use this skill when an MCP client should _read_ from Harper (schemas, API descriptions, data descriptors) rather than call tools, or when wiring change notifications.

#### How It Works

Three URI families appear on the application profile:

1. **`harper://` metadata resources** (no HTTP equivalent):
   - `harper://about` — server version, profile, protocol versions, capabilities (both profiles).
   - `harper://schema/{database}/{table}` — per-table attribute definitions, RBAC-filtered at read time (also offered as a URI template).
   - `harper://openapi` — the OpenAPI 3.0.3 document for the REST surface.
   - `harper://operations` — operations profile only; the caller's allowed operation names.
2. **`harper+rest://<host>:<port>/<path>` descriptors** — one per exported Resource passing the `exportTypes.mcp` gate. Reading one returns a small JSON descriptor (path, database, table, and a hint to use the corresponding verb tools for records) — it is a pointer, not a data dump. The scheme is `harper+rest` (5.1.18+) because the MCP spec reserves `https://` for resources a client can fetch from the web; legacy `http(s)://` URIs from older listings still read and subscribe.
3. **Author-defined custom resources** — arbitrary URIs/templates served by component code; see the [Custom MCP Resources](custom-mcp-resources.md) skill. Custom URIs take precedence over the discovered surfaces on `resources/read`.

Other behaviors:

- **Subscriptions.** Row-backed application resources support `resources/subscribe` (change notifications delivered on the SSE stream). The session must have its GET SSE stream open first — subscribe calls before that are rejected with an instructive error. Subscriptions are restored on session resume.
- **`notifications/resources/list_changed`.** Sessions are notified when their _visible_ resource set (including templates) actually changes — per-session diffing keeps no-op rebuilds silent.
- **Pagination.** All list endpoints use opaque cursors per the MCP spec; treat `nextCursor` as a black box.

#### Examples

Reading a table's schema as an AI-consumable resource:

```json
→ {"method":"resources/read","params":{"uri":"harper://schema/data/widget"}}
← {"result":{"contents":[{"uri":"harper://schema/data/widget","mimeType":"application/json",
    "text":"{\"attributes\":[{\"name\":\"id\",\"type\":\"ID\"},...]}"}]}}
```

Point a client at `harper://openapi` when it needs the whole REST contract in one read.

### 3.2 Custom MCP Resources

Serve author-defined content — documentation pages, rendered reports, binary assets — under your own URIs (5.1.18+).

#### When to Use

Use this skill to build a content surface for AI clients: a public docs server over MCP, per-entity report resources, or any read-oriented content the auto-generated descriptors can't express.

#### How It Works

1. **Declare `static mcpResources`** on a Resource class. Each entry has exactly one of `uri` (fixed) or `uriTemplate`, plus a `method` naming the instance method that serves reads:

```javascript
export class DocsPages extends Resource {
	static mcpResources = [
		{
			uri: 'docs:///index',
			name: 'docs index',
			description: 'List of all documentation pages',
			mimeType: 'text/markdown',
			method: 'readIndex',
		},
		{
			uriTemplate: 'docs:///{+path}',
			name: 'docs page',
			mimeType: 'text/markdown',
			method: 'readPage',
			completions: { path: ['guides/install.md', 'guides/deploy.md'] },
		},
	];

	async readIndex() {
		return { text: '- docs:///guides/install.md\n…', mimeType: 'text/markdown' };
	}

	async readPage(params /* { path } */, context /* { user, profile, sessionId } */) {
		// {+path} spans segments BY DESIGN (it can contain `/` and `..`), so never
		// hand it to filesystem path construction unvalidated. A keyed lookup like
		// this is inherently safe; if you must touch the filesystem, resolve and
		// verify containment first.
		const page = PAGES.get(params.path);
		if (!page) throw new Error(`no such page: ${params.path}`);
		return { text: page, mimeType: 'text/markdown' };
	}
}
```

2. **Templates.** `{name}` matches exactly one path segment; `{+name}` matches across segments (RFC-6570-style reserved expansion — how MCP clients expand templates). The single-segment contract is enforced through percent-decoding: a URI smuggling an encoded separator (`%2F`/`%5C`) into a `{name}` slot simply fails to match, so `{name}` is safe to use in path construction. Duplicate parameter names are rejected at registration.
3. **Schemes.** Pick a custom scheme (`docs:///…` above). The reserved schemes — `harper:`, `harper+rest:`, `http:`, `https:` — are rejected at registration (and a template cannot parameterize the scheme position), so custom entries can never shadow the built-in surfaces.
4. **Content shapes.** The read method returns a string (text), `{ text, mimeType? }`, `{ blob, mimeType? }` (base64 binary), or any other object (serialized as JSON). Read errors surface to the client as a sanitized JSON-RPC error; the raw error goes to the server log only.
5. **Listing and completion.** Fixed URIs appear in `resources/list`, templates in `resources/templates/list`; declared `completions` values serve `completion/complete` per template parameter. Custom URIs win over the discovered surfaces on `resources/read`.
6. **Anonymous by design.** Custom resources are served to any session — including unauthenticated ones (the public-docs case this feature targets). The MCP layer performs no auth check for them; gate inside the read method (`context.user`) if content is restricted.
7. **No tables required.** A tableless component's resources register reliably — the registry rebuilds lazily per request when component loading completes after boot.

#### Examples

Public docs server: the two-entry declaration above plus `mcp.application.mountPath` is the whole server — clients browse `resources/list`, complete paths, and read pages, all anonymous. Pair with [Rate Limiting](rate-limiting.md) and [Durable Quotas](durable-quotas.md) if any companion tools bear cost.

## 4. Operations & Security

### 4.1 Rate Limiting MCP Tool Calls

Instructions for the agent to configure per-tool, per-session, and per-client token-bucket rate limits on Harper MCP `tools/call` invocations.

#### When to Use

Apply this rule when configuring `mcp.<profile>.rateLimit.*` keys to throttle `tools/call` invocations. Use it when you need to protect a worker from runaway sessions, prevent session-cycling abuse via per-client buckets, or control the rate of new session creation. Also apply it when setting up client identity resolution behind a reverse proxy.

#### How It Works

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

##### Rate Limit Configuration Parameters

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

#### Examples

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

#### Notes

- `rate_limited` results are returned as tool results, not JSON-RPC errors, so the LLM can handle them gracefully without transport teardown.
- `perClientPerSecond` is disabled by default (`0`). Enabling it is the primary defense against session-cycling evasion.
- `identityHeader` is typically `x-forwarded-for` in proxy deployments, but must only be set when the proxy enforces it — otherwise clients can spoof identities and bypass per-client limits entirely.
- For quotas that must survive restarts or be shared across workers, see [durable-quotas.md](durable-quotas.md).

### 4.2 Durable Quotas for MCP Tools

Instructions for the agent to implement operator-pluggable durable quota enforcement for `tools/call` via `server.setMcpQuotaHandler`, backed by an internal table with a race-safe counter pattern.

#### When to Use

Apply this rule when you need persistent, cross-restart quota enforcement for cost-bearing MCP tools (such as LLM-backed operations) that in-memory rate limiting cannot provide. Use this when per-identity call budgets must survive worker restarts or span multiple workers. See [rate-limiting.md](rate-limiting.md) for in-memory bucket rate limiting, which complements but does not replace durable quotas.

#### How It Works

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

#### Examples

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

#### Notes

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

### 4.3 Security Posture

What is and is not protected on a Harper MCP endpoint, and the checklist for exposing one publicly.

#### When to Use

Read this skill before exposing any MCP profile beyond localhost, and when reasoning about what an anonymous or low-privilege caller can reach.

#### How It Works

1. **Authentication is Harper's, not MCP's.** The MCP layer adds no login gate. Sessions bind to whatever user Harper's auth pipeline resolves — which can be nobody: anonymous sessions initialize, list, and call successfully where the deployment allows unauthenticated requests.
2. **Two different tool trust models.** Auto-generated verb tools are RBAC-filtered per user and enforce table permissions (including per-record `allow*` predicates) on every call. Custom `mcpTools` / `mcpPrompts` / `mcpResources` are exposed to **every** session — access control is entirely the author's method's responsibility. Never assume a custom tool is login-gated.
3. **Origin validation (DNS-rebinding defense).** Browser-origin requests are validated against Harper's CORS configuration; a disallowed `Origin` gets 403. The secure default for anything browser-reachable beyond loopback: enable CORS with an explicit allow-list (`http.cors` + `http.corsAccessList` for the application profile; `operationsApi.network.*` for operations). CORS off means origin checks are off — appropriate only for localhost/non-browser clients.
4. **Error hygiene.** Tool and resource errors cross the wire as sanitized messages; stack traces and raw author errors stay in the server log.
5. **Audit.** Every `tools/call` (including rate-limited, quota-denied, and protocol-error outcomes) emits an audit entry — profile, session, tool, user, duration, status, with sensitive-looking argument keys redacted.
6. **Template safety.** Custom resource URI templates enforce their single-segment contract against encoded-separator smuggling, and custom URIs cannot claim reserved schemes — see [Custom MCP Resources](custom-mcp-resources.md).

#### Examples

Hardening checklist for a public application-profile endpoint:

- [ ] Every custom tool/prompt/resource either tolerates anonymous callers or checks `context.user` and throws.
- [ ] `rateLimit.perClientPerSecond` set (session limits alone are cycle-evadable); `identityHeader` only if the proxy strips it.
- [ ] A durable `quota` hook backs any cost-bearing tool ([Durable Quotas](durable-quotas.md)), with an atomic counter.
- [ ] CORS allow-list configured if browsers will reach the endpoint.
- [ ] The tool surface is trimmed to what the AI needs: `exportTypes: { mcp: false }` on internal Resources (application), a deliberate `allow` list (operations — remember it replaces the read-only default).
- [ ] Audit log shipping somewhere you actually read.
- [ ] Version verified (`serverInfo.version` ≥ the feature gates you rely on) and each protection **proven to deny once** — older versions accept and silently ignore `rateLimit.perClient*` / `quota.*` keys.
- [ ] The quota hook's table is not itself exposed — register it via `server.resources.set('McpQuota', McpQuota, { mcp: false, rest: false })` instead of module-exporting it (a `static exportTypes` field is not read); otherwise clients can reset their own counters.

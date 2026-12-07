---
name: automatic-apis
description: How to use Harper's automatically generated REST and WebSocket APIs.
metadata:
  mode: generate
  sources:
    - reference/v5/rest/overview.md#How the REST Interface Works
    - reference/v5/rest/overview.md#Configuration
    - reference/v5/rest/overview.md#Tables and Their Automatic Endpoints
    - reference/v5/rest/overview.md#URL Structure
    - reference/v5/rest/overview.md#HTTP Methods
    - reference/v5/rest/overview.md#Content Types
    - reference/v5/rest/overview.md#OpenAPI
    - reference/v5/rest/websockets.md
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: f44a5927f1aeb323
---

# Automatic REST and WebSocket APIs

Instructions for the agent to follow when enabling and using Harper's automatically generated REST and WebSocket APIs for exported tables and resources.

**Instead of:** Hand-written CRUD routes (Express, Fastify, Next.js API routes). Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when adding REST or WebSocket API access to a Harper application's tables or custom resources. Use it whenever you need to configure endpoints, handle HTTP methods, work with conditional requests, or set up real-time WebSocket subscriptions without writing manual route definitions.

## How It Works

1. **Enable REST in `config.yaml`**: Add `rest: true` to the application's configuration file. Without this line, REST is off — even exported tables will not respond to HTTP requests.

   ```yaml
   rest: true
   ```

   Extended options:

   ```yaml
   rest:
     lastModified: true
     webSocket: false
     exactCount: true
     preconditionLocks: false
   ```

   - `webSocket: false` disables automatic WebSocket support (enabled by default when `rest` is enabled).
   - `exactCount` (default `false`) controls whether `Prefer: count=exact` triggers a full scan for pagination counts; otherwise counts are served as estimates.
   - `preconditionLocks` (default `true`) controls whether conditional writes are checked under the record's lock.

2. **Export the table in the schema**: Annotate the type with `@export`. Harper registers no default Resource and returns `404` without it.

   ```graphql
   type Product @table @export {
   	id: Long @primaryKey
   	name: String
   	price: Float
   }
   ```

   Reference the schema file from `config.yaml`:

   ```yaml
   graphqlSchema:
     files: schema.graphql
   rest: true
   ```

3. **Use the automatically registered endpoints**: With both `@export` and `rest: true` in place, Harper serves these endpoints on the application HTTP server port (default `9926`) with no handler code required:

   | Endpoint                     | Description                                                                          |
   | ---------------------------- | ------------------------------------------------------------------------------------ |
   | `GET /Product`               | Resource description and metadata                                                    |
   | `GET /Product/`              | Record collection; append query parameters to filter/sort/page                       |
   | `GET /Product/{id}`          | Single record by primary key; `404` if not found                                     |
   | `GET /Product/{id}.property` | Single declared property of one record                                               |
   | `POST /Product/`             | Creates a record; returns `201` and primary key in `Location` header                 |
   | `PUT /Product/{id}`          | Creates or replaces the record (upsert); omitted properties are removed              |
   | `PATCH /Product/{id}`        | Shallow-merges body into existing record; unspecified top-level properties preserved |
   | `DELETE /Product/{id}`       | Deletes the record                                                                   |
   | `DELETE /Product/?query`     | Deletes all records matching the query                                               |

4. **Understand the URL structure**: Harper uses a consistent path convention across all resources:

   | Path                                         | Description                                                               |
   | -------------------------------------------- | ------------------------------------------------------------------------- |
   | `/my-resource`                               | Root path — returns a description of the resource                         |
   | `/my-resource/`                              | Trailing slash — the record collection; append query parameters to search |
   | `/my-resource/record-id`                     | A specific record identified by its primary key                           |
   | `/my-resource/record-id/`                    | Trailing slash — the collection of records with the given id prefix       |
   | `/my-resource/record-id/with/multiple/parts` | Record id with multiple path segments                                     |

5. **Apply HTTP methods correctly**:
   - **GET** — Retrieves a record or collection. Use `GET /MyTable/123` for a single record, `GET /MyTable/?name=Harper` for a filtered collection. The `.msgpack` suffix (along with `.json`, `.cbor`, `.csv`) is a reserved content-type selector and takes precedence over property access — a schema property with one of those names is not reachable via the dot syntax.
   - **POST** — Creates a record at `POST /Product/` (trailing slash required). Returns `201` with the primary key in the `Location` header. A `POST` to an existing primary key fails with `409`.
   - **PUT** — Upserts the record at the given id. The stored record matches the body exactly; omitted properties are removed.
   - **PATCH** — Shallow-merges the body into the existing record. Top-level properties not in the body are preserved; nested objects in the body replace stored nested objects entirely.
   - **DELETE** — Deletes by id or by query. `DELETE /MyTable/` with no query parameters deletes every record.

6. **Handle the `Location` header on POST**: After a successful `POST`, the new record's primary key is returned in the `Location` response header. The header carries the bare key value, not a URL.

7. **Use conditional GET requests for caching**: GET responses include an `ETag` header. Send `If-None-Match` on subsequent requests with the cached `ETag` value. If the record is unchanged, Harper returns `304 Not Modified` with no body.

8. **Specify response format with `Accept`**: Use the `Accept` header to request a specific response content type. The suffixes `.json`, `.cbor`, `.msgpack`, and `.csv` on a path act as content-type selectors and take precedence over property access.

9. **Understand `PUT` behavior with time attributes**: `PUT` replaces the stored record exactly, with three exceptions Harper always applies: a `@createdTime` attribute keeps the original value, an `@updatedTime` attribute is re-stamped with the write time, and the primary key is forced to match the `{id}` in the URL.

10. **Connect via WebSocket**: WebSocket support is enabled automatically with `rest: true`. Connect to a resource URL to subscribe to change events:

    ```javascript
    let ws = new WebSocket('wss://server/my-resource/341');
    ws.onmessage = (event) => {
    	let data = JSON.parse(event.data);
    };
    ```

11. **Use MQTT over WebSockets**: Set the sub-protocol header as required by the MQTT specification:

    ```
    Sec-WebSocket-Protocol: mqtt
    ```

12. **Implement a custom `connect()` handler**: Override `connect(incomingMessages)` on a resource class to control WebSocket behavior. The method must return an async iterable producing messages to send to the client.

    ```javascript
    export class Echo extends Resource {
    	async *connect(incomingMessages) {
    		for await (let message of incomingMessages) {
    			yield message;
    		}
    	}
    }
    ```

13. **Hide resources from OpenAPI**: Every non-hidden exported resource is included in the generated OpenAPI document at `GET /openapi`. To exclude a type, use `@hidden` in the schema:

    ```graphql
    type InternalLog @table @hidden {
    	id: Long @primaryKey
    }
    ```

    For a programmatic resource class, set:

    ```javascript
    static hidden = true
    ```

## Examples

**Full setup — schema and config:**

```graphql
# schema.graphql
type Product @table @export {
	id: Long @primaryKey
	name: String
	price: Float
}
```

```yaml
# config.yaml
graphqlSchema:
  files: schema.graphql
rest: true
```

**Conditional GET with caching:**

```
GET /Product/123
# Response includes: ETag: "abc123"

GET /Product/123
If-None-Match: "abc123"
# Response: 304 Not Modified
```

**POST and read the Location header:**

```
POST /Product/
Content-Type: application/json

{ "name": "Widget", "price": 9.99 }

# Response: 201 Created
# Location: <generated-primary-key>
```

**PATCH — shallow merge only:**

```
PATCH /Product/123
Content-Type: application/json

{ "price": 12.99 }
# Preserves "name"; only updates "price"
```

**Custom WebSocket resource with default connect:**

```javascript
export class Example extends Resource {
	connect(incomingMessages) {
		let outgoingMessages = super.connect();

		let timer = setInterval(() => {
			outgoingMessages.send({ greeting: 'hi again!' });
		}, 1000);

		incomingMessages.on('data', (message) => {
			outgoingMessages.send(message);
		});

		outgoingMessages.on('close', () => {
			clearInterval(timer);
		});

		return outgoingMessages;
	}
}
```

## Notes

- The trailing slash is significant: `/Product` addresses the resource itself; `/Product/` addresses its record collection. `POST /Product` (no trailing slash) returns `404`.
- `HEAD` is served exactly as `GET` with the response body omitted. `QUERY` is accepted on the collection path (`QUERY /Product/`) and runs a search taken from the request body rather than the URL.
- A `POST` to an existing primary key fails with `409` — it does not overwrite.
- PATCH merge is **shallow**: a nested object in the body replaces the stored nested object entirely; nested properties not included in the body are dropped.
- A component directory with no `config.yaml` at all inherits a built-in default that enables `rest` and loads `*.graphql` from the component root. As soon as a `config.yaml` exists it is used verbatim — omitting `rest` turns REST off. Always add `rest: true` explicitly when adding a configuration file.
- Leaving `@export` on a schema type while also exporting a same-named subclass produces conflicting endpoints. When a JavaScript subclass should own the URL, omit `@export` from the schema and export the class instead.
- Server-Sent Events subscriptions are served on the same paths, negotiated via `Accept: text/event-stream`. They are not affected by the `webSocket` option.
- See [querying-rest-apis.md](querying-rest-apis.md) for full query syntax on collection endpoints.
- See [real-time-apps.md](real-time-apps.md) for deeper guidance on WebSocket and event-driven patterns.

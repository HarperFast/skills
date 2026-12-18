# Harper Best Practices

Guidelines for building scalable, secure, and performant applications on Harper. These practices cover everything from planning which services an app needs, through schema design, to deployment. Links that start with `/` are relative to https://docs.harper.fast.

## 1. Planning

### 1.1 Planning a Harper Application

A typical backend plan starts with a list of services: Postgres for data, Redis for caching, Express for the API, Socket.io for live updates, S3 for files. On Harper, most of that list is one component. The database, cache, API server, real-time messaging, blob storage, vector and full-text search, and web server all run in one Harper process, configured by one `config.yaml`.

This guide helps you plan an application around what Harper already provides, so you only add an outside service when Harper has a real gap. Read it before you choose a stack or install server-side dependencies.

#### What You Will Learn

- How to decide whether a requirement needs an outside service
- Which Harper feature replaces each commonly used backend service
- Which services still belong outside Harper
- Which dependencies and patterns usually mean you are rebuilding something Harper provides
- What a multi-feature application looks like as a single component

#### Prerequisites

- Completed [Create Your First Application](/learn/getting-started/create-your-first-application.md)
- Familiarity with [Harper Applications in Depth](/learn/developers/harper-applications-in-depth.md) is helpful

#### Start From What Harper Provides

For each requirement in your plan, ask:

> What does Harper already provide for this, and what application-specific behavior is left to write?

Add an outside service only when Harper has a gap for that requirement and you can point to the documentation that shows it. Familiarity with another tool is not a gap. Neither is not having found the Harper feature yet: check the table below first.

#### What Harper Replaces

If you would normally reach for a service in the left column, use the Harper feature in the middle column.

| Instead of                                                                       | Use in Harper                                                                                                                                 | Learn more                                                                                                                                     |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Postgres, MySQL, MongoDB, DynamoDB, an ORM (Prisma, Drizzle)                     | Tables defined with `@table` in a GraphQL schema, and `tables.X` in code                                                                      | [Schema](/reference/v5/database/schema.md), [Database API](/reference/v5/database/api.md)                                                      |
| Express, Fastify, Koa, Hono, Next.js API routes, serverless functions            | `@export` a table for automatic REST endpoints, `extends tables.X` to add logic, `extends Resource` for custom endpoints                      | [REST](/reference/v5/rest/overview.md), [Resource API](/reference/v5/resources/resource-api.md)                                                |
| Redis or Memcached in front of an API or database                                | A table with `@table(expiration: <seconds>)` and `tables.X.sourcedFrom(source)`                                                               | [Caching with Harper](/learn/developers/caching-with-harper.md)                                                                                |
| Socket.io, `ws`, Pusher, Ably, Redis pub/sub, a separate MQTT broker             | WebSocket or Server-Sent Events connections to a resource URL, which subscribe to its changes; MQTT is built in                               | [WebSockets](/reference/v5/rest/websockets.md), [MQTT](/reference/v5/mqtt/overview.md)                                                         |
| S3 or GCS for files the application manages                                      | A `Blob` field on a table                                                                                                                     | [Blob type](/reference/v5/database/schema.md#blob-type)                                                                                        |
| Pinecone, Weaviate, pgvector                                                     | `@indexed(type: "HNSW")` on a `[Float]` field                                                                                                 | [Vector indexing](/reference/v5/database/schema.md#vector-indexing)                                                                            |
| An embedding pipeline, or a provider SDK called to compute vectors               | `@embed(source: "...", model: "...")` on a `[Float]` field, or `models.embed()` in code _Added in: v5.1.0_                                    | [Models](/reference/v5/models/overview.md)                                                                                                     |
| Elasticsearch, Algolia, Meilisearch, Typesense                                   | A `FullText` field with `@fullText`, queried with relevance scores and highlights. Needs RocksDB and `@table(audit: true)` _Added in: v5.3.0_ | [Full-text search](/reference/v5/full-text-search/overview.md), [product catalog guide](/learn/developers/full-text-search-product-catalog.md) |
| `node-cron`, a `setInterval` loop, an external cron calling an endpoint          | A `scheduler` job in `config.yaml` _Added in: v5.2.0_                                                                                         | [Scheduler](/reference/v5/components/scheduler.md)                                                                                             |
| BullMQ, SQS, or RabbitMQ for the application's own background work               | A jobs table: write a row to enqueue work, and process pending rows from a `scheduler` job. Make the handler idempotent                       | [Scheduler](/reference/v5/components/scheduler.md)                                                                                             |
| A separate analytics database for application dashboards and counters            | Summary tables kept current when records are written, or rebuilt by a `scheduler` job; SQL for ad hoc reporting                               | [SQL](/reference/v5/operations-api/sql.md)                                                                                                     |
| Hand-rolled sessions, `passport`, `jsonwebtoken`, `bcrypt`                       | Harper users and roles, sessions, and JWTs; read the caller from `context.user`                                                               | [Security](/reference/v5/security/overview.md), [Users and roles](/reference/v5/users-and-roles/overview.md)                                   |
| Auth.js, `passport` strategies, or hand-written OAuth callbacks for social login | The [`@harperfast/oauth`](https://github.com/HarperFast/oauth) plugin, which turns OAuth and OIDC logins into Harper sessions                 | [`@harperfast/oauth`](https://github.com/HarperFast/oauth)                                                                                     |
| Nginx, Vercel, or Netlify for the frontend                                       | The `static` plugin                                                                                                                           | [Static files](/reference/v5/static-files/overview.md)                                                                                         |
| `dotenv`                                                                         | The `loadEnv` plugin                                                                                                                          | [Environment variables](/reference/v5/environment-variables/overview.md)                                                                       |
| A `tsc` or `ts-node` build step for server code                                  | Run `.ts` files directly                                                                                                                      | [TypeScript support](/reference/v5/components/javascript-environment.md#typescript-support)                                                    |
| A separate MCP server for your data                                              | Harper's built-in MCP interface                                                                                                               | [MCP](/reference/v5/mcp/overview.md)                                                                                                           |
| Docker Compose, or several deploy targets                                        | One `harper deploy`                                                                                                                           | [`harper deploy`](/reference/v5/cli/commands.md#harper-deploy), [Deploying from CI](/learn/developers/deploying-from-ci.md)                    |

#### What Stays Outside Harper

Some requirements do need an outside system. Call it from a resource, with `fetch` in a `Resource` class or a `sourcedFrom` source, rather than standing up another server to call it.

- **Email, SMS, and push notifications.** Send them through a provider.
- **Payment processing.**
- **Model providers.** Harper calls them for you through the [models API](/reference/v5/models/overview.md) (`models.generate()`, `models.embed()`, `@embed`), so you configure the provider instead of installing its SDK.
- **Identity providers** for social or single sign-on login, such as Google, GitHub, Okta, or Azure AD. `@harperfast/oauth` connects to them.
- **Large analytical queries over long history.** Precompute what the application shows in summary tables, and send raw history to a data warehouse by subscribing to the table.
- **Work spread across a fleet of outside workers.** Harper has no competing-consumer queue, and MQTT shared subscriptions are not supported. For the application's own background work, use the jobs table pattern above.
- **Upstream systems of record.** Cache them with `sourcedFrom` instead of replacing them.

#### Write Down Your Decisions

Before you write code, record one line per requirement in your plan or pull request description: the Harper feature you will use, what is left to write, and any outside service with the gap that justifies it.

```
- Product catalog -> Product table. Left to write: the schema.
- Supplier prices -> cache table with sourcedFrom. Left to write: the fetch to the supplier API.
- Live stock levels -> WebSocket subscription to /Product/<id>. Left to write: nothing on the server.
- Placing orders -> Order class that extends tables.Order. Left to write: the sign-in check.
- Order emails -> email provider, called from a scheduler job that sends mail for new orders. Gap: Harper does not send email.
```

Keep it proportional: a small change needs one line.

#### Signs You Are Rebuilding Something

Stop and check the table above if you are about to:

- Install a client for a database, cache, broker, queue, search engine, or vector store, such as `pg`, `mongodb`, `redis`, `ioredis`, `socket.io`, `kafkajs`, `bullmq`, `@elastic/elasticsearch`, or `@pinecone-database/pinecone`.
- Install a web framework such as `express`, `fastify`, or `koa`, or call `http.createServer()` or `app.listen()`. Every endpoint belongs in the Harper component, as a resource.
- Install an auth library such as `passport`, `jsonwebtoken`, or `bcrypt`, or keep users and sessions in a module-level `Map`.
- Write a resource that wraps a table with its own validation and storage. Extend the table with `extends tables.X` and call `super` instead.
- Add a second service to `docker-compose.yml`.

#### Example: A Storefront in One Component

A product catalog with a cached supplier price API, live stock levels, signed-in ordering, and a frontend would typically need Postgres, Redis, Socket.io, Express, and a frontend host. On Harper it is a schema, one resource file, and a `config.yaml`.

| Need                 | Typical stack                        | In this component                                     |
| -------------------- | ------------------------------------ | ----------------------------------------------------- |
| Product data         | Postgres, an ORM, and Express routes | `Product` table with `@export`, served at `/Product/` |
| Supplier price cache | Redis and cache-aside code           | `SupplierPrice` table with `expiration` and a source  |
| Live stock levels    | Socket.io and Redis pub/sub          | WebSocket connections to `/Product/<id>`              |
| Signed-in ordering   | Express, `passport`, and sessions    | An `Order` class reading `context.user`               |
| Frontend             | A separate host                      | The `static` plugin serving `web/`                    |

`schemas/catalog.graphql`:

```
type Product @table @export {
	id: ID @primaryKey
	name: String @indexed
	category: String @indexed
	stock: Int
}

type SupplierPrice @table(expiration: 300) @export {
	id: ID @primaryKey
	price: Float
	currency: String
}

type Order @table {
	id: ID @primaryKey
	productId: ID @indexed
	quantity: Int
	placedBy: String
	placedAt: Float
}
```

`Order` has no `@export`, because the `Order` class in `resources/catalog.ts` owns the `/Order/` endpoint. Exporting both the table and a class that extends it creates conflicting endpoints.

`resources/catalog.ts`:

```
import { tables } from 'harper';

const SUPPLIER_URL = process.env.SUPPLIER_URL ?? 'https://supplier.example.com';

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

tables.SupplierPrice.sourcedFrom({
	async get(id) {
		const response = await fetch(`${SUPPLIER_URL}/prices/${encodeURIComponent(id)}`, {
			signal: AbortSignal.timeout(5000),
		});
		if (response.status === 404) throw httpError(404, `No supplier price for ${id}`);
		if (!response.ok) throw httpError(502, `Supplier returned ${response.status}`);
		const { price, currency } = await response.json();
		return { id, price, currency };
	},
});

export class Order extends tables.Order {
	static async post(target, data, context) {
		const username = context?.user?.username;
		if (!username) throw httpError(401, 'Sign in to place an order');
		const { productId, quantity } = (await data) ?? {};
		if (typeof productId !== 'string' || !Number.isInteger(quantity) || quantity < 1) {
			throw httpError(400, 'An order needs a productId and a positive whole quantity');
		}
		return tables.Order.create({ productId, quantity, placedBy: username, placedAt: Date.now() });
	}

	static put() {
		throw httpError(405, 'Orders cannot be replaced');
	}

	static patch() {
		throw httpError(405, 'Orders cannot be edited');
	}
}
```

The supplier source encodes the ID into the URL, gives up after 5 seconds, returns `404` when the supplier has no price, and stores only the fields the table declares, so new supplier fields never reach the public `/SupplierPrice/` endpoint.

`Order.post()` checks for a username rather than only `context.user`, because an anonymous MCP session arrives as a user with an empty username. It copies only `productId` and `quantity` from the request body, so callers cannot set `placedBy` or `placedAt`. It writes with `tables.Order.create()`, a trusted server-side call, so customers need no permission on the `Order` table. A role with insert or update permission on `Order` could otherwise write any `placedBy` through the Operations API, or through the inherited `PUT` and `PATCH` handlers, which this class replaces with `405` responses.

`config.yaml`:

```
rest: true
graphqlSchema:
  files: 'schemas/*.graphql'
jsResource:
  files: 'resources/*.ts'
static:
  files: 'web/**'
  index: true
```

With this component running, a `web/index.html` file, a `Product` record, and `SUPPLIER_URL` pointing at your supplier:

- `GET /SupplierPrice/<id>` calls the supplier, then serves the cached record for 300 seconds.
- A WebSocket connection to `/Product/<id>` receives the current record, then updates as it changes. If several writes land before an update is delivered, it receives only the newest.
- `POST /Order/` from a signed-in user creates an order with `placedBy` set to that user. Without a signed-in user it returns `401`, an invalid body returns `400`, and `PUT` or `PATCH` on an order returns `405`.
- `/` serves `web/index.html`.

The REST endpoints follow your [roles and permissions](/reference/v5/users-and-roles/overview.md). Here a customer role needs read access to `Product` and `SupplierPrice`, and no access to `Order`. Development installs and `harper dev` trust requests from the same machine ([`authentication.authorizeLocal`](/reference/v5/security/configuration.md#authorizelocal)), so a local `curl` without credentials runs as the built-in `local` super user and passes the sign-in check. Test sign-in with `authorizeLocal` turned off, or from another host.

#### Additional Resources

- [Harper Applications in Depth](/learn/developers/harper-applications-in-depth.md): how components, plugins, and configuration fit together
- [Caching with Harper](/learn/developers/caching-with-harper.md): a full walkthrough of cache tables and sources
- [Semantic Caching with Vector Indexing](/learn/developers/semantic-caching-vector-indexing.md): vector search in an application
- [Full-Text Search for a Product Catalog](/learn/developers/full-text-search-product-catalog.md): native full-text search
- [Using AI Agents](/learn/getting-started/using-agents.md): Harper skills that give coding agents this guidance
- [Resource API](/reference/v5/resources/resource-api.md): extending tables and writing custom resources

## 2. Schema & Data Design

### 2.1 Adding Tables with Schemas

Instructions for the agent to follow when adding tables to a Harper database.

**Instead of:** Postgres, MySQL, MongoDB, DynamoDB, Supabase, Firebase. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Use this skill when you need to define new data structures or modify existing ones in a Harper database.

#### How It Works

1. **Create Dedicated Schema Files**: Prefer having a dedicated schema `.graphql` file for each table. Check the `config.yaml` file under `graphqlSchema.files` to see how it's configured. It typically accepts wildcards (e.g., `schemas/*.graphql`), but may be configured to point at a single file.
2. **Use Directives**: All available directives for defining your schema are defined in `node_modules/harper/schema.graphql`. Common directives include `@table`, `@export`, `@primaryKey`, `@indexed`, and `@relationship`.
3. **Define Relationships**: Link tables together using the `@relationship` directive. For more details, see the [Defining Relationships](defining-relationships.md) skill.
4. **Enable Automatic APIs**: If you add `@table @export` to a schema type, Harper automatically sets up REST and WebSocket APIs for basic CRUD operations against that table. **Important**: REST endpoints also require `rest: true` in `config.yaml` — without it, `@export`ed tables will not respond to HTTP requests. For a detailed list of available endpoints and how to use them, see the [Automatic REST APIs](automatic-apis.md) skill.
   - `GET /{TableName}`: Describes the resource itself — table, database, and declared attributes. No trailing slash.
   - `GET /{TableName}/`: Lists all records (supports filtering, sorting, and pagination via query parameters). See the [Querying REST APIs](querying-rest-apis.md) skill for details.
   - `GET /{TableName}/{id}`: Retrieves a single record by its primary key.
   - `POST /{TableName}/`: Creates a record and returns `201` with the Harper-assigned primary key in the `Location` response header (the bare key, not a URL). **The trailing slash is required** — `POST /{TableName}` returns `404`, and `POST /{TableName}/{id}` returns `405`.
   - `PUT /{TableName}/{id}`: Creates **or replaces** the record at `{id}` (upsert). **Properties omitted from the body are removed** — send the complete record, or use `PATCH` to change a subset. Three exceptions survive the replacement: an `@updatedTime` attribute is re-stamped with the time of the write, a `@createdTime` attribute keeps its original value, and the primary key is forced to match the `{id}` in the URL, so a mismatched key in the body cannot create a second record.
   - `PATCH /{TableName}/{id}`: Merges the request body into the existing record, preserving unspecified properties. The merge is **shallow** — a nested object in the body replaces the stored one wholesale rather than being deep-merged.
   - `DELETE /{TableName}/{id}`: Deletes a single record by its primary key.
   - `DELETE /{TableName}/`: Deletes every record matching the query parameters. **With no query parameters it matches — and deletes — every record in the table.** Always pass a filter unless emptying the table is the intent.
5. **Consider Table Extensions**: If you are going to [extend the table](./extending-tables.md) in your resources, then do not `@export` the table from the schema.

#### Examples

In a hypothetical `schemas/ExamplePerson.graphql`:

```graphql
type ExamplePerson @table @export {
	id: ID @primaryKey
	name: String
	tag: String @indexed
}
```

### 2.2 Schema Design and GraphQL Tooling

Instructions for the agent to follow when designing Harper database schemas using GraphQL type definitions, core directives, and tooling configuration.

#### When to Use

Apply this rule when creating or modifying Harper schema files (`.graphql`), configuring schema loading in `config.yaml`, or adding directives to table types and fields. Use it any time a task involves defining tables, indexes, primary keys, exports, or field-level behaviors.

#### How It Works

1. **Load the schema via `graphqlSchema` in `config.yaml`**: Declare the schema file path under the `graphqlSchema` plugin key.

   ```yaml
   graphqlSchema:
     files: 'schema.graphql'
   ```

   Both plugins and applications can specify schemas.

2. **Mark types as tables with `@table`**: Every type that should become a Harper database table must carry `@table`. The type name becomes the table name by default.

   ```graphql
   type Dog @table {
   	id: Long @primaryKey
   	name: String
   	breed: String
   	age: Int
   }
   ```

   Use `@table` arguments to override defaults:

   | Argument                 | Type      | Default                       | Description                                                           |
   | ------------------------ | --------- | ----------------------------- | --------------------------------------------------------------------- |
   | `table`                  | `String`  | type name                     | Override the table name                                               |
   | `database`               | `String`  | `"data"`                      | Database to place the table in                                        |
   | `expiration`             | `Int`     | —                             | Seconds until a record goes stale                                     |
   | `eviction`               | `Int`     | `0`                           | Additional seconds after `expiration` before physical removal         |
   | `scanInterval`           | `Int`     | `(expiration + eviction) / 4` | Seconds between eviction scans                                        |
   | `replicate`              | `Boolean` | `true`                        | Enable replication of this table                                      |
   | `replicaExpiration`      | `Float`   | `3600`                        | Seconds to keep a local residency replica; `0` stops new admissions   |
   | `replicaRefreshFraction` | `Float`   | `0.5`                         | Fraction of `replicaExpiration` after which a read renews the replica |
   | `audit`                  | `Boolean` | `logging.auditLog`            | Enable the table's transaction log                                    |
   | `cacheControl`           | `String`  | —                             | `Cache-Control` header on anonymous GET/HEAD 200/304 responses        |
   | `randomAccessFields`     | `Boolean` | `storage.randomAccessFields`  | Pin this table's record encoding                                      |

3. **Designate a primary key with `@primaryKey`**: Every table type must have exactly one field marked `@primaryKey`. Primary keys must be unique; duplicate inserts are rejected.

   ```graphql
   type Product @table {
   	id: Long @primaryKey
   	name: String
   }
   ```

   If no primary key is provided on insert, Harper auto-generates one:
   - **UUID string** — when type is `String` or `ID`
   - **Auto-incrementing integer** — when type is `Int`, `Long`, or `Any`

   Use `Long` or `Any` for auto-generated numeric keys; `Int` is 32-bit and may be insufficient for large tables.

4. **Add secondary indexes with `@indexed`**: Apply `@indexed` to any field that must be filterable in REST queries, SQL, or NoSQL operations.

   ```graphql
   type Product @table {
   	id: Long @primaryKey
   	category: String @indexed
   	price: Float @indexed
   }
   ```

   - If the field value is an array, each element is individually indexed.
   - Null values are indexed by default, enabling queries like `GET /Product/?category=null`.
   - Adding `@indexed` to a table that already has records starts a background index build; the table stays readable and writable. Queries needing the index return `503` with code `INDEX_REBUILDING` until the build completes.

5. **Expose tables externally with `@export`**: Apply `@export` to make a table accessible via REST, MQTT, and other interfaces. The optional `name` parameter sets the URL path segment.

   ```graphql
   type MyTable @table @export(name: "my-table") {
   	id: Long @primaryKey
   }
   ```

   - Without `name`, the type name is used as the path segment.
   - `@export` alone does not serve HTTP traffic — REST must also be enabled for the application in `config.yaml` with `rest: true` or by Harper's built-in default.
   - `@export` is a routing directive, not access control. Omitting it returns 404 to callers but does not protect the data from the Operations API or SQL.

6. **Prevent extra properties with `@sealed`**: Apply `@sealed` to a type to reject records that include properties beyond those declared in the schema.

   ```graphql
   type StrictRecord @table @sealed {
   	id: Long @primaryKey
   	name: String
   }
   ```

7. **Use field directives for automated behaviors**: Apply these to individual fields as needed:
   - `@createdTime` — assigns Unix epoch milliseconds on record creation
   - `@updatedTime` — assigns Unix epoch milliseconds on every update
   - `@expiresAt` — marks a field as the record's absolute expiration timestamp (Unix epoch milliseconds); overrides the table-level `expiration` default per record
   - `@hidden` — suppresses the field from MCP tool descriptors and OpenAPI documents (metadata visibility only, not access control)

8. **Use `@embed`** to automatically compute an embedding vector for an attribute whenever the source field is written (requires `source` and `model` arguments; field type must be `[Float]`):

   ```graphql
   type Document @table {
   	id: Long @primaryKey
   	text: String
   	embedding: [Float] @embed(source: "text", model: "default")
   }
   ```

   - `source`: the name of the field to embed, passed as a string literal.
   - `model`: the logical name of a configured embedding model, passed as a string literal.
   - The attribute type must be `[Float]`.
   - The attribute is automatically indexed with an HNSW vector index and is immediately searchable by similarity.

#### Examples

**Minimal two-table schema:**

```graphql
type Dog @table {
	id: Long @primaryKey
	name: String
	breed: String
	age: Int
}

type Breed @table {
	id: Long @primaryKey
	name: String @indexed
}
```

**Table with overridden name and database:**

```graphql
type Product @table(table: "products", database: "commerce") {
	id: Long @primaryKey
	name: String @indexed
	price: Float @indexed
}
```

**Caching table with expiration and eviction:**

```graphql
# Expire after 5 minutes, evict after 1 hour, scan every 10 minutes
type WeatherCache @table(expiration: 300, eviction: 3300, scanInterval: 600) {
	id: ID @primaryKey
	temperature: Float
}
```

**Exported table with public cache control:**

```graphql
type Product @table(cacheControl: "public, max-age=60") @export {
	id: Long @primaryKey
	name: String
	price: Float
}
```

**Table with timestamps and per-record expiration:**

```graphql
type Session @table {
	id: ID @primaryKey
	token: String
	createdAt: Long @createdTime
	updatedAt: Long @updatedTime
	expiresAt: Long @expiresAt
}
```

**Sealed table with hidden field:**

```graphql
type Customer @table @sealed {
	id: Long @primaryKey
	name: String
	creditScore: Int @hidden
}
```

**`config.yaml` loading the schema:**

```yaml
graphqlSchema:
  files: 'schema.graphql'
```

#### Notes

- Schemas are flexible by default — records may include additional properties beyond those declared. Use `@sealed` to prevent this.
- All tables default to the `"data"` database. When designing plugins or applications, use unique `database` names in `@table` to avoid table naming collisions.
- Disabling replication on a table (`replicate: false`) and re-enabling it later will not catch up on writes made while replication was disabled.
- `@export` is a routing directive, not an access-control mechanism. Use role-level grants and `attribute_permissions` to restrict data access.
- `@hidden` (on both types and fields) is a metadata-visibility directive only. It does not restrict data access through REST, MQTT, SQL, or the Operations API.
- `expiration` and `eviction` are saved with the table. Omitting an argument from `@table` clears the previously saved value; setting it to `0` also clears it. Records already written keep the expiry they were given.
- A full-record `put` that omits an `@expiresAt` field clears it; a `patch` of other fields preserves it.
- `scanInterval` uses fixed clock-aligned times based on the server's local timezone — eviction timing is not affected by server startup time.
- `cacheControl` emits the header only on anonymous (unauthenticated) GET/HEAD 200/304 responses. Authenticated responses always receive `Cache-Control: private, no-cache`.

### 2.3 Defining Relationships Between Tables in Harper

Instructions for the agent to follow when defining and querying relationships between tables in Harper using the `@relationship` directive.

**Instead of:** ORM relations and join tables (Prisma, Drizzle, Sequelize). Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when adding foreign-key relationships between schema tables, enabling join queries, or selecting nested related records in query results. Use it any time a schema type needs to reference records in another table via a `@relationship` directive.

#### How It Works

1. **Use `@relationship(from: attribute)` for many-to-one or many-to-many**: Place this on the field whose table holds the foreign key. The `from` argument names the attribute in this table that stores the foreign key referencing the target table's primary key.

   ```graphql
   type RealityShow @table @export {
   	id: Long @primaryKey
   	networkId: Long @indexed
   	network: Network @relationship(from: networkId) # many-to-one
   	title: String @indexed
   }

   type Network @table @export {
   	id: Long @primaryKey
   	name: String @indexed
   }
   ```

   If the foreign key attribute is an array, the relationship becomes many-to-many:

   ```graphql
   type RealityShow @table @export {
   	id: Long @primaryKey
   	networkIds: [Long] @indexed
   	networks: [Network] @relationship(from: networkIds)
   }
   ```

2. **Use `@relationship(to: attribute)` for one-to-many or many-to-many**: Place this on the field whose table holds the primary key. The `to` argument names the attribute in the _target_ table that stores the foreign key. The result type must be an array.

   ```graphql
   type Network @table @export {
   	id: Long @primaryKey
   	name: String @indexed
   	shows: [RealityShow] @relationship(to: networkId) # one-to-many
   }
   ```

3. **Use `@relationship(from: attribute, to: attribute)` for foreign-key-to-foreign-key joins**: Specify both `from` and `to` when neither side uses the primary key. The result type must be an array. Harper resolves the relationship by searching the target table's `to` attribute for matches using this record's `from` attribute value.

   ```graphql
   type OrderItem @table @export {
   	id: Long @primaryKey
   	orderId: Long @indexed
   	productSku: Long @indexed
   	products: [Product] @relationship(from: productSku, to: sku)
   }

   type Product @table @export {
   	id: Long @primaryKey
   	sku: Long @indexed
   	name: String
   }
   ```

4. **Query across relationships using dot-syntax**: Filter by related table attributes using dot-chained paths. This behaves as an INNER JOIN — only parents with a matching related record are returned.

   ```
   GET /RealityShow?network.name=Bravo
   GET /Product/?brand.name=Microsoft
   GET /Brand/?products.name=Keyboard
   ```

5. **Include relationship fields in results using `select()`**: Relationship attributes are not included by default. Use `select()` to project them. Selecting a relationship without an outer dot-syntax filter behaves as a LEFT JOIN.

   ```
   GET /Product/?brand.name=Microsoft&select(name,brand)
   GET /Product/?brand.name=Microsoft&select(name,brand{name})
   GET /Product/?name=Keyboard&select(name,brand{name,id})
   ```

6. **Apply conditions, sort, and pagination to nested related records using bracket syntax inside `select()`**: Use square brackets after the relationship name inside `select()` to filter, sort, and page each parent's related records independently.

   | Nested option      | Behavior                                                                   |
   | ------------------ | -------------------------------------------------------------------------- |
   | Conditions         | Qualify children; combine with `&` (AND), `\|` (OR), and groups.           |
   | `sort(price)`      | Order eligible children before pagination.                                 |
   | `limit(end)`       | Return at most `end` children per parent.                                  |
   | `limit(start,end)` | Skip `start` eligible children and return at most `end - start`.           |
   | `select(id,price)` | Project fields from returned children; omit to return whole child records. |

   Invalid `limit()` bounds (negative or fractional values) return HTTP 400. `limit(0)` returns no children without reading them.

7. **Use bracket syntax on the relationship name in the query string to require one related record to meet multiple conditions**: This is distinct from separate `&`-joined conditions, which may be satisfied by different related records.

   ```
   GET /Brand/?products[name=Keyboard&price=ge=30]
   ```

   Inside brackets, name attributes of the related table directly (e.g., `price`, not `products.price`). Values convert to the attribute's schema type, so `price=ge=30` needs no `number:` prefix inside brackets.

8. **Combine OR filters with child sorting and pagination**: Group OR conditions inside the relationship selection with `[condition1|condition2]`, then append `sort()`, `limit()`, and `select()` with `&`.

   ```
   GET /Brand/?sort(name,id)&limit(0,20)&select(id,name,products[[price=lt=number:30|price=ge=number:60]&sort(-price,id)&limit(1,2)&select(id,name,price)])
   ```

9. **Index foreign key and filter fields**: Keep relationship lookup fields and outer filter fields indexed. The `from` or `to` attribute referenced in `@relationship` should carry `@indexed`.

#### Examples

##### Many-to-one with join query

```graphql
type Product @table @export {
	id: Long @primaryKey
	name: String
	brandId: Long @indexed
	brand: Brand @relationship(from: "brandId")
}

type Brand @table @export {
	id: Long @primaryKey
	name: String
	products: [Product] @relationship(to: "brandId")
}
```

```
GET /Product/?brand.name=Microsoft&select(name,brand{name,id})
GET /Brand/?products.name=Keyboard
```

##### Many-to-many with array foreign key

```graphql
type Product @table @export {
	id: Long @primaryKey
	name: String
	resellerIds: [Long] @indexed
	resellers: [Reseller] @relationship(from: "resellerIds")
}
```

```
GET /Product/?resellers.name=Cool Shop&select(id,name,resellers{name,id})
```

##### Nested filtering and pagination

```graphql
type Brand @table @export {
	id: Int @primaryKey
	name: String @indexed
	products: [Product] @relationship(to: "brandId")
}

type Product @table @export {
	id: ID @primaryKey
	brandId: Int @indexed
	name: String
	price: Int @indexed
}
```

Keep every brand; show its cheapest product costing at least 30 (LEFT JOIN behavior — Budget Basics remains with an empty product list):

```
GET /Brand/?select(id,name,products[price=ge=number:30&sort(price)&limit(1)&select(id,name,price)])
```

Return only qualifying brands; inherit the outer price filter into nested results:

```
GET /Brand/?products.price=ge=number:30&select(id,name,products[sort(price)&limit(1)&select(id,name,price)])
```

Page through each brand's qualifying products (offset applies independently per brand):

```
GET /Brand/?products.price=ge=number:30&select(id,name,products[sort(price)&limit(1,2)&select(id,name,price)])
```

Bound parent pages with stable sorting:

```
GET /Brand/?products.price=ge=number:30&sort(name,id)&limit(0,20)&select(id,name,products[sort(price,id)&limit(1)&select(id,name,price)])
```

##### Conditions through several relationships

```graphql
type Company @table @export {
	id: ID @primaryKey
	departments: [Department] @relationship(to: "companyId")
}

type Department @table @export {
	id: ID @primaryKey
	companyId: ID @indexed
	employees: [Employee] @relationship(to: "departmentId")
}

type Employee @table @export {
	id: ID @primaryKey
	departmentId: ID @indexed
	tag: String @indexed
	level: Int @indexed
}
```

| Query                                                                      | Matches    | Why                                                         |
| -------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------- |
| `departments.employees.tag=oncall&departments.employees.level=ge=number:3` | c1, c2, c3 | each condition may be met by a different department         |
| `departments[employees.tag=oncall&employees.level=ge=number:3]`            | c1, c2     | one department must meet both, possibly by different people |
| `departments[employees[tag=oncall&level=ge=3]]`                            | c2         | one employee must meet both                                 |
| `departments.employees[tag=oncall&level=ge=3]`                             | c2         | same as the previous row                                    |

#### Notes

- `@relationship(from: ...)` — the foreign key is in **this** table; result type can be singular or array.
- `@relationship(to: ...)` — the foreign key is in the **target** table; result type **must** be an array.
- `@relationship(from: attribute, to: attribute)` — foreign-key-to-foreign-key join; result type **must** be an array.
- Selecting a relationship without an outer dot-syntax filter is a LEFT JOIN; parents without matching related records are retained.
- An outer filter joined with `&` (e.g., `products.price=ge=number:30`) removes parents without a qualifying related record **and** narrows the related records returned by `select()`. A condition inside an OR only decides which parents match; it does not narrow selected related records.
- A nested filter inside `select(...,products[...])` only narrows projected children; it does not remove the parent.
- Separate `&`-joined conditions on a one-to-many relationship may each be satisfied by a **different** related record. Use `relationship[cond1&cond2]` bracket syntax to require one related record to meet all conditions.
- Self-referential relationships (a table referencing itself) are supported for parent-child hierarchies.
- Nested filters require a table-backed relationship. Filters on plain JSON projections or full-text predicates inside a relationship selection return HTTP 400.
- Keep parent pages small using outer `limit()`; a nested `limit()` bounds children per parent, not the number of parents.

### 2.4 Vector Indexing with HNSW

Instructions for the agent to enable HNSW vector indexes on table attributes and query them for similarity search in Harper.

**Instead of:** Pinecone, Weaviate, pgvector. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when adding a vector similarity search capability to a Harper table — for example, storing text embeddings and querying for nearest neighbors, filtering by distance threshold, or combining vector search with record-level access control. See [adding-tables-with-schemas.md](adding-tables-with-schemas.md) for how to define the table schema before adding a vector index.

#### How It Works

1. **Declare the vector index on a `[Float]` attribute** using `@indexed(type: "HNSW")` in the schema:

   ```graphql
   type Document @table {
   	id: Long @primaryKey
   	textEmbeddings: [Float] @indexed(type: "HNSW")
   }
   ```

2. **Query nearest neighbors** using `Document.search()` with a `sort` descriptor. Set `attribute` to the indexed field and `target` to the query vector:

   ```javascript
   let results = Document.search({
   	sort: { attribute: 'textEmbeddings', target: searchVector },
   	limit: 5,
   });
   ```

3. **Combine with filter conditions** to narrow results before or during graph traversal:

   ```javascript
   let results = Document.search({
   	conditions: [{ attribute: 'price', comparator: 'lt', value: 50 }],
   	sort: { attribute: 'textEmbeddings', target: searchVector },
   	limit: 5,
   });
   ```

4. **Filter by distance threshold** using `target` on a condition with `lt` or `le`. This returns records within a similarity cutoff without ranking by distance:

   ```javascript
   let results = Document.search({
   	conditions: {
   		attribute: 'textEmbeddings',
   		comparator: 'lt',
   		value: 0.1,
   		target: searchVector,
   	},
   });
   ```

5. **Include computed distance in results** by adding `'$distance'` to `select`:

   ```javascript
   let results = Document.search({
   	select: ['name', '$distance'],
   	sort: { attribute: 'textEmbeddings', target: searchVector },
   	limit: 5,
   });
   ```

6. **Override per-query search options** on the `sort` descriptor. Use `distance` to change the distance function and `ef` to tune the exploration budget:

   ```javascript
   let results = Document.search({
   	sort: { attribute: 'textEmbeddings', target: searchVector, distance: 'dotProduct', ef: 200 },
   	limit: 5,
   });
   ```

7. **Apply a function predicate during traversal** using `vectorFilter`. The function receives each candidate record and must return a synchronous boolean. It must be side-effect free and fast:

   ```javascript
   let results = Document.search(
   	{
   		sort: { attribute: 'textEmbeddings', target: searchVector },
   		vectorFilter: (record) =>
   			record.tenantId === context.user.tenantId && record.status === 'published',
   		limit: 10,
   	},
   	context,
   );
   ```

8. **Tune filtered traversal** when a selective `vectorFilter` exhausts the visit budget (`ef * filterExpansion` nodes). Raise `filterExpansion` or `ef` on the `sort` descriptor:

   ```javascript
   let results = Document.search(
   	{
   		sort: { attribute: 'textEmbeddings', target: searchVector, ef: 200, filterExpansion: 40 },
   		vectorFilter: (record) => record.category === 'rare',
   		limit: 10,
   	},
   	context,
   );
   ```

9. **Enforce row-level access control** using `rowFilter` on the search target. Attach it in an operation override before query planning runs:

   ```javascript
   function canReadReport(record, context) {
   	const user = context.user;
   	if (user?.role?.permission?.super_user) return true;
   	return user?.username != null && record.ownerId != null && record.ownerId === user.username;
   }

   export class Reports extends tables.Reports {
   	search(target) {
   		target.rowFilter = canReadReport;
   		return super.search(target);
   	}
   }
   ```

   `rowFilter` participates in HNSW traversal — the caller receives the k nearest _matching_ records. It must be synchronous, side-effect free, and fast. It is not available through REST; set it only from the JavaScript API.

10. **Configure HNSW index parameters** directly in the `@indexed` directive:

    ```graphql
    type Document @table {
    	id: Long @primaryKey
    	textEmbeddings: [Float]
    		@indexed(type: "HNSW", distance: "euclidean", optimizeRouting: 0, efConstructionSearch: 100)
    }
    ```

11. **Enable int8 quantization** to reduce index size and memory usage:

    ```graphql
    type Document @table {
    	id: Long @primaryKey
    	textEmbeddings: [Float] @indexed(type: "HNSW", quantization: "int8")
    }
    ```

    Graph navigation uses quantized distances. Nearest-neighbor `sort` queries are re-ranked against full-precision vectors. Distance-threshold queries filter on approximate distance.

#### Examples

##### Full schema with custom HNSW parameters

```graphql
type Document @table {
	id: Long @primaryKey
	textEmbeddings: [Float]
		@indexed(type: "HNSW", distance: "euclidean", optimizeRouting: 0, efConstructionSearch: 100)
}
```

##### Nearest-neighbor search with distance output

```javascript
let results = Document.search({
	select: ['name', '$distance'],
	sort: { attribute: 'textEmbeddings', target: searchVector },
	limit: 5,
});
```

##### Filtered vector search with function predicate and tuned traversal

```javascript
let results = Document.search(
	{
		sort: { attribute: 'textEmbeddings', target: searchVector, ef: 200, filterExpansion: 40 },
		vectorFilter: (record) => record.category === 'rare',
		limit: 10,
	},
	context,
);
```

##### Row-level access control with `rowFilter` and `eventFilter` on subscriptions

```javascript
export class Reports extends tables.Reports {
	get(target) {
		const context = this.getContext();
		if (target.isCollection) {
			target.rowFilter = canReadReport;
		} else if (!canReadReport(this, context)) {
			return new Response(null, { status: 404 });
		}
		return super.get(target);
	}

	search(target) {
		target.rowFilter = canReadReport;
		return super.search(target);
	}

	subscribe(request) {
		request.rowFilter = canReadReport;
		return super.subscribe(request);
	}
}
```

#### Notes

##### HNSW Parameters

| Parameter              | Default           | Description                                                                                |
| ---------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| `distance`             | `"cosine"`        | Distance function: `"cosine"`, `"euclidean"`, or `"dotProduct"`                            |
| `efConstruction`       | `100`             | Max nodes explored during index construction. Higher = better recall                       |
| `M`                    | `16`              | Preferred connections per graph layer                                                      |
| `optimizeRouting`      | `0.5`             | Heuristic aggressiveness for omitting redundant connections (0 = off, 1 = most aggressive) |
| `mL`                   | computed from `M` | Normalization factor for level generation                                                  |
| `efConstructionSearch` | auto-scaled       | Max nodes explored during search. When unset, auto-scales with index size                  |
| `quantization`         | —                 | `"int8"` stores vectors quantized to int8                                                  |
| `filterExpansion`      | `24`              | Visit-budget multiplier for filtered search: visits at most `ef * filterExpansion` nodes   |

- The correct parameter name is `efConstructionSearch` (not `efSearchConstruction`). Changing it on an existing index does not trigger a rebuild; only structural parameters (`distance`, `M`, `efConstruction`, `quantization`) rebuild the index when changed.
- `vectorFilter` and `rowFilter` are JavaScript API only — they cannot be set through REST or query strings.
- `rowFilter` does not apply to a direct primary-key `get`. Perform that check explicitly in a `get()` override.
- A `target` on a condition requires `lt` or `le` as the comparator. Any other comparator with `target` is rejected with a 400.
- `$distance` is not set by a threshold condition that another condition drives, or by one on a relationship path. Add a `sort` on the vector with the same `target` to select it in those cases.
- When a subscription has a `rowFilter`, non-row events are withheld unless an `eventFilter` explicitly accepts them. Transaction and reload control events continue to pass.

### 2.5 Using the Blob Data Type

Instructions for the agent to follow when storing and retrieving large binary content using the `Blob` data type in Harper.

**Instead of:** S3 or GCS buckets for app-managed files. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when a schema field needs to store large binary content such as images, video, audio, or large HTML — typically content larger than 20KB. Use `Blob` instead of `Bytes` when streaming support and out-of-record storage are required. See [handling-binary-data](handling-binary-data.md) for broader binary data guidance.

#### How It Works

1. **Declare a `Blob` field in your schema**: Add a field typed as `Blob` to your table definition.

   ```graphql
   type MyTable @table {
   	id: Any! @primaryKey
   	data: Blob
   }
   ```

2. **Create and store a blob with `createBlob()`**: Pass a buffer, string, or stream to `createBlob()`, then `put` the record.

   ```javascript
   let blob = createBlob(largeBuffer);
   await MyTable.put({ id: 'my-record', data: blob });
   ```

3. **Retrieve blob data using standard Web API methods**: Use `.bytes()`, `.text()`, or `.stream()` on the retrieved field.

   ```javascript
   let record = await MyTable.get('my-record');
   let buffer = await record.data.bytes(); // ArrayBuffer
   let text = await record.data.text(); // string
   let stream = record.data.stream(); // ReadableStream
   ```

4. **Use `saveBeforeCommit` when full write must complete before commit**: By default, blobs are not ACID-compliant — a record can reference a blob before it is fully written. Set `saveBeforeCommit: true` to block the transaction until the blob is fully saved.

   ```javascript
   let blob = createBlob(stream, { saveBeforeCommit: true });
   await MyTable.put({ id: 'my-record', data: blob });
   // put() resolves only after blob is fully written and record is committed
   ```

5. **Register an error handler when returning a blob via REST**: Handle interrupted streams to avoid stale references.

   ```javascript
   export class MyEndpoint extends MyTable {
   	static async get(target) {
   		const record = await super.get(target);
   		let blob = record?.data;
   		if (!blob) return record;
   		blob.on('error', () => {
   			MyTable.invalidate(target);
   		});
   		return { status: 200, headers: {}, body: blob };
   	}
   }
   ```

6. **Pass `BlobOptions` to control storage behavior**: `createBlob()` accepts an options object as its second argument.

   | Option             | Type      | Default     | Description                                                                         |
   | ------------------ | --------- | ----------- | ----------------------------------------------------------------------------------- |
   | `type`             | `string`  | `undefined` | MIME type (e.g., `image/jpeg`). Used when serving HTTP and readable via `blob.type` |
   | `size`             | `number`  | `undefined` | Size in bytes if known ahead of time; otherwise inferred                            |
   | `saveBeforeCommit` | `boolean` | `false`     | Wait until blob is fully written before the transaction commits                     |
   | `compress`         | `boolean` | `false`     | Compress stored data with deflate                                                   |
   | `flush`            | `boolean` | `false`     | Flush file to disk after writing, before the `createBlob` promise chain resolves    |

#### Examples

**Store an image with a MIME type:**

```javascript
let blob = createBlob(imageBuffer, { type: 'image/jpeg' });
await Photo.put({ id, data: blob });
```

**Stream a blob in as it streams out (low-latency passthrough):**

```javascript
let blob = createBlob(incomingStream);
await MyTable.put({ id: 'my-record', data: blob });

let record = await MyTable.get('my-record');
let outgoingStream = record.data.stream();
```

**Wait for full write before commit:**

```javascript
let blob = createBlob(stream, { saveBeforeCommit: true });
await MyTable.put({ id: 'my-record', data: blob });
```

#### Notes

- `Blob` implements the Web API `Blob` interface. All standard methods — `.text()`, `.arrayBuffer()`, `.stream()`, `.slice()`, and `.bytes()` — are available on retrieved blob fields.
- Blobs are stored **separately from the record**, not within it. If you need the binary data to be a true ACID-committed part of the record, use a `Bytes` field instead.
- Any string or buffer assigned to a `Blob`-typed field in a `put`, `patch`, or `publish` is automatically coerced to a `Blob` — manual `createBlob()` calls are not required in those cases.
- Use `saveBeforeCommit: true` whenever downstream consumers must not read a partially written blob.

### 2.6 Handling Binary Data

Instructions for the agent to follow when storing and serving binary data (images, audio, arbitrary content types) in Harper.

**Instead of:** S3 or GCS buckets for app-managed files. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when a Harper resource needs to accept, store, or serve binary payloads such as images, audio files, or calendar data. Use it when clients send raw binary via `PUT`/`POST`, or when they send `base64`-encoded data inside a JSON body.

#### How It Works

1. **Accept base64-encoded binary from JSON clients**: REST clients that cannot post raw binary send `base64` inside a JSON body. In the resource override, `await` the `record` promise before reading any fields — reading fields off the unresolved promise silently yields `undefined` and stores the raw base64 string. Decode the field with `Buffer.from` and wrap it with `createBlob`, recording the MIME type.

   ```typescript
   import { type RequestTargetOrId, tables, createBlob } from 'harper';

   export class Photo extends tables.Photo {
   	static async post(target: RequestTargetOrId, record: any) {
   		const body = await record;
   		if (!body) return new Response('A JSON body is required', { status: 400 });
   		if (body.data) {
   			body.data = createBlob(Buffer.from(body.data, body.encoding || 'base64'), {
   				type: body.contentType || 'application/octet-stream',
   			});
   		}
   		return super.post(target, body);
   	}
   }
   ```

2. **Serve binary from a resource**: Override `get` to return a response object with the blob's MIME type in the `Content-Type` header and the blob as the body. Harper streams it to the client.

   ```typescript
   export class Photo extends tables.Photo {
   	static async get(target: RequestTargetOrId) {
   		const record = await super.get(target);
   		if (record?.data) {
   			return {
   				status: 200,
   				headers: { 'Content-Type': record.data.type || 'application/octet-stream' },
   				body: record.data,
   			};
   		}
   		return record;
   	}
   }
   ```

3. **Store arbitrary content types via raw PUT/POST**: When a `PUT` or `POST` arrives with a non-standard `Content-Type` (e.g., `text/calendar`, `image/gif`), Harper automatically stores the content as a record with `contentType` and `data` properties. Retrieving that record returns the response with the original `Content-Type` and body. If the content type is not from the `text` family, the data is treated as binary (a Node.js `Buffer`).

   Use `application/octet-stream` for generic binary data, or target a specific property:

   ```
   PUT /my-resource/33/image
   Content-Type: image/gif

   ...image data...
   ```

#### Examples

**Storing a calendar entry with a raw PUT:**

```
PUT /my-resource/33
Content-Type: text/calendar

BEGIN:VCALENDAR
VERSION:2.0
...
```

Harper stores this as:

```json
{ "contentType": "text/calendar", "data": "BEGIN:VCALENDAR\nVERSION:2.0\n..." }
```

**Full resource class handling base64 JSON upload and binary serving:**

```typescript
import { type RequestTargetOrId, tables, createBlob } from 'harper';

export class Photo extends tables.Photo {
	static async post(target: RequestTargetOrId, record: any) {
		const body = await record;
		if (!body) return new Response('A JSON body is required', { status: 400 });
		if (body.data) {
			body.data = createBlob(Buffer.from(body.data, body.encoding || 'base64'), {
				type: body.contentType || 'application/octet-stream',
			});
		}
		return super.post(target, body);
	}

	static async get(target: RequestTargetOrId) {
		const record = await super.get(target);
		if (record?.data) {
			return {
				status: 200,
				headers: { 'Content-Type': record.data.type || 'application/octet-stream' },
				body: record.data,
			};
		}
		return record;
	}
}
```

#### Notes

- Always `await` the `record` parameter before accessing its properties; accessing fields on the unresolved promise yields `undefined`.
- `createBlob` accepts a `Buffer` and an options object with a `type` property for the MIME type. Fall back to `application/octet-stream` when no MIME type is provided.
- For schema-level blob field definitions, see [using-blob-datatype.md](using-blob-datatype.md).

## 3. API & Communication

### 3.1 Automatic REST and WebSocket APIs

Instructions for the agent to follow when enabling and using Harper's automatically generated REST and WebSocket APIs for exported tables and resources.

**Instead of:** Hand-written CRUD routes (Express, Fastify, Next.js API routes). Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when adding REST or WebSocket API access to a Harper application's tables or custom resources. Use it whenever you need to configure endpoints, handle HTTP methods, work with conditional requests, or set up real-time WebSocket subscriptions without writing manual route definitions.

#### How It Works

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

#### Examples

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

#### Notes

- The trailing slash is significant: `/Product` addresses the resource itself; `/Product/` addresses its record collection. `POST /Product` (no trailing slash) returns `404`.
- `HEAD` is served exactly as `GET` with the response body omitted. `QUERY` is accepted on the collection path (`QUERY /Product/`) and runs a search taken from the request body rather than the URL.
- A `POST` to an existing primary key fails with `409` — it does not overwrite.
- PATCH merge is **shallow**: a nested object in the body replaces the stored nested object entirely; nested properties not included in the body are dropped.
- A component directory with no `config.yaml` at all inherits a built-in default that enables `rest` and loads `*.graphql` from the component root. As soon as a `config.yaml` exists it is used verbatim — omitting `rest` turns REST off. Always add `rest: true` explicitly when adding a configuration file.
- Leaving `@export` on a schema type while also exporting a same-named subclass produces conflicting endpoints. When a JavaScript subclass should own the URL, omit `@export` from the schema and export the class instead.
- Server-Sent Events subscriptions are served on the same paths, negotiated via `Accept: text/event-stream`. They are not affected by the `webSocket` option.
- See [querying-rest-apis.md](querying-rest-apis.md) for full query syntax on collection endpoints.
- See [real-time-apps.md](real-time-apps.md) for deeper guidance on WebSocket and event-driven patterns.

### 3.2 Querying REST APIs

Instructions for the agent to follow when filtering, sorting, selecting, and paginating Harper REST API collections using URL query parameters.

#### When to Use

Apply this rule when building or modifying GET requests against Harper REST collection endpoints that need attribute filtering, comparison operators, sorting, field selection, or pagination. Use it whenever constructing query strings for Harper tables exposed via `@export` (see [automatic-apis.md](automatic-apis.md)).

#### How It Works

1. **Filter by attribute**: Add query parameters matching attribute names. The queried attribute must be indexed.

   ```
   GET /Product/?category=software
   GET /Product/?category=software&inStock=true
   ```

2. **Apply FIQL comparison operators**: Use FIQL syntax for range and equality comparisons.

   | Operator                                  | Meaning                                 |
   | ----------------------------------------- | --------------------------------------- |
   | `==`                                      | Equal                                   |
   | `=lt=`                                    | Less than                               |
   | `=le=`                                    | Less than or equal                      |
   | `=gt=`                                    | Greater than                            |
   | `=ge=`                                    | Greater than or equal                   |
   | `=ne=`, `!=`                              | Not equal                               |
   | `=between=(low,high)`, `=gele=(low,high)` | At least `low` and at most `high`       |
   | `=gelt=(low,high)`                        | At least `low` and less than `high`     |
   | `=gtle=(low,high)`                        | Greater than `low` and at most `high`   |
   | `=gtlt=(low,high)`                        | Greater than `low` and less than `high` |
   | `=ct=`                                    | Contains (strings)                      |
   | `=sw=`, `==<value>*`                      | Starts with (strings)                   |
   | `=ew=`                                    | Ends with (strings)                     |
   | `=`, `===`                                | Strict equality (no type conversion)    |
   | `!==`                                     | Strict inequality (no type conversion)  |

   ```
   GET /Product/?price=gt=100
   GET /Product/?price=le=20
   GET /Product/?category=software&price=gt=100&price=lt=200
   GET /Product/?price=between=(100,200)
   ```

   For date fields, URL-encode colons as `%3A`:

   ```
   GET /Product/?listDate=gt=2017-03-08T09%3A30%3A00.000Z
   ```

3. **Apply type conversion**: For FIQL comparators, Harper converts values automatically. Use explicit type prefixes when needed.

   | Syntax                                    | Behavior                                    |
   | ----------------------------------------- | ------------------------------------------- |
   | `name==null`                              | Converts to `null`                          |
   | `name==123`                               | Converts to number if attribute is untyped  |
   | `name==true`                              | Converts to boolean if attribute is untyped |
   | `name==number:123`                        | Explicit number conversion                  |
   | `name==boolean:true`                      | Explicit boolean conversion                 |
   | `name==string:some%20text`                | Keep as string with URL decode              |
   | `name==date:2024-01-05T20%3A07%3A27.955Z` | Explicit Date conversion                    |

   If the attribute declares a type in the schema (e.g., `Float`), values are always converted to that type before searching. For strict operators (`=`, `===`, `!==`), no automatic type conversion is applied.

4. **Query for null values**: Use `=null` to match records storing `null`; use `=ne=null` to match records with a present, non-null value. A record that omits the attribute matches neither.

   ```
   GET /Product/?discount=null
   GET /Product/?discount=ne=null
   ```

   Null bound rules for range comparators:
   - A `null` lower bound means no lower bound: `ge=null` and `gt=null` match every non-null value, and `between=(null,10)` returns the same records as `le=10`.
   - A `null` upper bound: `lt=null` and `le=null` match nothing.
   - No range comparator (`lt`, `le`, `gt`, `ge`, `between`, etc.) matches a null or omitted value.

5. **Chain range conditions**: Omit the attribute name on the second condition to apply it to the same attribute. Only `gt`/`ge` combined with `lt`/`le` is supported.

   ```
   GET /Product/?price=gt=100&lt=200
   ```

6. **Combine conditions with OR**: Use `|` instead of `&` for OR logic.

   ```
   GET /Product/?rating=5|featured=true
   ```

7. **Group conditions**: Use parentheses or square brackets to control precedence. Prefer square brackets when constructing queries from user input.

   ```
   GET /Product/?rating=5|(price=gt=100&price=lt=200)
   GET /Product/?rating=5&[tag=fast|tag=scalable|tag=efficient]
   ```

   ```javascript
   let url = `/Product/?rating=5&[${tags.map(encodeURIComponent).join('|')}]`;
   ```

8. **Select fields with `select()`**: Specify which properties to include in the response.

   | Syntax                                 | Returns                                           |
   | -------------------------------------- | ------------------------------------------------- |
   | `?select(property)`                    | Values of a single property directly              |
   | `?select(property1,property2)`         | Objects with only the specified properties        |
   | `?select([property1,property2])`       | Arrays of property values                         |
   | `?select(property1,)`                  | Objects with a single specified property          |
   | `?select(property{subProp1,subProp2})` | Nested objects with specific sub-properties       |
   | `?select(id,products[limit(1)])`       | Parents with a constrained relationship selection |

   ```
   GET /Product/?category=software&select(name)
   GET /Product/?brand.name=Microsoft&select(name,brand{name})
   ```

9. **Paginate with `limit(end)` or `limit(start,end)`**: Return records in a zero-based window from `start` (inclusive) to `end` (exclusive). `limit(end)` starts at zero.

   ```
   GET /Product/?rating=gt=3&inStock=true&select(rating,name)&limit(20)
   GET /Product/?rating=gt=3&limit(10,30)
   ```

10. **Sort with `sort(property)` or `sort(+property,-property,...)`**: Prefix `+` or no prefix = ascending; `-` = descending. Multiple properties break ties in order.

    ```
    GET /Product/?rating=gt=3&sort(+name)
    GET /Product/?sort(+rating,-price)
    ```

11. **Request a total count**: Send a `Prefer` header on `GET` or `HEAD` requests. Counting requires a bounded page (`end - start` no larger than 10,000; window end no larger than 1,000,000).

    | Value             | Meaning                                                                   |
    | ----------------- | ------------------------------------------------------------------------- |
    | `count=exact`     | Exact number of matching records (must be enabled via `exactCount: true`) |
    | `count=estimated` | Fast planner/table estimate; cheap and approximate                        |

    ```
    GET /Product/?category=software&limit(0,25)
    Prefer: count=exact
    ```

    Response headers:

    | Header               | Example           | Description                          |
    | -------------------- | ----------------- | ------------------------------------ |
    | `Content-Range`      | `items 0-24/1234` | 0-based inclusive range out of total |
    | `Range-Unit`         | `items`           | Unit used by `Content-Range`         |
    | `Preference-Applied` | `count=exact`     | Count mode the server applied        |

    Enable exact counts in REST configuration:

    ```yaml
    rest:
      exactCount: true
    ```

12. **Use full-text operators**: For a `FullText` field carrying `@fullText`, use the field name as the query attribute with a full-text comparator. Supported operators: `matches`, `matches_all`, `matches_phrase`, `matches_prefix`, `matches_fuzzy`, `matches_fuzzy_prefix`, plus a `not_` form of each. A negated full-text condition requires a non-negated condition on the same index. Repeat the parameter to provide both conditions.

    Use operators like `=matches=`, `=matches_phrase=`, `=matches_prefix=`, and `=matches_fuzzy=` with the full-text field name. The REST URL syntax searches every source field in the index, so the caller must be allowed to read every source field.

    ```
    GET /Product/?catalogSearch=matches=waterproof%20trail
    GET /Product/?catalogSearch=matches_phrase=trail%20running
    GET /Product/?catalogSearch=matches_prefix=waterproof%20tra&limit(10)
    GET /Product/?catalogSearch=matches=waterproof&catalogSearch=not_matches=leather
    GET /Product/?catalogSearch=matches_prefix=waterproof%20tra&limit(100,110)
    ```

13. **Query across relationships**: Use dot-syntax on indexed, `@relationship`-defined attributes. The queried attribute must be accessible. Selecting a relationship without an outer dot-syntax filter behaves as a LEFT JOIN. An outer filter joined with `&` removes parents without a qualifying related record. An outer relationship filter narrows nested relationship results. A filter inside `select(...,products[...])` only narrows the projected children; it does not remove a parent.

    ```
    GET /Product/?brand.name=Microsoft
    GET /Product/?brand.name=Microsoft&select(name,brand{name})
    ```

14. **Apply conditions one related record must meet**: Use brackets after the relationship name to require a single related record to satisfy all enclosed conditions.

    ```
    GET /Brand/?products[name=Keyboard&price=ge=30]
    ```

15. **Filter and page nested relationships**: Use square brackets inside `select()` to apply conditions, sort, and pagination to each parent's related records.

    ```
    GET /Brand/?select(id,name,products[price=ge=number:30&sort(price)&limit(1)&select(id,name,price)])
    ```

    | Nested option      | Behavior                                               |
    | ------------------ | ------------------------------------------------------ |
    | Conditions         | Qualify children; combine with `&`, `\|`, and groups   |
    | `sort(price)`      | Order eligible children before pagination              |
    | `limit(end)`       | Return at most `end` children per parent               |
    | `limit(start,end)` | Skip `start` children and return at most `end - start` |
    | `select(id,price)` | Project fields from returned children                  |

#### Examples

##### Range filter with type conversion

```
GET /Product/?price=gt=100&price=lt=200
```

##### Null query

```
GET /Product/?discount=null
GET /Product/?discount=ne=null
```

##### Select with sort and limit

```
GET /Product/?rating=gt=3&inStock=true&select(rating,name)&limit(20)
GET /Product/?sort(+rating,-price)
```

##### Paginated request with exact count

```
GET /Product/?category=software&limit(0,25)
Prefer: count=exact
```

```
HTTP/1.1 200 OK
Content-Range: items 0-24/1234
Range-Unit: items
Preference-Applied: count=exact
```

##### Relationship query with nested selection

```
GET /Brand/?products.price=ge=number:30&select(id,name,products[sort(price)&limit(1)&select(id,name,price)])
```

##### OR grouping constructed from JavaScript

```javascript
let url = `/Product/?rating=5&[${tags.map(encodeURIComponent).join('|')}]`;
```

##### Many-to-many relationship query

```
GET /Product/?resellers.name=Cool Shop&select(id,name,resellers{name,id})
```

##### Full-text search

```
GET /Product/?catalogSearch=matches=waterproof%20trail
GET /Product/?catalogSearch=matches_prefix=waterproof%20tra&limit(100,110)
GET /Product/?catalogSearch=matches=waterproof&catalogSearch=not_matches=leather
```

#### Notes

- Only indexed attributes can lead a filter query. Multiple attributes can be combined — only one needs to be indexed for the query to execute.
- For null indexing (`discount=null`), only indexes created in v4.3.0 or later support it. Existing indexes must be rebuilt (removed and re-added).
- Strict operators (`=`, `===`, `!==`) perform no automatic type conversion; the value is decoded as a URL-encoded string.
- `sort(property)` and `sort(+property,-property,...)` applied when a condition cannot use the sort attribute's index causes Harper to collect and sort every matching record in memory before applying `limit()` — a small page does not reduce the work.
- `limit(end)` uses an exclusive end: `limit(20)` returns records 0–19.
- `limit(0)` returns no children without reading them. Invalid nested bounds (negative or fractional values) return HTTP 400.
- The response status for paginated results is always `200`; Harper does not use `206 Partial Content`. `Content-Range` is informational.
- Without `exactCount: true`, a `count=exact` request is served as an estimate (`Preference-Applied: count=estimated`). When the total cannot be produced, it is reported as `.../*` (e.g., `Content-Range: items 0-24/*`). `Preference-Applied` still echoes the requested mode, so an unavailable total (`.../*`) is distinct from a request that asked for no count.
- Full-text queries cannot provide an exact total count; `Prefer: count=exact` returns `Content-Range: items <range>/*` for full-text indexes.
- When CORS is enabled, `Content-Range`, `Range-Unit`, and `Preference-Applied` are added to `Access-Control-Expose-Headers`.
- For JSON-array responses from full-text queries, check for a terminal error object shaped like `{ "error": "ErrorName: message" }` and treat the response as failed. A stream or JSON-parse error is also a failed page, not a record.
- Querying through a relationship requires read permission on the related table and each related attribute named in a condition; without it, Harper returns HTTP 403.
- Nested filters require a table-backed relationship. Filters on plain JSON projections or full-text predicates inside a relationship selection return HTTP 400.
- Access a specific property of a record by appending it with dot syntax: `GET /MyTable/123.propertyName`. This only works for declared properties.
- The suffixes `.json`, `.cbor`, `.msgpack`, and `.csv` are reserved as content-type selectors and take precedence over a property of the same name.

### 3.3 Real-Time Apps with WebSockets and Pub/Sub

Instructions for the agent to follow when building real-time features in Harper using WebSockets and Pub/Sub.

**Instead of:** Socket.io, `ws`, Pusher, Ably, Redis pub/sub, a separate MQTT broker. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when implementing any feature that requires real-time bidirectional communication, live data streaming, or push-based updates in a Harper application. This includes chat, live dashboards, sensor feeds, and any scenario where clients must receive resource changes as they happen.

#### How It Works

1. **Enable WebSocket support**: WebSocket support is enabled automatically when the `rest` plugin is enabled. To explicitly disable it, set the following in your config:

   ```yaml
   rest:
     webSocket: false
   ```

2. **Connect a client to a resource**: A WebSocket connection to a resource URL automatically subscribes to that resource. When the record changes or a message is published to it, the connection receives the update.

   ```javascript
   let ws = new WebSocket('wss://server/my-resource/341');
   ws.onmessage = (event) => {
   	let data = JSON.parse(event.data);
   };
   ```

   `new WebSocket('wss://server/my-resource/341')` accesses the resource defined for `my-resource` with record id `341` and subscribes to it.

3. **Implement a custom `connect()` handler**: Override the `connect(incomingMessages)` method on a resource class to control WebSocket behavior. The method must return an async iterable (or generator) that produces messages to send to the client. See [automatic-apis.md](automatic-apis.md) for more on defining resource classes.

4. **Use the default `connect()` for event-style access**: Call `super.connect()` to get a streaming iterable that provides:
   - A `send(message)` method for pushing outgoing messages
   - A `close` event for cleanup on disconnect

5. **Handle message ordering in distributed environments**: Harper delivers messages to local subscribers immediately without inter-node coordination delay.

   | Message Type                                             | Behavior                                                                |
   | -------------------------------------------------------- | ----------------------------------------------------------------------- |
   | Non-retained (no `retain` flag)                          | Every message delivered in order received; suitable for chat            |
   | Retained (published with `retain`, or PUT/updated in DB) | Only the latest-timestamp message is kept; suitable for sensor readings |

6. **Use MQTT over WebSockets** when needed by setting the sub-protocol header:
   ```
   Sec-WebSocket-Protocol: mqtt
   ```

#### Examples

**Simple echo server** — override `connect(incomingMessages)` to yield each incoming message back to the client:

```javascript
export class Echo extends Resource {
	async *connect(incomingMessages) {
		for await (let message of incomingMessages) {
			yield message; // echo each message back
		}
	}
}
```

**Custom connect with timer and event-style access** — use `super.connect()` to get the outgoing stream, push periodic messages, echo incoming messages, and clean up on disconnect:

```javascript
export class Example extends Resource {
	connect(incomingMessages) {
		let outgoingMessages = super.connect();

		let timer = setInterval(() => {
			outgoingMessages.send({ greeting: 'hi again!' });
		}, 1000);

		incomingMessages.on('data', (message) => {
			outgoingMessages.send(message); // echo incoming messages
		});

		outgoingMessages.on('close', () => {
			clearInterval(timer);
		});

		return outgoingMessages;
	}
}
```

#### Notes

- WebSocket connections target a resource URL path. By default, connecting to a resource subscribes to changes for that resource.
- The `connect(incomingMessages)` method **must** return an async iterable or generator; returning a plain value will not work.
- `super.connect()` returns a streaming iterable with `send(message)` and a `close` event — use this when you need to push messages outside of the incoming message loop.
- For one-way real-time streaming without bidirectional communication, consider Server-Sent Events instead.
- For full pub/sub capabilities, Harper also supports MQTT; set `Sec-WebSocket-Protocol: mqtt` to use MQTT over WebSockets.

### 3.4 Checking Authentication

Instructions for the agent to handle user authentication, sessions, and JWT token issuance in Harper Resources.

**Instead of:** Hand-rolled sessions, `passport`, `jsonwebtoken`, `bcrypt`. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when implementing sign-in/sign-out flows, reading the current authenticated user, issuing or refreshing JWT tokens, or minting scoped tokens from a custom Resource. Use it whenever a Resource must inspect, establish, or delegate authentication state. See [custom-resources.md](custom-resources.md) for the broader Resource authoring context.

#### How It Works

##### Reading the Current User

1. **Use `getCurrentUser()` in instance methods**: Call `getCurrentUser()` on a Resource instance to get the current authenticated user, or `undefined` if no user is authenticated. The returned object exposes `username`, `role`, and `role.permission` flags.

2. **Use `context.user` in static verbs**: Static verbs receive the context as a trailing argument. Read the current authenticated user from `context?.user`:

   ```javascript
   static async get(_target, context) {
     const user = context?.user;
     if (!user) return new Response(null, { status: 401 });
     return { username: user.username, role: user.role };
   }
   ```

3. **Use `getContext()` for dual-path static methods**: `getContext()` is a Resource instance method. For static methods that must work both via HTTP and direct server-side calls, import `getContext()` from the `harper` module. Static verbs receive context as the trailing argument — `(target, context)` for `get`/`delete`, `(target, data, context)` for `put`/`patch`/`post`.

4. **Access HTTP-specific context properties**: When triggered by HTTP, the context is the `Request` object with additional properties. Use these to read request metadata or set response headers:

   | Property          | Description                                                                      |
   | ----------------- | -------------------------------------------------------------------------------- |
   | `url`             | Full local path including query string                                           |
   | `method`          | HTTP method                                                                      |
   | `headers`         | Request headers (`context.headers.get(name)`)                                    |
   | `responseHeaders` | Response headers (`context.responseHeaders.set(name, value)`)                    |
   | `pathname`        | Path without query string                                                        |
   | `host`            | Host from the `Host` header                                                      |
   | `ip`              | Client IP address                                                                |
   | `body`            | Raw Node.js `Readable` stream (if a request body exists)                         |
   | `data`            | Promise resolving to the deserialized request body                               |
   | `lastModified`    | Controls `ETag`/`Last-Modified` response header                                  |
   | `requestContext`  | (Source resources only) Context of the upstream resource making the data request |
   | `transaction`     | Current transaction                                                              |

   When triggered by HTTP, the context also exposes `url`, `method`, `headers`, `responseHeaders`, `pathname`, `host`, `ip`, `body`, `data`, `lastModified`, and `requestContext`.

##### Session-Based Login and Logout

5. **Enable sessions in config**: Set `authentication.enableSessions: true` in `harperdb-config.yaml` before using `context.login` or `context.session`.

6. **Implement sign-in with `context.login`**: Call `context.login(username, password)` in a static `post` verb. It verifies credentials and establishes the session cookie on success:

   ```javascript
   export class SignIn extends Resource {
   	static async post(_target, data, context) {
   		const { username, password } = (await data) ?? {};
   		try {
   			await context.login(username, password);
   		} catch {
   			return new Response('Invalid credentials', { status: 403 });
   		}
   		return new Response('Logged in', { status: 200 });
   	}
   }
   ```

7. **Implement sign-out by clearing the session user**: Use `context.session.update({ user: null })` — `update` is the session's only mutator. Test `context?.session?.user` to detect an established session, because `context.session` is an empty object (not `undefined`) when sessions are enabled and no session cookie is present:

   ```javascript
   export class SignOut extends Resource {
   	static async post(_target, _data, context) {
   		if (!context?.session?.user) return new Response(null, { status: 401 });
   		await context.session.update({ user: null });
   		return new Response('Logged out', { status: 200 });
   	}
   }
   ```

   Cookie-based sessions are intended for browser clients. For non-browser clients, use JWT issuance.

##### JWT Token Issuance

8. **Call `create_authentication_tokens` with credentials**: Send `username` and `password` in the request body. No `Authorization` header is required when credentials are in the body:

   ```json
   {
   	"operation": "create_authentication_tokens",
   	"username": "username",
   	"password": "password"
   }
   ```

   Response:

   ```json
   {
   	"operation_token": "<jwt-operation-token>",
   	"refresh_token": "<jwt-refresh-token>"
   }
   ```

9. **Pass the `operation_token` as a Bearer token** on subsequent requests:

   ```bash
   curl --location --request POST 'http://localhost:9925' \
     --header 'Content-Type: application/json' \
     --header 'Authorization: Bearer <operation_token>' \
     --data-raw '{
         "operation": "search_by_hash",
         "schema": "dev",
         "table": "dog",
         "hash_values": [1],
         "get_attributes": ["*"]
     }'
   ```

10. **Refresh an expired `operation_token`** using `refresh_operation_token`. Pass the `refresh_token` as `Bearer <refresh_token>`:

    ```bash
    curl --location --request POST 'http://localhost:9925' \
      --header 'Content-Type: application/json' \
      --header 'Authorization: Bearer <refresh_token>' \
      --data-raw '{
        "operation": "refresh_operation_token"
      }'
    ```

    Response:

    ```json
    {
    	"operation_token": "<new-jwt-operation-token>"
    }
    ```

    When both tokens have expired, call `create_authentication_tokens` again with username and password.

##### Scoped Tokens (Inline Role)

11. **Mint a scoped token as a `super_user`**: Pass `role` as an inline role-shaped object using the same `permission` structure as `add_role`. The minter must be authenticated as a `super_user`; no `password` may be included in the body. Use `expires_in` to set the token lifetime:

    ```json
    {
    	"operation": "create_authentication_tokens",
    	"username": "reporting-service",
    	"role": {
    		"permission": {
    			"operations": ["read_only"],
    			"dev": {
    				"tables": {
    					"dog": {
    						"read": true,
    						"insert": false,
    						"update": false,
    						"delete": false,
    						"attribute_permissions": []
    					}
    				}
    			}
    		}
    	},
    	"expires_in": "7d"
    }
    ```

    Authenticate the mint request with Basic Authentication or an existing `super_user` `operation_token`:

    ```bash
    curl --location --request POST 'http://localhost:9925' \
      --header 'Content-Type: application/json' \
      --header 'Authorization: Basic <base64 of super_user:password>' \
      --data-raw '{
          "operation": "create_authentication_tokens",
          "username": "reporting-service",
          "role": { "permission": { "operations": ["read_only"] } },
          "expires_in": "7d"
      }'
    ```

    Key constraints:
    - `username` is attribution only and must not name an existing user.
    - No refresh token is issued; no user record is created.
    - Scoped tokens cannot be revoked before expiry — prefer short lifetimes.
    - `super_user` and `cluster_user` are always forced to `false` in the embedded role.
    - In **mixed-version** clusters, only nodes with scoped-token support accept these tokens; older nodes reject them with a 401.

##### Issuing Tokens from a Custom Resource

12. **Use `server.operation()` to mint tokens programmatically**: Import `server` from `harper` and call `server.operation(operation, context, authorize)`. Pass `authorize: true` as the **third argument** when the operation should run as the current authenticated user; omit it or pass `false` when the operation supplies its own credentials:

    ```javascript
    import { Resource, server } from 'harper';

    export class IssueTokens extends Resource {
    	static async get(_target, context) {
    		// Caller is already authenticated — issue tokens for the current authenticated user.
    		const { operation_token, refresh_token } = await server.operation(
    			{ operation: 'create_authentication_tokens' },
    			context,
    			true,
    		);
    		return { operation_token, refresh_token };
    	}

    	static async post(_target, data) {
    		// Caller provides credentials in the body.
    		const { username, password } = await data;
    		if (!username || !password) {
    			return new Response('username and password required', { status: 400 });
    		}
    		const { operation_token, refresh_token } = await server.operation({
    			operation: 'create_authentication_tokens',
    			username,
    			password,
    		});
    		return { operation_token, refresh_token };
    	}
    }

    export class RefreshJWT extends Resource {
    	static async post(_target, data) {
    		const { refresh_token } = await data;
    		if (!refresh_token) {
    			return new Response('refresh_token required', { status: 400 });
    		}
    		const { operation_token } = await server.operation({
    			operation: 'refresh_operation_token',
    			refresh_token,
    		});
    		return { operation_token };
    	}
    }
    ```

##### Token Expiry Configuration

13. **Configure token timeouts** in `harper-config.yaml` under the `authentication` section:

    ```yaml
    authentication:
      operationTokenTimeout: 1d # Default: 1 day
      refreshTokenTimeout: 30d # Default: 30 days
    ```

    Valid duration strings follow the `jsonwebtoken` package format (e.g., `1d`, `12h`, `60m`).

#### Examples

##### Full sign-in/sign-out Resource pair

```javascript
export class SignIn extends Resource {
	static async post(_target, data, context) {
		const { username, password } = (await data) ?? {};
		try {
			await context.login(username, password);
		} catch {
			return new Response('Invalid credentials', { status: 403 });
		}
		return new Response('Logged in', { status: 200 });
	}
}

export class SignOut extends Resource {
	static async post(_target, _data, context) {
		if (!context?.session?.user) return new Response(null, { status: 401 });
		await context.session.update({ user: null });
		return new Response('Logged out', { status: 200 });
	}
}
```

##### Minting tokens via the Operations API

```bash
curl --location --request POST 'http://localhost:9925' \
  --header 'Content-Type: application/json' \
  --data-raw '{
      "operation": "create_authentication_tokens",
      "username": "username",
      "password": "password"
  }'
```

#### Notes

- **JWT is preferred over Basic Auth** for clients that can store tokens, want to avoid sending credentials on every request, or make multiple sequential requests. For simple or **server-to-server** scenarios, use Basic Authentication.
- Always use **HTTPS** in production to protect tokens in transit.
- Treat tokens like passwords. Because scoped tokens cannot be revoked before expiry, set short `expires_in` values in high-security environments and consider lowering `operationTokenTimeout`.
- A caller authenticated by a Bearer validator cannot mint tokens via the passwordless form — it must supply `username` and `password`.
- `enableSessions` is required in `harperdb-config.yaml` for `context.login` and `context.session` to be available.
- The **third argument** (`authorize: true`) to `server.operation()` attributes the operation to — and permission-checks against — the calling user.

## 4. Logic & Extension

### 4.1 Custom Resources

Instructions for the agent to follow when defining custom REST endpoints with JavaScript or TypeScript in Harper.

**Instead of:** Express, Fastify, or Koa route handlers; serverless functions. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when creating custom HTTP endpoints, wrapping external APIs, or registering programmatic routes in a Harper application. Use it any time business logic must live outside a standard table-backed resource, or when the URL path needs dynamic segments or a non-default shape.

#### How It Works

1. **Import `Resource` from `harper`**: Pull in the base class before extending it.

   ```javascript
   import { tables, Resource } from 'harper';
   ```

   CommonJS is also supported:

   ```javascript
   const { tables, Resource } = require('harper');
   ```

2. **Define a class that `extends Resource`**: Declare HTTP handlers as `static` methods matching the HTTP verb (`get`, `put`, `post`, etc.). The `target` parameter carries path parameters and request context; `data` carries the request body.

   ```javascript
   export class CustomEndpoint extends Resource {
   	static get(target) {
   		return {
   			data: doSomething(),
   		};
   	}
   }
   ```

3. **Use `async` handlers to call external services**: Await fetch calls or other async operations inside `static` handler methods.

   ```javascript
   export class MyExternalData extends Resource {
   	static async get(target) {
   		const response = await fetch(`https://api.example.com/${target.id}`);
   		return response.json();
   	}

   	static async put(target, data) {
   		return fetch(`https://api.example.com/${target.id}`, {
   			method: 'PUT',
   			body: JSON.stringify(await data),
   		});
   	}
   }
   ```

4. **Export the class to expose it as an endpoint**: The export form controls the resulting URL. Use one of the following patterns:

   | Export form                                 | URL             | Notes                                                           |
   | ------------------------------------------- | --------------- | --------------------------------------------------------------- |
   | `export class Foo extends Resource {}`      | `/Foo/`         | Class name becomes the path segment. Case-sensitive.            |
   | `export const Bar = { Foo };`               | `/Bar/Foo/`     | Nest under an object to add a path prefix.                      |
   | `export const bar = { 'foo-baz': Foo };`    | `/bar/foo-baz/` | Use object keys for lowercase, hyphens, or non-identifier URLs. |
   | `export { Foo as '/widget/:id' }`           | `/widget/:id`   | Rename the export to set the path directly.                     |
   | `static path = '/widget/:id'` (class field) | `/widget/:id`   | Declare path on the class; overrides the export name.           |
   | `server.resources.set('my-path', Foo);`     | `/my-path/`     | Programmatic registration; useful when the path is dynamic.     |

   URL path matching is case-sensitive — `/Foo/` and `/foo/` are different endpoints.

5. **Declare dynamic path segments with `static path`**: Use `:name` for a single segment and `*name` as a catch-all. Matched values bind onto `target.<name>`.

   ```javascript
   export class Widget extends Resource {
   	// GET /widget/10/action/jump  ->  target.id === '10', target.action === 'jump'
   	static path = '/widget/:id/action/:action';
   	static get(target) {
   		return { id: target.id, action: target.action };
   	}
   }

   export class Files extends Resource {
   	// GET /files/a/b/c.txt  ->  target.rest === 'a/b/c.txt'
   	static path = '/files/*rest';
   	static get(target) {
   		return { path: target.rest };
   	}
   }
   ```

   - A bare `*` (no name) binds under `target.wildcard`.
   - A wildcard must be the final segment of the path.
   - A leading `/` makes the path root-relative (top-level), independent of the file's location.
   - A leading `./` or a bare name resolves relative to the component directory.
   - `static path` takes precedence over the export name.

6. **Register programmatically with `server.resources.set(`** when the path is dynamic or cannot be expressed as a static export:

   ```javascript
   server.resources.set('my-path', Foo);
   ```

7. **Optionally use the resource as a cache source**: Wire an external resource as the source for a local table.

   ```javascript
   tables.MyCache.sourcedFrom(MyExternalData);
   ```

8. **Apply path resolution order**: Exact and static paths always win over parameterized ones. Among parameterized routes, more specific paths win — a literal segment beats a `:param`, which beats a `*` wildcard, compared left to right.

#### Examples

##### Custom endpoint with external API and table cache source

```javascript
import { tables, Resource } from 'harper';

export class MyExternalData extends Resource {
	static async get(target) {
		const response = await fetch(`https://api.example.com/${target.id}`);
		return response.json();
	}

	static async put(target, data) {
		return fetch(`https://api.example.com/${target.id}`, {
			method: 'PUT',
			body: JSON.stringify(await data),
		});
	}
}

// Use as a cache source for a local table
tables.MyCache.sourcedFrom(MyExternalData);
```

##### Path parameters with `static path`

```javascript
import { Resource } from 'harper';

export class Widget extends Resource {
	// GET /widget/10/action/jump  ->  target.id === '10', target.action === 'jump'
	static path = '/widget/:id/action/:action';
	static get(target) {
		return { id: target.id, action: target.action };
	}
}
```

##### Programmatic registration

```javascript
import { Resource } from 'harper';

export class MyEndpoint extends Resource {
	static get(target) {
		return { data: doSomething() };
	}
}

server.resources.set('my-path', MyEndpoint);
```

#### Notes

- Do not create conflicting exports between a schema definition and a JavaScript class that extends the same table-backed resource.
- Parameterized routes appear in the generated OpenAPI document as templated paths (e.g. `/widget/{id}/action/{action}`) and in MCP `resources/templates/list` as `{param}` URI templates.
- When bundling for SSR with a tool like Vite, keep `harper` external so it resolves to the runtime: e.g. `ssr: { external: ['harper'] }` in `vite.config`.
- Link the `harper` package in standalone component directories to ensure typings match the running installation: `npm link harper`. All installed components have `harper` automatically linked.

### 4.2 Extending Tables

Instructions for the agent to follow when adding custom logic to automatically generated table resources in Harper.

**Instead of:** Middleware and controllers wrapped around CRUD routes. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when you need to override or augment the default HTTP handler behavior (GET, POST, PUT, PATCH, DELETE) for a Harper table resource. Use it when a table needs computed properties, input transformation, authorization checks, or custom error responses.

#### How It Works

1. **Define the table schema without `@export`**: In `schema.graphql`, declare the table type but omit the `@export` directive. Leaving `@export` on the schema while also exporting a subclass with the same name produces conflicting endpoints.

   ```graphql
   # Omit the `@export` directive
   type MyTable @table {
   	id: Long @primaryKey
   	# ...
   }
   ```

2. **Extend the generated table class in `resources.js`**: Use `extends tables.<TableName>` to subclass the auto-generated resource. The exported JavaScript class owns the URL instead of the schema type.

   ```javascript
   export class MyTable extends tables.MyTable {
   	static async get(target) {
   		const record = await super.get(target);
   		return { ...record, computedField: 'value' };
   	}

   	static async post(target, data) {
   		return this.create({ ...(await data), status: 'pending' });
   	}
   }
   ```

3. **Call `super` with the correct argument form per operation**: When delegating to the default behavior, match arguments to the operation type:
   - Reads and deletes: `super.get(target)` / `super.delete(target)`
   - Collection create: `super.post(target, record)` — target carries no id
   - Updates: `super.put(target, data)` / `super.patch(target, data)`

4. **Set `statusCode` on thrown errors to control HTTP status**: A plain `.status` property is ignored. Use `.statusCode` on the error object:

   ```javascript
   const error = new Error('Name is required');
   error.statusCode = 400; // use statusCode, NOT status
   throw error;
   ```

   Uncaught errors are caught by the protocol handler and produce error responses for REST.

5. **Configure Harper to load both files**: Ensure your configuration references the schema and resource files:

   ```yaml
   rest: true
   graphqlSchema:
     files: schema.graphql
   jsResource:
     files: resources.js
   ```

#### Examples

Full example extending a table with a computed GET response, a custom POST, and a guarded handler that throws a typed error:

```javascript
export class MyTable extends tables.MyTable {
	static async get(target) {
		// get the record from the database
		const record = await super.get(target);
		// add a computed property before returning
		return { ...record, computedField: 'value' };
	}

	static async post(target, data) {
		// custom action on POST; return the write so the response waits for the commit
		return this.create({ ...(await data), status: 'pending' });
	}

	static async delete(target) {
		if (!authorized) {
			const error = new Error('Forbidden');
			error.statusCode = 403;
			throw error;
		}
		return super.delete(target);
	}
}
```

#### Notes

- Always omit `@export` from the schema type when you export a subclass with the same name in JavaScript. The exported class owns the endpoint registration.
- Call `super.get/post/put/patch/delete` to preserve Harper's default behavior unless you intend to replace it entirely.
- `statusCode` on an error object controls the HTTP response status for REST. A `.status` property is ignored.
- See [`Database / Schema`](/reference/v5/database/schema.md) for full schema API details.

### 4.3 Programmatic Table Requests

Instructions for the agent to follow when interacting with Harper tables programmatically using the `tables` object.

**Instead of:** ORM and query-builder clients (Prisma, Drizzle, Knex). Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when writing server-side Harper code that reads, writes, queries, or transacts against tables defined in `schema.graphql`. Use it whenever you need to call `search(`, `addTo`, `select`, `sort`, `transaction()`, or other Resource API methods directly in JavaScript/TypeScript rather than through REST or GraphQL endpoints.

#### How It Works

1. **Import `tables` from `harper`**: Access each table defined in `schema.graphql` as a property of the `tables` object. The table class implements the Resource API.

   ```javascript
   import { tables, transaction } from 'harper';
   const { Product } = tables;
   // same as: databases.data.Product
   ```

   For standalone components, link the package first:

   ```bash
   npm link harper
   ```

   When bundling for SSR (e.g. Vite), keep `harper` external so it resolves to the runtime:

   ```javascript
   // vite.config
   ssr: {
   	external: ['harper'];
   }
   ```

2. **Define your schema with `@table` and `@indexed`**: Tables must be declared in `schema.graphql`. Mark attributes you intend to sort or filter efficiently with `@indexed`.

   ```graphql
   type Product @table {
   	id: Long @primaryKey
   	name: String
   	price: Float @indexed
   }
   ```

3. **Understand the authorization boundary**: Calls through `tables` and `databases` run in a trusted server-side context and do not automatically apply the target table's role permissions. To enforce authorization, set `checkPermission: true` on the query and pass the authenticated `context` as the second argument to `search()` or `get()`. Harper then authorizes the read using `context.user`, including table, selected-property, and full-text source-field permissions.

4. **Query records with `search(`**: Pass a query object with `conditions`, `sort`, `limit`, `offset`, `select`, and other options. `search(` returns an async iterable. If order doesn't matter, omit `sort` entirely and `search({})` will iterate without an index requirement.

   ```javascript
   const query = {
   	conditions: [{ attribute: 'price', comparator: 'less_than', value: 8.0 }],
   };
   for await (const record of Product.search(query)) {
   	// process record
   }
   ```

5. **Build `conditions`**: Each condition is an object with `attribute`, `value`, and `comparator`. Nest conditions using a `conditions` array with an `operator`.

   | Property                   | Description                                                                                                                                                                                                                                                                                                        |
   | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | `attribute`                | Property name, or array for chained/joined properties (e.g. `['brand', 'name']`)                                                                                                                                                                                                                                   |
   | `value`                    | The value to match                                                                                                                                                                                                                                                                                                 |
   | `comparator`               | `equals` (default), `greater_than`, `greater_than_equal`, `less_than`, `less_than_equal`, `starts_with`, `contains`, `ends_with`, `between`, `not_equal`, or a full-text comparator (`matches`, `matches_all`, `matches_phrase`, `matches_prefix`, `matches_fuzzy`, `matches_fuzzy_prefix`) and their `not_` forms |
   | `conditions`               | Nested conditions array; with `attribute`, conditions on the related table that one related record must meet (no `comparator` or `value`)                                                                                                                                                                          |
   | `operator`                 | `and` (default) or `or` for the nested `conditions`                                                                                                                                                                                                                                                                |
   | `fields`                   | Full-text source fields to search; every name must belong to the selected full-text index                                                                                                                                                                                                                          |
   | `boost`                    | Optional full-text score multiplier (`number`, default `1`)                                                                                                                                                                                                                                                        |
   | `should`                   | Optional nonempty array of additional scoring clauses                                                                                                                                                                                                                                                              |
   | `fuzzyDistance`            | Integer edit distance for a fuzzy condition, including negated forms                                                                                                                                                                                                                                               |
   | `fuzzyTranspositions`      | Boolean controlling whether adjacent transpositions count as one edit on a fuzzy condition                                                                                                                                                                                                                         |
   | `includeHighlights`        | Include configured full-text highlights                                                                                                                                                                                                                                                                            |
   | `maxIndexLagMilliseconds`  | Maximum accepted full-text index lag                                                                                                                                                                                                                                                                               |
   | `waitForIndexMilliseconds` | Time to wait for acceptable full-text coverage                                                                                                                                                                                                                                                                     |

6. **Use `select` to shape results**: Pass an array of property names, nested objects for relationships, or a string for a single property.

   ```javascript
   // Flat select
   Product.search({ select: ['name', 'price'] });

   // Nested relationship select
   Book.get({ id: 42, select: ['id', 'title', { name: 'author', select: ['name'] }] });
   ```

   Special `select` properties:
   - `$id` — returns the primary key regardless of its name
   - `$updatedtime` — returns the last-updated timestamp
   - `$distance` — returns computed vector distance
   - `$score` — returns BM25 relevance score for full-text queries
   - `$highlights` — returns full-text fragments and matching spans

7. **Apply `sort`**: Provide a sort object with `attribute`, optional `descending`, and optional `next` for secondary sort. The sort `attribute` must be `@indexed`, or at least one `conditions` entry must be present.

   ```javascript
   Product.search({
   	conditions: [{ attribute: 'price', comparator: 'greater_than', value: 0 }],
   	sort: { attribute: 'price', descending: true, next: { attribute: 'id' } },
   });
   ```

   If the sort attribute is not `@indexed` and no conditions are provided, Harper throws:

   > `HdbError: <attribute> is not indexed and not combined with any other conditions`

   To iterate a whole table in primary-key order, add an open-ended range condition:

   ```javascript
   Product.search({
   	conditions: [{ attribute: 'id', comparator: 'greater_than', value: '' }],
   	sort: { attribute: 'id' },
   });
   ```

8. **Paginate with `limit` and `offset`**:

   ```javascript
   Product.search({
   	conditions: [{ attribute: 'price', comparator: 'less_than', value: 100 }],
   	limit: 20,
   	offset: 40,
   });
   ```

9. **Debug with `explain` and `enforceExecutionOrder`**:
   - Set `explain: true` to return conditions reordered as Harper will execute them.
   - Set `enforceExecutionOrder: true` to force conditions to execute in the order supplied, disabling Harper's automatic re-ordering optimization.

10. **Mutate records with `addTo`**: Use `addTo` on a mutable Resource instance for CRDT-safe concurrent incrementation across threads and nodes.

    ```javascript
    const product = await Product.update(32);
    product.addTo('quantity', -1); // decrement safely across nodes
    product.save();
    ```

11. **Wrap background work in `transaction()`**: For code running outside a natural request context (timers, background jobs), wrap writes in `transaction()`. Always `await` it and `catch` errors.

    ```javascript
    await transaction(async (txn) => {
    	for (let item of data) {
    		await MyTable.put(item, txn);
    	}
    });
    ```

    The `txn` object exposes:

    | Member                | Description                                            |
    | --------------------- | ------------------------------------------------------ |
    | `commit()`            | Commits the current transaction                        |
    | `abort()`             | Aborts the transaction and resets it                   |
    | `resetReadSnapshot()` | Resets the read snapshot to the latest committed state |
    | `timestamp`           | Timestamp associated with the current transaction      |

    Transactions span a single database. All tables within the same database share a single transactional context, providing atomicity for writes across multiple tables. There is no cross-database atomicity guarantee.

#### Examples

##### Basic CRUD and query

```javascript
import { tables } from 'harper';
const { Product } = tables;

// Create
const created = await Product.create({ name: 'Shirt', price: 9.5 });

// Patch
await Product.patch(created.id, { price: Math.round(created.price * 0.8 * 100) / 100 });

// Get by primary key
const record = await Product.get(created.id);

// Query with conditions
const query = {
	conditions: [{ attribute: 'price', comparator: 'less_than', value: 8.0 }],
};
for await (const record of Product.search(query)) {
	// process record
}
```

##### Nested conditions with `operator`

```javascript
Product.search({
	conditions: [
		{ attribute: 'price', comparator: 'less_than', value: 100 },
		{
			operator: 'or',
			conditions: [
				{ attribute: 'rating', comparator: 'greater_than', value: 4 },
				{ attribute: 'featured', value: true },
			],
		},
	],
});
```

##### Relationship group (one related record must meet all conditions)

```javascript
const brands = [];
for await (const brand of Brand.search({
	conditions: [
		{
			attribute: 'products',
			conditions: [
				{ attribute: 'name', value: 'Keyboard' },
				{ attribute: 'price', comparator: 'greater_than_equal', value: 30 },
			],
		},
	],
	select: ['id', 'name', { name: 'products', select: ['name', 'price'] }],
})) {
	brands.push(brand);
}
```

##### Background job with `transaction()`

```javascript
import { isMainThread } from 'node:worker_threads';
import { tables, transaction } from 'harper';
const { MyTable } = tables;

if (isMainThread) {
	let running = false;
	setInterval(async () => {
		if (running) return; // the previous run has not committed yet
		running = true;
		try {
			let data = await (await fetch('https://example.com/data')).json();
			await transaction(async (txn) => {
				for (let item of data) {
					await MyTable.put(item, txn);
				}
			});
		} catch (error) {
			logger.error('hourly import failed', error);
		} finally {
			running = false;
		}
	}, 3600000); // every hour
}
```

##### SSR with Vite

```typescript
import { tables } from 'harper';

export async function render(url: string): Promise<string> {
	const product = await tables.Product.get(idFromUrl(url));
	return renderToString(/* <App product={product} /> */);
}
```

Set `ssr: { external: ['harper'] }` in `vite.config` to keep `harper` external.

#### Notes

- Calls through `tables` and `databases` run in a trusted server-side context and do not automatically apply the target table's role permissions. To enforce authorization, set `checkPermission: true` on the query and pass the authenticated `context` as the second argument to `search()` or `get()`. Harper then authorizes the read using `context.user`, including table, selected-property, and full-text source-field permissions.
- Scope destructive `update`, `patch`, and `delete` calls with specific `conditions` and validate the affected set before writing. These operations act on live data and are not easily reversible.
- `transaction()` is safe to call defensively: if a transaction is already active on the context, it reuses it and executes the callback immediately.
- Writes across tables in the same database are committed with atomicity; cross-database writes have no atomicity guarantee.
- `addTo` is CRDT-safe for concurrent updates. Multiple `addTo` calls on the same property within one transaction fold into a single operand.
- `resetReadSnapshot()` on the `txn` object refreshes the read view to the latest committed state mid-transaction.
- Use `enforceExecutionOrder: true` only for debugging; it disables Harper's query optimizer.
- Bare `@primaryKey` is treated as not indexed for sort purposes. Sorting by primary key alone with no conditions triggers the `HdbError: <attribute> is not indexed and not combined with any other conditions` error. Add a condition or use `allowFullScan: true`.

### 4.4 TypeScript Type Stripping in Harper

Instructions for the agent to run `.ts` files directly in Harper without a build step using Node.js's built-in type stripping.

**Instead of:** `tsc` or `ts-node` build steps for server code. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when writing Harper resource files in TypeScript. Use it any time you need to reference `.ts` source files from `config.yaml` or import between local TypeScript modules in a Harper project.

#### How It Works

1. **Ensure Node.js version**: Require Node.js 22.6 or later. Type stripping is unavailable on earlier versions.

2. **Point `jsResource` at `.ts` files**: The `jsResource` plugin loads both `.js` and `.ts` files. Set its `files` glob in `config.yaml` to target your `.ts` source files:

   ```yaml
   jsResource:
     files: 'resources/*.ts'
   ```

3. **Use explicit `.ts` extensions in local imports**: Node's loader does not resolve `'./helper'` to `'./helper.ts'`, so always include the full extension:

   ```typescript
   import { helper } from './helper.ts';
   ```

4. **Stay within type-stripping limits**: Only type annotations and declarations are removed. Do not use enums with runtime values, namespaces with runtime semantics, or any other features that require code transformation beyond type stripping.

#### Examples

A complete Harper resource written in TypeScript, using imports from the `harper` package:

```typescript
import { type RequestTargetOrId, Resource, tables } from 'harper';

export class MyResource extends Resource {
	async get(target?: RequestTargetOrId): Promise<{ message: string }> {
		return { message: 'Hello from TS' };
	}
}
```

Paired `config.yaml` entry loading the file via `jsResource`:

```yaml
jsResource:
  files: 'resources/*.ts'
```

#### Notes

- No build step or transpiler is required — Harper runs `.ts` files directly.
- Type imports (e.g., `import { type RequestTargetOrId }`) from the `harper` package work as usual.
- Unsupported TypeScript features include: enums with runtime values, namespaces with runtime semantics, and anything requiring code transformation beyond simple type stripping.

### 4.5 Caching External Data Sources in Harper

Instructions for the agent to implement integrated data caching from external sources using Harper's cache table directives and `sourcedFrom` API.

**Instead of:** Redis or Memcached cache-aside layers. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when an application needs to wrap an external API, microservice, or database with a fast local cache. Use it when you need to define TTL-based cache expiration, connect an upstream data source to a Harper table, or implement on-demand cache invalidation.

#### How It Works

1. **Define a cache table with `expiration`**: Add the `expiration` argument to the `@table` directive in `schema.graphql`. The value is in seconds. When a record becomes stale, the next request fetches a fresh copy from the upstream source.

   ```graphql
   type JokeCache @table(expiration: 60) @export {
   	id: ID @primaryKey
   	setup: String
   	punchline: String
   }
   ```

2. **Implement an upstream source object**: In `resources.js`, create an object with a `get(id)` method that fetches data from the external API.

   ```javascript
   const jokeAPI = {
   	async get(id) {
   		const response = await fetch(`https://official-joke-api.appspot.com/jokes/${id}`);
   		return response.json();
   	},
   };
   ```

3. **Connect the source with `sourcedFrom`**: Call `sourcedFrom` on the table to register the upstream source. Harper will call `jokeAPI.get()` automatically when a record is missing or stale.

   ```javascript
   tables.JokeCache.sourcedFrom(jokeAPI);
   ```

   Harper's request flow after `sourcedFrom` is registered:
   - Request arrives for `/JokeCache/1`.
   - Harper checks if the record exists and is not stale.
   - If fresh, Harper returns it immediately.
   - If missing or stale, Harper calls `jokeAPI.get()`, stores the result in `JokeCache`, and returns it.
   - Multiple simultaneous requests for the same missing or stale record wait on a single upstream call — Harper prevents cache stampedes automatically.

4. **Configure plugins in `config.yaml`**: Enable `graphqlSchema`, `rest`, and `jsResource`.

   ```yaml
   graphqlSchema:
     files: 'schema.graphql'
   rest: true
   jsResource:
     files: 'resources.js'
   ```

5. **Implement on-demand invalidation**: To invalidate a cache entry before its TTL expires, export a class extending the table and call `this.invalidate(target)` in a `post` handler. Remove `@export` from the schema when using this pattern — the exported class provides the endpoint.

   ```javascript
   export class JokeCache extends tables.JokeCache {
   	static async post(target, data) {
   		const body = await data;
   		if (body?.action === 'invalidate') {
   			this.invalidate(target);
   			return { status: 200, data: { message: 'invalidated' } };
   		}
   	}
   }
   ```

   Update the schema to remove `@export`:

   ```graphql
   type JokeCache @table(expiration: 60) {
   	id: ID @primaryKey
   	setup: String
   	punchline: String
   }
   ```

#### Examples

**Complete `resources.js`**:

```javascript
// resources.js

const jokeAPI = {
	async get(id) {
		const response = await fetch(`https://official-joke-api.appspot.com/jokes/${id}`);
		return response.json();
	},
};

tables.JokeCache.sourcedFrom(jokeAPI);

export class JokeCache extends tables.JokeCache {
	static async post(target, data) {
		const body = await data;
		if (body?.action === 'invalidate') {
			this.invalidate(target);
			return { status: 200, data: { message: 'invalidated' } };
		}
	}
}
```

**Complete `schema.graphql`**:

```graphql
type JokeCache @table(expiration: 60) {
	id: ID @primaryKey
	setup: String
	punchline: String
}
```

**Fetch a cached record**:

```javascript
const response = await fetch('http://localhost:9926/JokeCache/1');
console.log(response.status); // 200
const etag = response.headers.get('etag'); // e.g. "abCDefGHij"
const joke = await response.json();
```

**Use ETag for conditional requests** (returns `304 Not Modified` if unchanged):

```javascript
const second = await fetch('http://localhost:9926/JokeCache/1', {
	headers: { 'If-None-Match': etag },
});
console.log(second.status); // 304
```

**Bypass the cache with `Cache-Control: no-cache`**:

```javascript
const response = await fetch('http://localhost:9926/JokeCache/1', {
	headers: { 'Cache-Control': 'no-cache' },
});
```

**Trigger invalidation via POST**:

```javascript
await fetch('http://localhost:9926/JokeCache/1', {
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify({ action: 'invalidate' }),
});
```

#### Notes

- `expiration` is measured in seconds. Harper also supports separate `eviction` and `scanInterval` arguments on `@table` for fine-grained control over physical record removal.
- ETags are automatically computed from a record's last-modified timestamp. Include the double quotes when passing an ETag back in `If-None-Match` — they are part of the value.
- Exporting a class with the same name as a table (e.g., `export class JokeCache extends tables.JokeCache`) registers it as the HTTP endpoint for that table; `@export` in the schema is not required separately.
- For defining custom upstream source behavior beyond a simple `get`, see [custom-resources.md](custom-resources.md).
- For details on how `@table` and `@export` expose REST endpoints automatically, see [automatic-apis.md](automatic-apis.md).

## 5. Infrastructure & Ops

### 5.1 Deploying to Harper Fabric

Instructions for the agent to deploy a Harper application to Harper Fabric using the CLI, verify certification, and roll back using a previous release's `deployment_id`.

**Instead of:** Docker Compose stacks; deploying several services separately. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when deploying a Harper application to a remote Harper Fabric cluster, checking that a rolling deploy was certified on every node, or rolling back to a previous release by activating a stored `deployment_id`. Also apply it when provisioning credentials for private-source deploys.

#### How It Works

1. **Authenticate against the cluster**: Run `harper login` once, pointing at the cluster's Application URL (found on **Config → Overview**). The CLI stores the token and sets the URL as the default target. If the current directory has a `.env` file, and neither that file nor your environment sets `HARPER_CLI_TARGET` or `CLI_TARGET`, login appends `HARPER_CLI_TARGET` to it.

   ```bash
   harper login <Application URL>
   # Provide cluster username and password when prompted
   ```

   For CI/CD pipelines, use workload identity (OIDC) or a refresh token from `harper login --for-ci` instead of a password. See [deploying-from-ci.md](deploying-from-ci.md) for a complete GitHub Actions workflow. For a one-off command, `auth_username=` and `auth_password=` are also available as dedicated parameters (not recommended for production); they take precedence over environment variables and saved login tokens.

2. **Deploy the application**: Run `harper deploy` with the required parameters. A bare `target` host defaults to `https://<host>:9925`. Use `restart=rolling` for a staggered, zero-downtime restart across the cluster. Pass `replicated=false` to deploy to the called node only.

   ```bash
   harper deploy \
     project=<name> \
     package=<package> \
     target=<remote> \
     restart=true \
     replicated=true
   ```

   For a rolling restart:

   ```bash
   harper deploy \
     project=<name> \
     package=<package> \
     target=<remote> \
     restart=rolling \
     replicated=true
   ```

   Key parameters:

   | Parameter             | Description                                                                        |
   | --------------------- | ---------------------------------------------------------------------------------- |
   | `package=<reference>` | npm, GitHub, or tarball reference. Omit to deploy current directory.               |
   | `target=<url>`        | Remote Harper instance URL. Bare host defaults to `https://<host>:9925`.           |
   | `wait=false`          | With `restart=rolling`, exit after the called node takes the release.              |
   | `wait_timeout=<ms>`   | With `restart=rolling`, maximum wait time per node. Default: ten minutes per node. |
   | `json=true`           | Print output as JSON instead of YAML.                                              |

3. **Choose a package source**: The `package` field accepts any valid npm dependency value.

   | Source             | Example                                                                                       |
   | ------------------ | --------------------------------------------------------------------------------------------- |
   | npm package        | `package="@harperdb/status-check"`                                                            |
   | GitHub (public)    | `package="HarperFast/status-check"` or `package="https://github.com/HarperFast/status-check"` |
   | Private repo (SSH) | `package="git+ssh://git@github.com:HarperDB/secret-app.git"`                                  |
   | Tarball            | `package="https://example.com/application.tar.gz"`                                            |

   For git tags, use the `semver` directive: `HarperFast/application-template#semver:v1.0.0`. For an SSH-based private repo, register the key with `add_ssh_key` first.

4. **Provision credentials for private repositories**: Run `harper deploy setup=true` once per component and source. (With `provider=github-actions`, it sets up GitHub Actions OIDC deploys instead.) This requires `super_user` privileges — run it with an administrative credential rather than the CI identity it provisions for.

   ```bash
   harper deploy setup=true
   ```

   The setup flow:
   - Fetches the cluster's public key with `get_secrets_public_key`.
   - Encrypts the token locally into an `enc:v1:` envelope.
   - Stores only the ciphertext with `set_secret` in the component-scoped tier.
   - Grants the component permission to resolve it with `grant_secret`.

   Use a **fine-grained** personal access token scoped to **Contents: Read-only** on the single repository. Avoid broader tokens: the GitHub CLI session token typically carries `read:org`, `gist`, `workflow`, and `repo` scopes across your whole account. The stored token is durable and replayed on every cold deploy and rollback.

5. **Deploy by reference for a reproducible source**: `by_ref=true` sends a pinned git reference instead of uploading the working directory, and the cluster fetches and builds that exact commit. It resolves the repository's `origin` remote and the current commit, then deploys `package=git+https://github.com/<owner>/<repo>.git#<full commit SHA>`.

   ```bash
   harper deploy by_ref=true restart=true replicated=true
   ```

   Deploy a specific tag or commit with `ref`:

   ```bash
   harper deploy ref=v1.2.0 restart=true replicated=true
   harper deploy ref=9f8c2a1 restart=true replicated=true
   ```

   | Parameter          | Description                                                              |
   | ------------------ | ------------------------------------------------------------------------ |
   | `ref=<committish>` | Branch, tag, or commit SHA to deploy. Resolved to SHA. Implies `by_ref`. |

   Tags and branches are resolved to a full commit SHA before the deploy is sent. A `ref` that cannot be resolved stops the deploy — run `git fetch` and retry, or pass a full commit SHA. A full commit SHA is accepted directly with no resolution. Only `refs/tags/*` and `refs/heads/*` are accepted as qualified ref namespaces; a ref like `refs/pull/123/head` is rejected up front.
   - On a GitHub Actions `pull_request` run, `by_ref` deploys the pull request's head commit. If the event payload isn't readable, the deploy stops; pass the commit explicitly:

     ```bash
     harper deploy ref=${{ github.event.pull_request.head.sha }} restart=true replicated=true
     ```

   - For a private repository, pass `credential=true`. Provision the credential first with `harper deploy setup=true`:

     ```bash
     harper deploy by_ref=true credential=true restart=true replicated=true
     ```

6. **Activate a staged build**: Make a staged build live using its `deployment_id`. Pass `restart` here, not on the stage step. Takes no `package`, `payload`, `credentials`, install options, or `urlPath`/`host` — those are rejected rather than ignored, because the staged build already decided them.

   ```json
   {
   	"operation": "deploy_component",
   	"project": "my-app",
   	"deployment_id": "a3f8c2d1-..."
   }
   ```

   - `404` means the id never existed on that node, was pruned, or the release was replaced and not kept. A `409` means the build exists but cannot be activated (e.g., belongs to another component, or files changed after staging).

7. **Stage a build for later activation**: Pass `activate=false` (`activate: false` in the operation) to build and install without making the release live. `activate: false` cannot be combined with `restart`.

   ```json
   {
   	"operation": "deploy_component",
   	"project": "my-app",
   	"package": "npm:@my-org/my-app@1.2.3",
   	"activate": false
   }
   ```

   The response names the artifact waiting to be activated:

   ```json
   {
   	"deployment_id": "a3f8c2d1-...",
   	"message": "Staged: my-app. Deploy it with deploy_component deployment_id=a3f8c2d1-..."
   }
   ```

   The response includes a `deployment_id` naming the staged artifact. Staged builds and replaced releases together count against `deployment.stagingRetention.maxCount` (default `5`). Each kept release is a full installed copy of the component, `node_modules` included. The oldest are removed at the start of that component's next deploy and at startup.
   - `file:` directory sources cannot be staged with `activate=false` and are not kept as rollback targets.

8. **Roll back to a previous release**: When a deploy replaces the live release, Harper keeps the replaced one under its `deployment_id`. Use `list_deployments` to find the id, then activate it with no rebuild or reinstall.

   ```bash
   harper deploy project=<name> deployment_id=<id> restart=true
   ```

   Or via the operations API:

   ```json
   {
   	"operation": "deploy_component",
   	"project": "my-app",
   	"deployment_id": "<id of the deployment you want back>",
   	"restart": true
   }
   ```

9. **Check certification after a rolling deploy**: A deploy with `"restart": "rolling"` certifies the release on each node using a canary worker before rolling it out. The deploy response includes a `certification` field:

   | `certification` | Meaning                                                                                                                                                                         |
   | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `certified`     | Canary loaded the release; rollout proceeded.                                                                                                                                   |
   | `uncertified`   | The rollout went on unchecked: the component ran nothing as it loaded (`loadComponent: dev-only`, an absent `if-installed` component, or safe mode), or no worker was replaced. |
   | `unavailable`   | Deploy restarted unchecked (no worker loads the component, `isolated` setting changed, already live, or `package: file:<dir>` source).                                          |
   | `not-requested` | The deploy did not restart.                                                                                                                                                     |
   - **A rejected release fails the deploy.** If the canary throws while loading the component, exits, or doesn't report within a minute, the deploy fails with `400`. The release it replaced is made live again, and nothing is replicated to other nodes. The error carries `certification` as an object with `status` set to `rejected`, or `status: "interrupted"` for a restart that stopped before the canary decided.
   - **A release with nothing to go back to fails closed.** A rejected first deploy, or one whose previous release was not kept, stays on disk, but no worker on that node loads it, even after Harper restarts. `get_status` reports the component as failed and says why. Deploy a fix, or activate the same `deployment_id` again with `restart` once the cause is fixed.
   - Another deploy or `drop_component` of the component on that node is refused with `409` until the rollout has finished.

10. **Check rolling deploy job status**: A `deploy_component` with `"restart": "rolling"` returns a `restartJobId`. Call `get_job` on the node that received the deploy — `system.hdb_job` is not replicated.

    ```json
    { "operation": "get_job", "id": "<restartJobId>" }
    ```

    `get_job` returns status `COMPLETE`, `IN_PROGRESS`, or `ERROR`. It answers only on the node that ran the job. For a rolling deploy, that is the node that received the deploy. A deploy-only role that polls rolling deploys must list `get_job` in its `operations` allowlist.

11. **Monitor `list_deployments` correctly**: A deploy in progress reads `pending`, or `loading` once its release has started loading. A rolling deploy's record reads `rolling_out` until the job has visited every node; filter `list_deployments` without `status` and check each record's `status` is a finished value (`success`, `failed`, `staged`, or `partial`). `completed_at` alone does not indicate a finished deploy, since a `rolling_out` record already has it.

    ```json
    {
    	"operation": "list_deployments",
    	"project": "my-app",
    	"limit": 20
    }
    ```

    - The `list_deployments` response strips `payload_blob` and replaces it with `payload_blob_present`; use `get_deployment_payload` to retrieve the tarball.

#### Examples

##### Full rolling deploy with certification check

```bash
# Authenticate once
harper login https://my-cluster.harperdbcloud.com

# Deploy with rolling restart
harper deploy \
  project=my-app \
  package="HarperFast/my-app#semver:v1.0.0" \
  restart=rolling \
  replicated=true
```

After the deploy responds, poll the job on the receiving node using the `restartJobId` from the deployment record:

```json
{ "operation": "get_job", "id": "<restartJobId>" }
```

Wait for `COMPLETE`. If the result is `ERROR`, the message lists each node's outcome under `activated`.

##### Stage, inspect, then activate

```json
{
	"operation": "deploy_component",
	"project": "my-app",
	"package": "npm:@my-org/my-app@1.2.3",
	"activate": false
}
```

Response:

```json
{
	"deployment_id": "a3f8c2d1-...",
	"message": "Staged: my-app. Deploy it with deploy_component deployment_id=a3f8c2d1-..."
}
```

Activate in a maintenance window:

```json
{
	"operation": "deploy_component",
	"project": "my-app",
	"deployment_id": "a3f8c2d1-...",
	"restart": true
}
```

##### Roll back to a previous release

```bash
# Find the deployment_id to restore
# { "operation": "list_deployments", "project": "my-app" }

harper deploy project=my-app deployment_id=<id> restart=true
```

##### Deploy by git tag (by reference)

```bash
harper deploy ref=refs/tags/v2.0.0 restart=true replicated=true
```

Tags and branches are resolved to a full commit SHA before the deploy is sent. Commit and push first — the cluster clones from the remote and only sees pushed commits.

#### Notes

- `replicated=false` deploys to the node you called only. On Harper Pro and Fabric, omitting it deploys to every node.
- `restart=rolling` cannot be combined with `activate=false`.
- `deployment.stagingRetention.maxCount` (default `5`) caps how many staged builds and kept replaced releases a component holds together. Builds pruned before activation must be staged again.
- A node that never had a release, or no longer keeps it, answers `404` on activation. `deploy_component` reports that as a failed peer.
- `get_job` answers only on the node that ran the job. For a rolling deploy, that is the node that received the `harper deploy` call.
- `enc:v1:` envelopes produced by `harper deploy setup=true` are stored scoped to the component, never in the global `processEnv` tier. The plaintext never leaves your machine.
- `refs/tags/*` and `refs/heads/*` are the only qualified ref namespaces the cluster accepts. A ref like `refs/pull/123/head` is rejected up front even if your local checkout can resolve it.
- See [creating-a-fabric-account-and-cluster.md](creating-a-fabric-account-and-cluster.md) for setting up the cluster before deploying.
- See [deploying-from-ci.md](deploying-from-ci.md) for deploying from GitHub Actions with no stored credential.

### 5.2 Deploying a Harper Application from GitHub Actions with OIDC

Instructions for the agent to follow when deploying a Harper application from GitHub Actions using OIDC trusted publishing, so no Harper credential is stored in CI.

#### When to Use

Apply this rule when wiring up a GitHub Actions workflow to deploy a Harper application without storing a `HARPER_CLI_REFRESH_TOKEN` or any other durable Harper credential in CI. Use it when setting up a new pipeline, rotating trust policies, or enabling PR previews in a public repository.

#### How It Works

##### 1. One-command setup (branch-triggered deploys)

Run once from the project's checkout, signed in as a `super_user`:

```bash
harper login https://my-cluster.example.com:9925
harper deploy setup=true provider=github-actions project=my-app
```

If your workflow file is not `.github/workflows/deploy.yaml`, pass `workflow=` explicitly — otherwise the policy pins `deploy.yaml` and runs of your workflow can't match it:

```bash
harper deploy setup=true provider=github-actions project=my-app workflow=.github/workflows/deploy.yml
```

The command does the following automatically:

1. Resolves the GitHub repository's numeric id and canonical name from the `origin` remote (or `repo=<owner>/<name>`). Pass `repository_id=<id>` when neither `gh` nor the public API can answer (e.g., a private repo without `gh`).
2. Validates the workflow file: it must be able to run on `main` (or `branch=`), run a job in the `production` environment (or `environment=`), and grant `id-token: write`. A workflow that can never match stops setup before anything is written.
3. Creates a role and a user named `<project>-ci-deploy` with permissions limited to `deploy_component`, `get_deployment`, `get_job`, and `registration_info`, plus the trust policy `github-actions-<project>`.
4. Reads the policy back and compares it claim by claim with what it intended to write.
5. Sets the repository's `HARPER_CLI_TARGET` variable via `gh` if one doesn't already exist.

**Only creates — never updates.** Running setup again leaves the cluster and variable unchanged. A role, user, or policy that already exists but differs stops setup before writing. To replace a policy:

```bash
harper drop_oidc_trust id=github-actions-<project>
# then run setup again
```

To revoke pipeline access:

```bash
harper drop_oidc_trust id=github-actions-<project>
harper alter_user username=<project>-ci-deploy active=false
```

`drop_oidc_trust` stops new runs. `alter_user active=false` also invalidates tokens already issued (which last one hour).

> **Tag-triggered deploys cannot use `setup`.** The policy setup writes pins `workflow_ref` to a branch. A workflow that deploys on tags needs a policy written by hand (see [Manual trust policy](#2-manual-trust-policy-tag-triggered-deploys) below). See also [deploying-to-harper-fabric.md](deploying-to-harper-fabric.md) for cluster-level deployment context.

---

##### 2. Manual trust policy (tag-triggered deploys)

Create a deploy-only role and user. Note that `restart_service` is not needed — Harper starts the rolling restart's job itself. The password is required to create the user but a GitHub Actions pipeline never uses it, so this command discards it:

```bash
harper add_role role=ci_deploy permission='{"operations":["deploy_component","get_job","get_deployment","registration_info"]}'
harper add_user username=ci-deploy role=ci_deploy active=true password="$(openssl rand -base64 32)"
```

Add a trust policy pinning `repository_id`, `workflow_path`, and `environment` (not `workflow_ref`, because the tag is unknown at policy-write time):

```bash
harper add_oidc_trust \
  id=my-app-release \
  issuer=https://token.actions.githubusercontent.com \
  audience=https://my-cluster.example.com:9925/ \
  user=ci-deploy \
  claims='{"repository_id":"67890","workflow_path":"my-org/my-app/.github/workflows/deploy.yml","environment":"production"}'
```

Key claim rules:

| Requirement            | Satisfied by one of                                                      | Left open otherwise                             |
| ---------------------- | ------------------------------------------------------------------------ | ----------------------------------------------- |
| **Pin the repository** | `repository_id`, `repository`                                            | Any repository                                  |
| **Pin the workflow**   | `workflow_ref`, `workflow_path`, `job_workflow_ref`, `job_workflow_path` | Any workflow in that repository                 |
| **Gate the ref**       | `workflow_ref`, `ref`, `environment`                                     | Any branch that can be pushed to the repository |

- **`repository_id`** — immutable; survives renames. Look it up with `gh api repos/my-org/my-app --jq .id`.
- **`workflow_path`** — derived from `workflow_ref` by removing the `@<ref>` suffix; format is `<owner>/<repo>/<path>`.
- **`workflow_ref`** pins workflow and ref together. Use for branch-triggered deploys, e.g. `my-org/my-app/.github/workflows/deploy.yml@refs/heads/main`.
- **`environment`** is the ref gate — without it, anyone who can push a branch can run the pinned workflow on it and mint a token. In the repository's **Settings → Environments → production**, set **Deployment branches and tags** to the `v*` tag pattern.
- `audience` must be the exact target URL with its port and a **trailing slash**.
- `ref_type: tag` is not accepted as a ref gate, `sub` is not accepted as a pin, and `job_workflow_ref` pins the workflow without gating the ref. `pull_request_target` runs are denied unless the policy constrains `event_name` (and in a public repository, GitHub's default policy blocks such runs unless you allow them — see [Allow `pull_request_target`](#5-allow-pull_request_target-in-public-repositories) below).

Store the target as a repository variable (not a secret):

```bash
gh variable set HARPER_CLI_TARGET --repo my-org/my-app --body https://my-cluster.example.com:9925/
```

---

##### 3. How OIDC authentication works in the workflow

A job with `id-token: write` can request a GitHub identity token. The Harper CLI trades it for a one-hour operation token when all four conditions hold:

1. The job declares `permissions: id-token: write`.
2. `HARPER_CLI_TARGET` equals the policy's `audience` (with port and trailing slash).
3. The run matches the policy's claims (repository, workflow, branch/environment).
4. **Nothing else is configured to authenticate.** `auth_username=`/`auth_password=`, credentials in the target URL, `HARPER_CLI_USERNAME`/`HARPER_CLI_PASSWORD`, `HARPER_CLI_REFRESH_TOKEN` or `HARPER_CLI_OPERATION_TOKEN`, and a saved `harper login` all outrank the exchange.

Nothing in the workflow names the policy. Every `harper` command in the job (`harper deploy`, `harper get_job`, etc.) authenticates through it automatically.

The exchange runs only when GitHub sets `ACTIONS_ID_TOKEN_REQUEST_URL` and `ACTIONS_ID_TOKEN_REQUEST_TOKEN`, which it does for a job that declares `permissions: id-token: write`. Without them, the CLI falls through to its other credential sources rather than reporting a failure.

On success the CLI prints to stderr which policy authenticated it and as whom:

```
Requesting a GitHub Actions identity token for https://my-instance.harperdb.io:9925/...
Authenticated as 'ci-deploy' via OIDC trust policy 'my-app-prod'.
```

Diagnose a rejected exchange with `list_oidc_trust` and the instance's `oidc-trust` log — the server deliberately does not report which check failed.

---

##### 4. Inspect and manage trust policies

**List all policies** (including disabled ones) — `super_user` only:

```bash
harper list_oidc_trust
```

Returns `{ "policies": [ ... ] }`. Each entry includes `id`, `issuer`, `audience`, `claims`, `user`, `operations`, `enabled`, `invalid_reason`, `exchangeable`, `updated_by`, and timestamps.

Check `invalid_reason` first when diagnosing a rejected exchange — it is set when the policy is malformed or the user it names was deleted or deactivated. When two exchangeable policies can match the same token but give it a different user or operations, both carry `invalid_reason` naming the rival.

**Drop a policy** — `super_user` only:

```bash
harper drop_oidc_trust id=my-app-prod
```

Fails with `404` if no policy has that `id`. Does not revoke tokens already issued — also run `alter_user` to stop an in-flight token.

---

##### 5. Allow `pull_request_target` in public repositories

From December 2, 2026, GitHub blocks `pull_request_target` by default in public repositories. Harper's preview trust model requires the workflow to run from the copy on the default branch, and its trust policies pin `event_name: pull_request_target`, so switching to `pull_request` is not an option.

**With `harper preview setup`** in a public repository, pass `actions_policy=true` to let setup create the policy automatically. Setup never changes an existing policy; one that blocks the event, or one for the workflow that is turned off, is reported with what to change. Check **Settings → Actions → Policy insights** to see workflow runs that were blocked (or would be blocked while a policy is in `evaluate` mode).

**By hand via `gh` CLI** (repository administrator with `repo` scope):

```bash
gh api --method POST 'repos/my-org/my-app/actions/policies' \
  -H 'X-GitHub-Api-Version: 2026-03-10' \
  --input - <<'EOF'
{
  "name": "Allow Harper previews",
  "enforcement": "active",
  "conditions": {
    "workflow_path": {
      "include": [".github/workflows/preview.yaml"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "restrict_action_events",
      "parameters": {
        "allowed_events": ["pull_request_target"]
      }
    }
  ]
}
EOF
```

**In the repository UI**: **Settings → Actions → Policies** → create a policy with **Enforcement status: Active**, target `.github/workflows/preview.yaml`, enable **Restrict events**, add `pull_request_target` to **Allowed events**.

`restrict_action_events` acts as an allowlist for the targeted workflow only. Add every other event the file runs on. Policies layer across repository, organization, and enterprise levels, so an organization or enterprise policy can still block the event even when a repository policy allows it.

For an organization policy, `POST /orgs/<org>/actions/policies` takes the same `rules` and `workflow_path` plus a repository condition: `repository_name` (for example `{ "include": ["<repo>"], "exclude": [] }`), `repository_id`, or `repository_property`.

---

##### 6. Give Harper a durable credential for a private source

Skip this section if your repository is public or your package is on a public registry.

Harper keeps the credential (encrypted, in the secrets store) with the component's configuration so that later installs — a new node joining the cluster, a reinstall after a restore — can fetch the package again. Use a durable token, not your workflow's ephemeral `GITHUB_TOKEN`.

For a private repository (git-tag deploys), store a fine-grained personal access token with **Contents: read-only** permission. For GitHub Packages, store a durable token with the `read:packages` scope:

```bash
# For a private repository:
harper deploy setup=true provider=github project=my-app

# For GitHub Packages:
harper deploy setup=true provider=npm project=my-app registry=https://npm.pkg.github.com scope=@my-org
```

The name is derived from the component and the host: `deploy.my-app.git.github.com` for the repository, and `deploy.my-app.npm.pkg.github.com` for GitHub Packages. The workflows reference it by that name — the token never appears in your pipeline.

---

#### Examples

##### Path A — deploy a tagged release (`v1.2.3`) from the repository

Push a semver tag (`v1.2.3`), and every node clones and installs that commit. `by_ref=true` deploys `git+https://github.com/<owner>/<repo>.git#<sha>`, where the SHA is the commit the tag points to (`GITHUB_SHA`), and every node clones that exact commit even if the tag is moved later. Pass `ref=<sha>` to deploy a different commit. If this repository needs a build step to be runnable, use Path B instead — don't reach for `install_allow_scripts`.

```yaml
# .github/workflows/deploy.yml
name: Deploy to Harper
on:
  push:
    tags: ['v*']

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    permissions:
      contents: read
      id-token: write
    env:
      HARPER_CLI_TARGET: ${{ vars.HARPER_CLI_TARGET }}
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      - run: npm install --global harper@^5.3
      - name: Deploy the tagged commit
        run: harper deploy project=my-app by_ref=true restart=rolling json=true > deploy.json
      - name: Wait for every node to take the release
        run: |
          # From v5.4.0 a certified rolling deploy waited for every node itself.
          [ "$(jq -r '.rollout.status // empty' deploy.json)" != success ] || exit 0
          JOB_ID=$(jq -r '.restartJobId // empty' deploy.json)
          [ -n "$JOB_ID" ] || { echo "The rolling deploy returned no restartJobId"; exit 1; }
          LAST="could not be read"
          for attempt in $(seq 60); do
            sleep 10
            harper get_job id="$JOB_ID" json=true > job.json || continue
            case $(jq -r '.[0].status // "MISSING"' job.json) in
              COMPLETE) exit 0 ;;
              ERROR) jq -r '.[0].message' job.json; exit 1 ;;
              MISSING) LAST="was not on the node that answered; its outcome is unknown" ;;
              *) LAST="was still running" ;;
            esac
          done
          echo "After 60 polls, job $JOB_ID $LAST"
          exit 1
```

For a private repository, add `credential=true` to the deploy command.

##### Path B: build in CI, publish to GitHub Packages, deploy the artifact

Give `package.json` a scoped name and `"publishConfig": { "registry": "https://npm.pkg.github.com" }`:

```json
{
	"name": "@my-org/my-app",
	"version": "1.2.3",
	"publishConfig": { "registry": "https://npm.pkg.github.com" },
	"files": ["config.yaml", "schema.graphql", "dist/"]
}
```

The deploy installs the version the tag names, and `npm publish` publishes the version in `package.json`, so they must agree: `npm version 1.2.3` sets one and creates the other as `v1.2.3`.

```yaml
# .github/workflows/deploy.yml
name: Build, publish, and deploy to Harper
on:
  push:
    tags: ['v*']

jobs:
  publish:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 26
          registry-url: https://npm.pkg.github.com
          scope: '@my-org'
      - run: npm ci
        env:
          NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - run: npm run build
      - run: npm test
      - name: Publish to GitHub Packages
        run: npm publish
        env:
          NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  deploy:
    needs: publish
    runs-on: ubuntu-latest
    environment: production
    permissions:
      id-token: write
    env:
      HARPER_CLI_TARGET: ${{ vars.HARPER_CLI_TARGET }}
    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      - run: npm install --global harper@^5.3
      - name: Deploy the published version
        run: |
          harper deploy project=my-app package="@my-org/my-app@${GITHUB_REF_NAME#v}" \
            credentials='[{"registry":"https://npm.pkg.github.com","scope":"@my-org","secret":"deploy.my-app.npm.pkg.github.com"}]' \
            restart=rolling json=true > deploy.json
      - name: Wait for every node to take the release
        run: |
          [ "$(jq -r '.rollout.status // empty' deploy.json)" != success ] || exit 0
          JOB_ID=$(jq -r '.restartJobId // empty' deploy.json)
          [ -n "$JOB_ID" ] || { echo "The rolling deploy returned no restartJobId"; exit 1; }
          LAST="could not be read"
          for attempt in $(seq 60); do
            sleep 10
            harper get_job id="$JOB_ID" json=true > job.json || continue
            case $(jq -r '.[0].status // "MISSING"' job.json) in
              COMPLETE) exit 0 ;;
              ERROR) jq -r '.[0].message' job.json; exit 1 ;;
              MISSING) LAST="was not on the node that answered; its outcome is unknown" ;;
              *) LAST="was still running" ;;
            esac
          done
          echo "After 60 polls, job $JOB_ID $LAST"
          exit 1
```

The workflow has two jobs so the job that can request an identity token runs none of your code. `publish` installs, builds, tests, and publishes with `contents: read` and `packages: write` only — it can't request an identity token. `deploy` runs once `publish` has finished (`needs: publish`), holds the `production` environment and `id-token: write`, and installs only the Harper CLI. Only the `deploy` job names the environment, so only its token carries the `environment` claim the policy requires.

##### Organization-wide `pull_request_target` policy

```bash
gh api --method POST 'orgs/my-org/actions/policies' \
  -H 'X-GitHub-Api-Version: 2026-03-10' \
  --input - <<'EOF'
{
  "name": "Allow Harper previews",
  "enforcement": "active",
  "conditions": {
    "repository_name": {
      "include": ["my-app"],
      "exclude": []
    },
    "workflow_path": {
      "include": [".github/workflows/preview.yaml"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "restrict_action_events",
      "parameters": {
        "allowed_events": ["pull_request_target"]
      }
    }
  ]
}
EOF
```

#### Notes

- **`load-balanced` cluster URLs and rolling deploys**: Harper does not replicate jobs, so only the node that received the deploy knows the rolling job. Through a load-balanced URL, at least one `get_job` poll must reach that node. If your load balancer routes polls to a different node than the deploy, use one node's own URL for both the deploy and the wait, and as the trust policy's `audience`.
- **`HARPER_CLI_REFRESH_TOKEN` must be absent.** Any configured credential — including `HARPER_CLI_REFRESH_TOKEN`, `HARPER_CLI_USERNAME`/`HARPER_CLI_PASSWORD`, or a saved `harper login` — outranks the OIDC exchange. Remove stored credentials before enabling OIDC.
- **`.[0].status`** is the path `get_job` returns for a job's status in its JSON array response.
- **`restartJobId`** is the field in `deploy.json` that identifies the rolling restart job to poll.
- **`registration_info`** is required in the deploy role — without it, the cluster logs a refused operation on every run (the deploy still works).
- **`get_deployment`** is required — without it, `harper deploy restart=rolling` fails with `403` when waiting for every node.
- **`deploy_component`** is the core deploy operation; `get_job` is needed for the wait-step polling pattern.
- **`invalid_reason`** on a `list_oidc_trust` entry means the policy cannot authenticate anyone — check it first when diagnosing a rejected exchange.
- **`token.actions.githubusercontent.com`** is the required `issuer` value for all GitHub Actions OIDC policies.
- **`persist-credentials: false`** keeps the job's `GITHUB_TOKEN` out of `.git/config`, where `actions/checkout` otherwise leaves it for every later step. From v6 it saves the token in a file under `$RUNNER_TEMP` rather than in `.git/config`, which `harper deploy` uploads with the checkout, but later steps can still read it.
- **`harper@^5.3`** pins the CLI major version; 5.3 is the first version that authenticates with the identity token.
- **`by_ref=true`** deploys `git+https://github.com/<owner>/<repo>.git#<sha>` using `GITHUB_SHA` — every node clones that exact commit even if the tag moves.
- **`credential=true`** attaches the stored git credential (e.g., `deploy.my-app.git.github.com`) for private repository deploys.
- **`environment: production`** on the job puts the `environment` claim into the identity token — required for the trust policy to match.
- **Deployment branches and tags**: set this to `v*` in **Settings → Environments → production** to restrict which refs can use the environment gate.
- **`add_oidc_trust` replaces a policy with the same id**, so setup checks for conflicts just before writing. A policy with the same id created by another super user in that moment could still be overwritten.
- **`alter_user`** (`alter_user username=<project>-ci-deploy active=false`) stops tokens already issued, not just future exchanges.
- **`drop_oidc_trust`** stops future exchanges but does not revoke tokens already minted — combine with `alter_user` when responding to a suspected compromise.
- **`replicated` isn't needed.** On Harper Fabric and Harper Pro, a deploy goes to every node unless you pass `replicated=false`. Each node fetches and installs the package itself.
- **`restart=rolling`** restarts nodes one at a time. `restart=true` deploys to every node at once; each node replaces its workers a few at a time while the others keep serving.
- **`certification`**: on v5.4.0 and later, `restart=rolling` loads the release in a canary worker on each node before that node serves it, so a release that fails to load is rejected. The `certification` field in the deploy result reflects this; when it is `unavailable`, the canary step is skipped and the wait step polls `restartJobId` as before.
- **`deployment_id`**: `deploy.json` carries a `deployment_id`. **Go back to a previous release** by activating its `deployment_id`, with no rebuild or reinstall: `harper deploy project=my-app deployment_id=<id> restart=rolling`. Use `list_deployments` to see the history of what was deployed and when, and filter by commit with `sha`.

### 5.3 Creating a Harper Fabric Account and Cluster

Follow these steps to set up your Harper Fabric environment for deployment.

#### How It Works

1. **Sign Up/In**: Go to [https://fabric.harper.fast/](https://fabric.harper.fast/) and sign up or sign in.
2. **Create an Organization**: Create an organization (org) to manage your projects.
3. **Create a Cluster**: Create a new cluster. This can be on the free tier, no credit card required.
4. **Set Credentials**: During setup, set the cluster username and password to finish configuring it.
5. **Get Application URL**: Navigate to the **Config** tab and copy the **Application URL**.
6. **Connect the CLI**: Run `harper login` with the Application URL to store a token for the cluster, and set the URL as `HARPER_CLI_TARGET` in your `.env` file. Prefer this to putting the cluster username and password in `.env`, and don't store them in GitHub Actions secrets: to deploy from GitHub Actions, set up OIDC trusted publishing instead (see [deploying-from-ci](deploying-from-ci.md)).
7. **Next Steps**: See the [deploying-to-harper-fabric](deploying-to-harper-fabric.md) rule for detailed instructions on deploying your application successfully.

#### Examples

##### Environment Configuration

```bash
harper login YOUR_CLUSTER_URL
```

```bash
# .env
HARPER_CLI_TARGET='YOUR_CLUSTER_URL'
```

### 5.4 Creating Harper Applications

The fastest way to start a new Harper project is using the `create-harper` CLI tool. This command
initializes a project with a standard folder structure, essential configuration files, and basic
schema definitions.

#### When to Use

Use this command when starting a new Harper application or adding a new Harper microservice to an
existing architecture.

#### Commands

Initialize a project using your preferred package manager:

##### NPM

```bash
npm create harper@latest
```

##### PNPM

```bash
pnpm create harper@latest
```

##### Bun

```bash
bun create harper@latest
```

#### Options

You can specify the project name and template directly:

```bash
npm create harper@latest my-app --template default
```

#### Next Steps

1. **Define Schema**: Modify `schema.graphql` to fit your application's data model.
2. **Start Development**: Run `npm run dev` to start the local Harper instance.
3. **Connect the CLI to your cluster**: Create a cluster (see
   [creating-a-fabric-account-and-cluster](creating-a-fabric-account-and-cluster.md)), run `harper login` with its
   Application URL as a super user, and set that URL as `HARPER_CLI_TARGET` in the project's `.env` file. Don't put a
   cluster username or password in `.env` or in GitHub secrets.
4. **Deploy**: See [Deploying](#deploying).

#### Deploying

Every template except the legacy `early-hints` example ships a GitHub Actions workflow,
`.github/workflows/deploy.yaml`. It tests every pull request and deploys to the cluster when a change merges to `main`.
The deploy job holds no Harper credential: its `harper` commands authenticate with GitHub's OIDC identity token under a
trust policy on the cluster. The Next.js templates' workflow also runs `next build` before it uploads.

1. **Set up CI deploys once**: Push the project to a GitHub repository, then run `npm run deploy:setup-ci` from the
   project, logged in to the cluster as a super user. It runs `harper deploy setup=true provider=github-actions` for the
   project, which creates a deploy-only role and user and a trust policy matched to the workflow, and sets the
   repository's `HARPER_CLI_TARGET` variable when the `gh` CLI is signed in (otherwise it prints the command to run).
   Running it again changes nothing. See [deploying-from-ci](deploying-from-ci.md) for what it checks and how to
   customize it.

   The command needs the Harper 5.4.0 CLI or later (`harper version`); an earlier CLI can't run it. Without 5.4.0, set
   up the same role, user, policy and variable by hand, as a super user. The policy must match the scaffolded workflow:
   its `deploy.yaml` file on `main`, in the `production` environment. The `audience` is the cluster URL with its port
   and a trailing slash, and `HARPER_CLI_TARGET` must be that same string:

   ```bash
   gh api repos/<owner>/<repo> --jq .id   # the repository_id
   harper add_role role=<name>-ci-deploy permission='{"operations":["deploy_component","get_job","registration_info"]}'
   harper add_user username=<name>-ci-deploy role=<name>-ci-deploy active=true password="$(openssl rand -base64 32)"
   harper add_oidc_trust \
     id=github-actions-<name> \
     issuer=https://token.actions.githubusercontent.com \
     audience=https://my-cluster.example.com:9925/ \
     user=<name>-ci-deploy \
     claims='{"repository_id":"<id>","workflow_ref":"<owner>/<repo>/.github/workflows/deploy.yaml@refs/heads/main","environment":"production"}'
   gh variable set HARPER_CLI_TARGET --repo <owner>/<repo> --body https://my-cluster.example.com:9925/
   ```

   If you restrict the `production` environment's deployment branches, allow `main`.

2. **Deploy by merging to `main`**, or by running the workflow from the **Actions** tab. The workflow deploys with
   `restart=rolling` and waits for every node to take the release. The run's summary names the `deployment_id` and its
   `certification`.
3. **Deploy by hand with `npm run deploy`**: It runs `harper deploy project=<name> restart=rolling` from your machine, as
   the user you logged in with.
4. **Go back to an earlier release** by activating its `deployment_id`, with nothing reinstalled:

   ```bash
   harper list_deployments project=<name>
   harper deploy project=<name> deployment_id=<id> restart=rolling
   ```

   See [deploying-to-harper-fabric](deploying-to-harper-fabric.md).

Use your package manager's equivalent of `npm run` (`pnpm run`, `bun run`, `yarn`) if the project uses another one.

Projects created before create-harper 1.13.0 deploy on version tags with a `HARPER_CLI_REFRESH_TOKEN` secret, and
don't have `deploy:setup-ci`. To move one over:

1. Scaffold a new project with the same name and template, and copy its `.github/workflows/deploy.yaml` over the old
   workflow.
2. Set up the cluster for it, with the `project=` value that workflow passes to `harper deploy` as `<name>`: with the
   5.4.0 CLI, `harper deploy setup=true provider=github-actions project=<name>`; with an earlier one, by hand as in
   step 1.
3. Push the new workflow to `main`.
4. Once the workflow's run on `main` has succeeded, wait step included, delete the `HARPER_CLI_REFRESH_TOKEN` secret.
   Deleting it doesn't revoke the token, which stays valid until it expires. To cut it off now, mint a new one for that
   user with `harper login --for-ci`, which invalidates the old one, or deactivate the user with `alter_user` if
   nothing else uses it.

### 5.5 Serving Web Content

Instructions for the agent to follow when serving web content from Harper.

**Instead of:** Nginx, Vercel, or Netlify for the frontend; a separate Vite dev server. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Use this skill when you need to serve a frontend (HTML, CSS, JS, or a React/Vue app) directly from your Harper instance — either plain static files or an integrated Vite app with hot module replacement (HMR) in development and a real production build when deployed.

#### How It Works

There are two building blocks. Harper's built-in `static` plugin **serves** files; the `@harperfast/vite` plugin **builds** (and, for SSR, **renders**) a Vite app. For a Vite app they work **together** — the plugin builds into a directory and `static` serves that same directory.

##### Option A: Static plugin only (simple, pre-built assets)

For a plain static site or already-built assets, use `static` on its own:

```yaml
static:
  files: 'web/*'
```

- Place files in a `web/` folder in the project root; they are served from the root URL (e.g. `http://localhost:9926/index.html`).
- Static files are matched first; if none matches, Harper falls through to your resource and table APIs.

##### Option B: Vite plugin + static plugin (integrated Vite app)

> **Renamed in v1:** the plugin was previously `@harperfast/vite-plugin`. From `1.0.0` on it is **`@harperfast/vite`** (same key and `package`). It now pairs with the `static` plugin instead of building into `web/` itself.

`@harperfast/vite` **builds** your app — in `harper dev` it runs Vite in middleware mode with HMR; in `harper run` it runs `vite build` and rebuilds when watched files change (and renders HTML for SSR). The `static` plugin **serves** the built output. Point both at the same directory (`output`, default `dist`) — that shared directory is the only contract between them.

**SPA `config.yaml`** — list the plugin first so its dev server wins in `harper dev`; `notFound` + `fallthrough: false` makes client-side routing work:

```yaml
'@harperfast/vite':
  package: '@harperfast/vite'
  files: 'src/**/*'
  output: 'dist'

static:
  files: 'dist/**'
  notFound:
    file: 'index.html'
    statusCode: 200
  fallthrough: false
```

**SSR `config.yaml`** — add an `ssr` entry so the plugin renders `index.html`, and set `index: false` on `static` so it serves assets only:

```yaml
'@harperfast/vite':
  package: '@harperfast/vite'
  files: 'src/**/*'
  output: 'dist'
  ssr: 'src/entry-server.tsx'

static:
  files: 'dist/**'
  index: false
```

- Install dependencies: `npm install --save-dev vite @harperfast/vite @vitejs/plugin-react` (swap in your framework's Vite plugin, e.g. `@vitejs/plugin-vue`).
- Then `harper dev .` runs the app with HMR and `harper run .` runs the production build. Vite does _not_ need to be executed separately.

#### Reading Harper Data During SSR

The render entry (`src/entry-server.tsx`) runs **inside Harper**, so it can read straight from the database and render the data into the HTML — no client-side fetch/XHR. `tables` is the same live, process-wide registry available everywhere (see [Programmatic Table Requests](programmatic-table-requests.md)); import it and query a table in an async `render`:

```tsx
import { tables } from 'harper';

export async function render(url: string): Promise<string> {
	const product = await tables.Product.get(idFromUrl(url));
	return renderToString(
		<StrictMode>
			<App product={product} />
		</StrictMode>,
	);
}
```

Keep `harper` external in `vite.config.ts` so this import resolves to Harper's running runtime instead of being bundled. `node_modules/harper` is symlinked to the running install, and symlinked deps aren't reliably auto-externalized for SSR:

```typescript
export default defineConfig({
	ssr: { external: ['harper'] },
	// ...plugins, resolve, build
});
```

To hydrate on the client without re-fetching, embed the rendered data in the HTML (e.g. an inline `<script type="application/json">`) and read it back before hydration — so the page needs no XHR at all.

#### Deploying to Production

Because `@harperfast/vite` builds on the node and `static` serves the output, deploy the component as-is — no manual build-and-move step is needed:

```json
{
	"scripts": {
		"dev": "harper dev .",
		"start": "harper run .",
		"deploy": "harper deploy_component . restart=true replicated=true"
	}
}
```

On deploy the plugin runs `vite build` at startup (and rebuilds when `files` change) while `static` serves the result. If you prefer to build in CI, commit the build output, point `static` at it, and omit `files` so the plugin stays idle while `static` serves the prebuilt assets. Either way, `npm create harper@latest` scaffolds a working setup for you.

### 5.6 Logging in Harper

Instructions for the agent to follow when implementing structured logging in Harper applications, including direct logger usage, tagged loggers, console capture, and status reporting.

**Instead of:** Separate log shippers for app logs (pino or winston transports). Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule whenever writing Harper JavaScript components that need diagnostic output, structured log entries, or operational status reporting. Use it when porting existing code that uses `console.log` to Harper's native logging system, or when adding observability to custom resources, plugins, or scheduled tasks.

#### How It Works

1. **Use the `logger` global directly**: `logger` is available in all JavaScript components without any imports. Call log-level methods directly on it. All methods are always defined on `MainLogger`. Only entries at or above the configured `logging.level` (or `logging.external.level`) are written to `hdb.log`.

   ```javascript
   logger.trace('detailed trace message');
   logger.debug('debug info', { someContext: 'value' });
   logger.info('informational message');
   logger.warn('potential issue');
   logger.error('error occurred', error);
   logger.fatal('fatal error');
   logger.notify('server is ready');
   ```

2. **Create tagged loggers with `withTag(`**: Call `logger.withTag(tag)` once per module or class and reuse the result. This returns a `TaggedLogger` that prefixes every entry with the given tag. Because `TaggedLogger` binds to the configured log level at creation time, methods for disabled levels are `null` — always use optional chaining (`?.`) when calling them.

   ```javascript
   const log = logger.withTag('my-resource');

   log.debug?.('Fetching record', { id });
   log.warn?.('Record not found', { id });
   log.error?.('Failed to update record', err);
   ```

3. **Understand the `MainLogger` interface**: `MainLogger` always has all methods defined and exposes `withTag()` and `status()`.

   ```typescript
   interface MainLogger {
   	trace(...messages: any[]): void;
   	debug(...messages: any[]): void;
   	info(...messages: any[]): void;
   	warn(...messages: any[]): void;
   	error(...messages: any[]): void;
   	fatal(...messages: any[]): void;
   	notify(...messages: any[]): void;
   	withTag(tag: string): TaggedLogger;
   	status(options: StatusOptions): StatusLogger;
   }
   ```

4. **Understand the `TaggedLogger` interface**: Methods may be `null` when their level is below the configured threshold. `TaggedLogger` does not have a `withTag()` method.

   ```typescript
   interface TaggedLogger {
   	trace: ((...messages: any[]) => void) | null;
   	debug: ((...messages: any[]) => void) | null;
   	info: ((...messages: any[]) => void) | null;
   	warn: ((...messages: any[]) => void) | null;
   	error: ((...messages: any[]) => void) | null;
   	fatal: ((...messages: any[]) => void) | null;
   	notify: ((...messages: any[]) => void) | null;
   	status(options: StatusOptions): StatusLogger;
   }
   ```

5. **Report operational status with `status()`**: Use `status()` to record the current state of a component so monitoring can read it via `get_status`. Chain a log method to write the log entry and set the status simultaneously. Report status only when state changes, not on every request.

   ```typescript
   interface StatusOptions {
   	problem?: string; // status key to report a problem on
   	resolves?: string; // status key to set back to healthy
   	expires?: number; // seconds until a `problem` report returns to healthy
   	level?: string; // log level when no log method is chained; default 'error'
   }
   ```

   | Log method chained                         | Status set |
   | ------------------------------------------ | ---------- |
   | `fatal`, `error`                           | `error`    |
   | `warn`, `notify`, `info`, `debug`, `trace` | `warning`  |
   | any method, with `resolves`                | `healthy`  |

   To set a status without writing a log entry, chain nothing:

   ```javascript
   logger.status({ problem: 'orders.backlog', level: 'warn', expires: 60 });
   ```

6. **Name status keys by component**: Start the key with your component's name (e.g., `my-app.queue`). Each dot adds a level to the component tree. The same key name is shared across all components and threads — two components reporting `queue` write the same entry.

7. **Enable console capture when needed**: When `logging.console: true` is set, writes to `process.stdout` and `process.stderr` — including anything written via `console.log`, `console.warn`, `console.error`, etc. — are also written verbatim to the Harper log file. Captured lines do not pass through `logger`'s level filter. Prefer `logger` directly in production code so that level filtering and tagging apply. Console capture is intended for porting existing code and debugging.

8. **Know the log levels**: The default log level is `warn`. Setting a level includes that level and all more-severe levels.

   | Level    | Description                                                          |
   | -------- | -------------------------------------------------------------------- |
   | `trace`  | Highly detailed internal execution tracing.                          |
   | `debug`  | Diagnostic information useful during development.                    |
   | `info`   | General operational events.                                          |
   | `warn`   | Potential issues that don't prevent normal operation.                |
   | `error`  | Errors that affect specific operations.                              |
   | `fatal`  | Critical errors causing process termination.                         |
   | `notify` | Important operational milestones. Always logged regardless of level. |

#### Examples

##### Basic logging in a Resource

```javascript
export class MyResource extends Resource {
	async get(id) {
		logger.debug('Fetching record', { id });
		const record = await super.get(id);
		if (!record) {
			logger.warn('Record not found', { id });
		}
		return record;
	}

	async put(record) {
		logger.info('Updating record', { id: record.id });
		try {
			return await super.put(record);
		} catch (err) {
			logger.error('Failed to update record', err);
			throw err;
		}
	}
}
```

##### Tagged logging with `withTag(`

```javascript
const log = logger.withTag('my-resource');

export class MyResource extends Resource {
	async get(id) {
		log.debug?.('Fetching record', { id });
		const record = await super.get(id);
		if (!record) {
			log.warn?.('Record not found', { id });
		}
		return record;
	}

	async put(record) {
		log.info?.('Updating record', { id: record.id });
		try {
			return await super.put(record);
		} catch (err) {
			log.error?.('Failed to update record', err);
			throw err;
		}
	}
}
```

Tagged entries appear in `hdb.log` with the tag included:

- Log entry format for `logger`: `<timestamp> [<level>] [<thread>/<id>]: <message>`
- Log entry format for `TaggedLogger`: `<timestamp> [<level>] [<tag>]: <message>`

##### Status reporting with `status()`

```javascript
let upstreamFailing = false;

export async function submitOrder(order) {
	try {
		await submitToUpstream(order);
		if (upstreamFailing) {
			upstreamFailing = false;
			logger.status({ resolves: 'orders.upstream' }).info('Upstream accepting orders again');
		}
	} catch (error) {
		logger.warn('Upstream order submission failed', error);
		if (!upstreamFailing) {
			upstreamFailing = true;
			logger.status({ problem: 'orders.upstream' }).error('Upstream rejecting orders');
		}
		throw error;
	}
}
```

#### Notes

- All log output is written to `<ROOTPATH>/log/hdb.log` (default: `~/hdb/log/hdb.log`).
- Each log entry follows the format: `<timestamp> [<thread>/<id>] [<level>] ...[<tags>]: <message>`
- By default, logs are written only to the log file. To also log to `stdout`/`stderr`, set `logging.stdStreams: true`. When enabled, run Harper in the foreground (`harper`, not `harper start`).
- `console.log` output is only forwarded to the log file when `logging.console: true` is set; it is not filtered by log level.
- `StatusLogger` methods are never `null`, even on a `TaggedLogger`. The status is recorded whether or not the log entry is written.
- Under `strictNullChecks`, call `status` as `logger.status!(...)` since the exported TypeScript `Logger` type declares `status` optional.
- Use `expires` for events that recover on their own; use `resolves` for conditions your code can detect ending.
- Never pass tokens, passwords, or record contents to `status()` — anyone who can call `get_status` reads both the message and the error.
- `TaggedLogger` does not have a `withTag()` method; only `MainLogger` does.

### 5.7 Load Environment Variables with loadEnv

Instructions for the agent to follow when loading environment variables from `.env` files into a Harper application using the `loadEnv` plugin.

**Instead of:** `dotenv`. Use this rule rather than adding that service. See `planning-a-harper-application`.

#### When to Use

Apply this rule when a Harper application needs to supply secrets, API endpoints, or other configuration values to component code via `process.env` without hardcoding them. Use this whenever a `.env` file must be loaded at application startup before other components run.

#### How It Works

1. **Declare `loadEnv` first in `config.yaml`**: Place `loadEnv` before all other components so environment variables are available when dependent components start. Harper is single-process, so variables loaded onto `process.env` are shared across all components.

   ```yaml
   # config.yaml — loadEnv must come first
   loadEnv:
     files: '.env'
   ```

2. **Specify files to load**: Set the `files` option to a path, glob pattern, or list of paths. This is the only required option.

3. **Control override behavior**: By default, existing environment variables take precedence over values in `.env` files. Set `override: true` to make loaded values overwrite existing environment variables.

4. **Access values in component code**: After loading, all values from the specified files are available on `process.env` throughout your components.

##### Configuration Options

| Option     | Type                 | Required | Description                                                                            |
| ---------- | -------------------- | -------- | -------------------------------------------------------------------------------------- |
| `files`    | `string \| string[]` | **Yes**  | Path(s) or glob pattern(s) to the env file(s) to load.                                 |
| `override` | `boolean`            | No       | If `true`, loaded values override existing environment variables. Defaults to `false`. |

#### Examples

**Basic single file:**

```yaml
loadEnv:
  files: '.env'
```

**Override existing environment variables:**

```yaml
loadEnv:
  files: '.env'
  override: true
```

**Multiple explicit files** (loaded in order specified):

```yaml
loadEnv:
  files:
    - '.env'
    - '.env.local'
```

**Glob pattern:**

```yaml
loadEnv:
  files: 'env-vars/*'
```

**Full `config.yaml` with dependent components:**

```yaml
# config.yaml — loadEnv must come first
loadEnv:
  files: '.env'

rest: true

myApp:
  files: './src/*.js'
```

#### Notes

- `loadEnv` is built into Harper — do not install it separately. Only declare it in `config.yaml`.
- `loadEnv` supplies **application** environment variables for component code. It does **not** configure Harper itself.
- Harper's own configuration is composed at startup **before** any `loadEnv` runs. Variables such as `HARPER_CONFIG`, `HARPER_SET_CONFIG`, and `HARPER_DEFAULT_CONFIG` delivered through a `.env` file are read too late and are ignored. Set Harper configuration in the configuration file or export variables in the real process/container environment before Harper starts.
- A component's `.env` file can be managed remotely via the Operations API (`get_env_keys`, `set_env_value`, `delete_env_value`). Changes reach running code only after worker threads restart.
- For production credentials, prefer the encrypted secrets store over a committed `.env` file. Individual `.env` values can also be stored encrypted. See [Encrypted Environment Values](encrypted-values.md) and [Secrets](secrets.md).

### 5.8 v5 Upgrade: Breaking Changes and Migration Guide

Instructions for the agent to apply when migrating a Harper application to v5, covering all breaking changes and required code updates.

#### When to Use

Apply this rule when upgrading an existing Harper application from v4 to v5, when encountering runtime errors related to module loading, transactions, record access, or process spawning after a v5 upgrade, or when scaffolding new v5-compatible application code.

#### How It Works

1. **Update the package import**: Replace all imports from `'harperdb'` with `from 'harper'`.

   ```javascript
   import { tables } from 'harper';
   ```

2. **Enable install scripts if needed**: Harper v5 runs `npm install` with `--ignore-scripts` by default. If your application requires install scripts (e.g., to install native binaries), set `allowInstallScripts` in your deployment options.

3. **Update `Table.get` usage**: `Table.get` now returns a plain frozen record object, not a table class instance. The `wasLoadedFromSource()` method no longer exists on the returned record. Use a `RequestTarget` and check `loadedFromSource` on the target instead.

   ```javascript
   // Before (v4):
   const record = await Table.get(id);
   if (record.wasLoadedFromSource()) {
   	// record was loaded from origin (not cache)
   }
   ```

   ```javascript
   // After (v5):
   const target = new RequestTarget();
   target.id = id;
   const record = await Table.get(target);
   if (target.loadedFromSource) {
   	// record was loaded from origin (not cache)
   }
   ```

   The record objects still expose `getUpdatedTime` and `getExpiresAt` methods.

4. **Handle frozen records**: Records returned by `Table.get` are frozen — you cannot mutate them directly. Spread into a new object instead.

   ```javascript
   // Before (v4):
   const record = await Table.get(id);
   record.property = 'changed';
   ```

   ```javascript
   // After (v5):
   let record = await Table.get(id);
   record = { ...record, property: 'changed' };
   ```

5. **Update transaction and context usage**: Harper v5 uses asynchronous context tracking. `Table.get` and other table calls now automatically inherit the current transaction. If your code previously omitted context to bypass a transaction and read the latest data, that workaround no longer works. Explicitly commit the transaction and/or wrap reads in a new transaction using `getContext` and `transaction` from `'harper'`.

   ```javascript
   import { setTimeout as delay } from 'node:timers/promises';
   import { getContext, transaction } from 'harper';

   class MyResource {
   	static async get(target) {
   		await getContext().transaction.commit();
   		while ((await transaction(() => Table.get(target))).status !== 'ready') {
   			await delay(100);
   		}
   		return Table.get(target);
   	}
   }
   ```

6. **Register allowed spawn commands**: Spawning child processes via `node:child_process` is now restricted. Only executables listed in `applications.allowedSpawnCommands` in `harper-config.yaml` may be spawned. Additionally, `spawn`, `execFile`, and `fork` require a `name` property in the `options` argument to prevent process multiplication across threads. `exec` is not usable through the substituted module, and `execSync` always throws.

   ```yaml
   applications:
     allowedSpawnCommands:
       - npm
       - node
   ```

7. **Replace `blob.save()`**: The `blob.save()` method has been removed. Use the `saveBeforeCommit` flag in the options passed to the `Blob` constructor instead.

8. **Configure the module loader**: Harper v5 loads application modules through Node.js's VM module API. The default mode is `vm-current-context`, which shares JavaScript intrinsics (`Object`, `Array`, `Promise`, etc.) with Harper to avoid `instanceof` and identity-check failures across the application/Harper boundary.

   ```yaml
   applications:
     lockdown: seal-after-load
     moduleLoader: vm-current-context # vm-current-context (default) | vm | native | compartment
     dependencyLoader: auto # auto (default) | app | native
     allowedDirectory: app # app (default) | any
   ```

   - Use `vm` only if you need separate per-application intrinsics.
   - Use `native` to restore pre-v5 behavior (standard `import()`), but note that application-specific context (tagged `logger`, per-app `config`) will not be available.
   - Use `dependencyLoader: native` to apply native loading only to npm packages while keeping the VM loader for first-party source files.

9. **Configure `lockdown`**: The default `lockdown: seal-after-load` seals intrinsic prototypes (`Object`, `Array`, `Promise`, `Map`, `Set`, and others) after all components load, blocking prototype pollution. Before v5.4.0 the default was `freeze-after-load`, which froze the intrinsics instead. If a dependency mutates an intrinsic prototype at runtime and throws a `TypeError`, set `lockdown: none` as a temporary workaround.

   ```yaml
   applications:
     lockdown: seal-after-load
   ```

   An in-place upgrade from v4 retains the existing config file, which has no `lockdown` value — Harper will not lock intrinsics until you explicitly add the key.

10. **Check `allowedDirectory` in production**: In production, `allowedDirectory: app` is the default, restricting module loading to the application's own directory tree. If your application loads modules from outside its directory, set `allowedDirectory: any`. This restriction does not apply in dev mode.

11. **Update response objects**: If a REST method returns an object with a `headers` property, Harper v5 will use it as the response headers. Ensure any object with a `headers` property returned from a REST method is intentional.

12. **Use `getContext` instead of passing context explicitly**: Context no longer needs to be threaded through every call. Access it via `getContext` exported from `'harper'`. Prefer `static` methods on Resources/Tables for endpoints and access request information from the `target` argument or via `getContext`.

#### Examples

##### Full `harper-config.yaml` module loading block

```yaml
applications:
  lockdown: seal-after-load
  moduleLoader: vm-current-context
  dependencyLoader: auto
  allowedDirectory: app
  allowedSpawnCommands:
    - npm
    - node
```

##### Disabling the VM loader entirely

```yaml
applications:
  moduleLoader: native
```

##### Checking `loadedFromSource` and using `getContext`

```javascript
import { getContext, transaction } from 'harper';

const target = new RequestTarget();
target.id = id;
const record = await Table.get(target);
if (target.loadedFromSource) {
	// record was loaded from origin (not cache)
}
```

##### Spreading a frozen record

```javascript
let record = await Table.get(id);
record = { ...record, property: 'changed' };
```

#### Notes

- The `logger` exported from `'harper'` is tagged with the application name when using the VM module loader. It is not available with `moduleLoader: native`.
- `instanceof` checks for values crossing the application/Harper boundary will fail when using `moduleLoader: vm` (separate intrinsics). Use `moduleLoader: vm-current-context` (the default) to avoid this.
- `import()` behavior depends on the selected `moduleLoader`. With `native`, it behaves as standard Node.js `import()` with no application context.
- The `exec` function from `node:child_process` is not usable through the substituted module in v5; `execSync` always throws.
- Record objects returned by `Table.get` expose `getUpdatedTime` and `getExpiresAt` even though they are frozen plain objects.

### 5.9 Delegating to the Built-in Agent

Harper 5.2+ ships with a **built-in agent** that runs _inside_ the server, on the main thread
adjacent to the operations API. Because it runs in-process, it can do things a remote client
cannot: call the operations API as RBAC-filtered tools, read and write component files under the
instance's components root, attach the V8 inspector to worker threads to debug and profile them,
schedule follow-up work, and consult the Harper best-practices skill. You send it a natural-language
task; it runs a tool-using loop under a super_user identity and reports back.

#### When to Use

Delegate to the built-in agent when the work is best done **on the instance itself** rather than
from your local client:

- Operating on a deployed instance in place — inspect the schema, build or adjust a component,
  restart, run an operation.
- Debugging or profiling a running instance — attach to a worker thread, capture a CPU profile,
  set a logpoint.
- Handing off a larger, multi-step task to an agent that already has the instance's tools,
  filesystem, and credentials in context.

Do the work in your own client instead when it's purely local (editing source before deploy) or
when you don't want a server-side agent making changes.

**Prerequisites:** the target instance must have the agent enabled (an `agent:` config block with
`enabled: true`) and a configured generative model backend. All agent operations require
**super_user**.

#### How It Works

The lifecycle assumes you have already deployed to and authenticated with the target instance (see
[deploying-to-harper-fabric.md](deploying-to-harper-fabric.md) — `harper login` stores a token so
you don't repeat credentials). Delegation reuses that same target and credentials.

There are two equivalent ways to drive the agent.

##### Option A — the `harper agent` CLI (simplest)

A thin client over the agent operations API that reuses your stored `harper login` credentials, so
no connector setup is needed:

```bash
# One-shot: send a task, print the reply, exit
harper agent "Describe the schema, then add a price index to the Product table."

# Interactive session (REPL)
harper agent

# Against a specific remote instead of the logged-in default
harper agent --target <Application URL> "List the databases and tables."
```

The CLI polls the run to completion and renders the transcript (tool calls, results, and the
agent's reply). When a run needs approval for a destructive action, it prompts you inline.

##### Option B — the agent operations API (programmatic)

Call the operations API directly (HTTP POST to the ops endpoint, super_user auth). This is the path
to use from scripts and services.

1. **Start a task** with `agent_prompt`. Returns a `session_id` and a `status`.

   ```bash
   curl -s -u <user>:<pass> <ops-endpoint> \
     -H 'Content-Type: application/json' \
     -d '{"operation":"agent_prompt","message":"Build a Customer table (id, email, name) exported over REST."}'
   ```

2. **Poll for progress** with `get_agent_session`, passing the `session_id`. The returned session
   carries the `status`, the `messages` transcript, and any `pendingApprovals`.

   ```bash
   curl -s -u <user>:<pass> <ops-endpoint> \
     -H 'Content-Type: application/json' \
     -d '{"operation":"get_agent_session","session_id":"<id>"}'
   ```

   Poll until `status` leaves `running` — terminal states are `completed`, `aborted`, and `error`;
   `awaiting_approval` means it is paused for an approval decision (see step 3).

3. **Approve or deny a paused action.** When the agent enabled configuration has `autoApprove:false`,
   a destructive tool call pauses the run with a `pendingApprovals[]` entry. Resolve it with
   `approve_agent_action`, then poll again — approval executes the saved call, denial hands the
   rejection back to the agent so it can adjust.

   ```bash
   curl -s -u <user>:<pass> <ops-endpoint> \
     -H 'Content-Type: application/json' \
     -d '{"operation":"approve_agent_action","session_id":"<id>","approval_id":"<approval-id>","approved":true}'
   ```

4. **Continue the conversation** by passing the same `session_id` back into `agent_prompt` with a
   new `message`. Omit `session_id` to start a fresh session.

Supporting operations: `list_agent_sessions` (recent sessions), `cancel_agent_run` (terminate a
running or paused session), and `set_agent_config` (adjust `autoApprove`, `allowDestructive`,
`model`, and related settings on a running instance).

#### Examples

**Delegate a build to a deployed Fabric instance and wait for the result:**

```bash
harper login <Application URL>
harper agent --target <Application URL> \
  "Create a Product table (id, name, price) exported over REST, then confirm the endpoint responds."
```

**Programmatic start-and-poll loop:**

```bash
SID=$(curl -s -u <user>:<pass> <ops-endpoint> -H 'Content-Type: application/json' \
  -d '{"operation":"agent_prompt","message":"Add a vector index to the Document.embedding field."}' \
  | jq -r .session_id)

while [ "$(curl -s -u <user>:<pass> <ops-endpoint> -H 'Content-Type: application/json' \
  -d "{\"operation\":\"get_agent_session\",\"session_id\":\"$SID\"}" | jq -r .status)" = "running" ]; do
  sleep 3
done
```

#### Notes

- **All agent operations require super_user.** Authenticate with `harper login`, which stores a
  short-lived JWT (operation token) plus a refresh token rather than your password — prefer that
  over passing credentials inline, and never embed a raw password in scripts or client config.
- **Approvals are your safety gate.** With `autoApprove:false`, the agent pauses before destructive
  tools (writing files, deploying, restarting) so an operator decides. Set `autoApprove:true` only
  when you want unattended runs.
- **Sessions are single-active.** A session that is `running` or `awaiting_approval` rejects a new
  `agent_prompt`; resolve the approval or cancel the run first.
- **MCP alternative.** For MCP-native clients, an instance with MCP enabled exposes the agent as
  curated MCP tools (`agent_prompt`, `get_agent_session`, `list_agent_sessions`) at the ops API's
  `/mcp` endpoint — the same delegation loop over the MCP transport instead of raw operations.

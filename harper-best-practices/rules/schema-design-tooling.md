---
name: schema-design-tooling
description: >-
  Best practices for Harper schema design, including core directives and GraphQL
  tooling configuration.
metadata:
  mode: generate
  sources:
    - reference/v5/database/schema.md#Overview
    - reference/v5/database/schema.md#Type Directives
    - reference/v5/database/schema.md#Field Directives
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: 09689d6d93d709d0
---

# Schema Design and GraphQL Tooling

Instructions for the agent to follow when designing Harper database schemas using GraphQL type definitions, core directives, and tooling configuration.

## When to Use

Apply this rule when creating or modifying Harper schema files, configuring the `graphqlSchema` plugin in `config.yaml`, or deciding which directives to apply to tables and fields. Use it whenever you need to define tables, primary keys, indexes, or export endpoints.

## How It Works

1. **Create a schema file** using standard GraphQL type definitions with Harper-specific directives. Name it (e.g., `schema.graphql`) and place it in your component directory.

   ```graphql
   type Dog @table {
   	id: Long @primaryKey
   	name: String
   	breed: String
   	age: Int
   }
   ```

2. **Register the schema** in the component's `config.yaml` using the `graphqlSchema` plugin:

   ```yaml
   graphqlSchema:
     files: 'schema.graphql'
   ```

3. **Mark every table type with `@table`**. This tells Harper to create the table on deployment. The type name becomes the table name by default.

   ```graphql
   type MyTable @table {
   	id: Long @primaryKey
   }
   ```

   Use `@table` arguments to override defaults:

   | Argument                 | Type      | Default                       | Description                                                                    |
   | ------------------------ | --------- | ----------------------------- | ------------------------------------------------------------------------------ |
   | `table`                  | `String`  | type name                     | Override the table name                                                        |
   | `database`               | `String`  | `"data"`                      | Database to place the table in                                                 |
   | `expiration`             | `Int`     | —                             | Seconds until a record goes stale                                              |
   | `eviction`               | `Int`     | `0`                           | Additional seconds after `expiration` before physical removal                  |
   | `scanInterval`           | `Int`     | `(expiration + eviction) / 4` | Seconds between eviction scans                                                 |
   | `replicate`              | `Boolean` | `true`                        | Enable replication                                                             |
   | `replicaExpiration`      | `Float`   | `3600`                        | Seconds to keep a local residency replica                                      |
   | `replicaRefreshFraction` | `Float`   | `0.5`                         | Fraction of `replicaExpiration` after which a read renews the replica lifetime |
   | `audit`                  | `Boolean` | `logging.auditLog`            | Enable the table's transaction log                                             |
   | `cacheControl`           | `String`  | —                             | `Cache-Control` header for anonymous GET/HEAD 200/304 responses                |
   | `randomAccessFields`     | `Boolean` | `storage.randomAccessFields`  | Pin this table's record encoding                                               |

4. **Designate a primary key with `@primaryKey`** on exactly one field per table. Primary keys must be unique; duplicate inserts are rejected. If no primary key is provided on insert, Harper auto-generates one:
   - `String` or `ID` → UUID string
   - `Int`, `Long`, or `Any` → auto-incrementing integer

   ```graphql
   type Product @table {
   	id: Long @primaryKey
   	name: String
   }
   ```

   Use `Long` or `Any` for auto-generated numeric keys; `Int` is 32-bit and may be insufficient for large tables.

5. **Add `@indexed` to fields that need fast querying**. Required for filtering by an attribute in REST queries, SQL, or NoSQL operations. If the field value is an array, each element is individually indexed.

   ```graphql
   type Product @table {
   	id: Long @primaryKey
   	category: String @indexed
   	price: Float @indexed
   }
   ```

   - Null values are indexed by default for `@indexed` fields, enabling queries like `GET /Product/?category=null`. This matches records that store `null`, not records that omit the attribute.

6. **Expose the table via REST and other interfaces with `@export`**. The optional `name` parameter sets the URL path segment; without it, the type name is used. Also enable REST in `config.yaml` (`rest: true`) or rely on Harper's built-in default for unconfigured component directories.

   ```graphql
   type MyTable @table @export(name: "my-table") {
   	id: Long @primaryKey
   }
   ```

   `@export` is a routing directive, not access control. Omitting it returns 404 to callers but does not protect the data — the table remains accessible through the Operations API and SQL.

7. **Apply additional type directives** as needed:
   - `@sealed` — Prevents records from including properties beyond those declared in the schema.
   - `@hidden` — Suppresses the type from MCP tool descriptors and the OpenAPI document. Does not restrict data access.

8. **Apply additional field directives** as needed:
   - `@createdTime` — Assigns a Unix epoch millisecond timestamp on record creation.
   - `@updatedTime` — Assigns a Unix epoch millisecond timestamp on each update.
   - `@expiresAt` — Marks a field as the record's absolute expiration time (Unix epoch milliseconds). Overrides the table-level `expiration` default per record.
   - `@hidden` (field) — Suppresses the field from generated specs and MCP tool schemas. Does not restrict data access; use `attribute_permissions` on roles for field-level access control.

9. **Use `@embed`** to automatically compute an embedding vector for an attribute whenever the source field is written (requires `source` and `model` arguments; field type must be `[Float]`):

   ```graphql
   type Document @table {
   	id: Long @primaryKey
   	text: String
   	embedding: [Float] @embed(source: "text", model: "default")
   }
   ```

   The attribute is automatically indexed with an HNSW vector index and is immediately searchable by similarity.

## Examples

**Minimal two-table schema with indexing:**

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

**Exported table with cache control:**

```graphql
type Product @table(cacheControl: "public, max-age=60") @export {
	id: Long @primaryKey
	name: String
	price: Float
}
```

**Caching table with expiration, eviction, and scan tuning:**

```graphql
# Expire after 5 minutes, evict after 1 hour, scan every 10 minutes
type WeatherCache @table(expiration: 300, eviction: 3300, scanInterval: 600) {
	id: ID @primaryKey
	temperature: Float
}
```

**Session table with per-record expiration:**

```graphql
type Session @table {
	id: ID @primaryKey
	token: String
	expiresAt: Long @expiresAt
}
```

**Sealed, multi-database, replicated table with timestamps:**

```graphql
type Order @table(database: "commerce", replicate: true) @sealed {
	id: Long @primaryKey
	userId: String @indexed
	createdAt: Long @createdTime
	updatedAt: Long @updatedTime
}
```

**Random-access encoded table:**

```graphql
type Reading @table(randomAccessFields: true) {
	id: ID @primaryKey
	sensorId: String @indexed
	celsius: Float
	recordedAt: Int
}
```

**`config.yaml` registering the schema:**

```yaml
graphqlSchema:
  files: 'schema.graphql'
```

## Notes

- Both plugins and applications can specify schemas via `graphqlSchema`.
- Use unique `database` names in plugins and applications to avoid table naming collisions — all tables default to the `"data"` database.
- Schemas are flexible by default: records may include properties beyond those declared. Use `@sealed` to prevent this.
- `@hidden` (type or field) is a metadata-visibility directive only. Use role `attribute_permissions` whitelists to restrict actual data access.
- `@export` requires REST to be enabled for the application (`rest: true` in `config.yaml` or Harper's built-in default for unconfigured component directories).
- Disabling replication on a table (`replicate: false`) and re-enabling it later will not catch up on writes made while replication was disabled.
- `expiration` and `eviction` are saved with the table. Omitting an argument from `@table` clears the previously saved value; setting it to `0` also clears it. Records already written keep the expiry they were given.
- `cacheControl` emits the header only on anonymous (unauthenticated) GET/HEAD 200/304 responses. Authenticated responses always receive `Cache-Control: private, no-cache`.
- A full-record `put` that omits an `@expiresAt` field clears it; a `patch` of other fields preserves it.

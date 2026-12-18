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
  sourceCommit: 6d39ced0b7471cd489df23f0a76a67e16d9d6579
  inputHash: 98b93f69626d20a6
---

# Schema Design and GraphQL Tooling

Instructions for the agent to follow when designing Harper database schemas using GraphQL type definitions, core directives, and tooling configuration.

## When to Use

Apply this rule when creating or modifying Harper schema files (`.graphql`), configuring schema loading in `config.yaml`, or adding directives to table types and fields. Use it any time a task involves defining tables, indexes, primary keys, exports, or field-level behaviors.

## How It Works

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

## Examples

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

## Notes

- Schemas are flexible by default — records may include additional properties beyond those declared. Use `@sealed` to prevent this.
- All tables default to the `"data"` database. When designing plugins or applications, use unique `database` names in `@table` to avoid table naming collisions.
- Disabling replication on a table (`replicate: false`) and re-enabling it later will not catch up on writes made while replication was disabled.
- `@export` is a routing directive, not an access-control mechanism. Use role-level grants and `attribute_permissions` to restrict data access.
- `@hidden` (on both types and fields) is a metadata-visibility directive only. It does not restrict data access through REST, MQTT, SQL, or the Operations API.
- `expiration` and `eviction` are saved with the table. Omitting an argument from `@table` clears the previously saved value; setting it to `0` also clears it. Records already written keep the expiry they were given.
- A full-record `put` that omits an `@expiresAt` field clears it; a `patch` of other fields preserves it.
- `scanInterval` uses fixed clock-aligned times based on the server's local timezone — eviction timing is not affected by server startup time.
- `cacheControl` emits the header only on anonymous (unauthenticated) GET/HEAD 200/304 responses. Authenticated responses always receive `Cache-Control: private, no-cache`.

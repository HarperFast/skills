---
name: programmatic-table-requests
description: How to interact with Harper tables programmatically using the `tables` object.
metadata:
  mode: generate
  sources:
    - reference/v5/database/api.md#`tables`
    - reference/v5/resources/resource-api.md#Query Object
    - 'reference/v5/database/api.md#`transaction(context?, callback)`'
    - >-
      reference/v5/resources/resource-api.md#`update(target: RequestTarget | Id,
      updates?: object): Promise<Resource>`
    - >-
      reference/v5/resources/resource-api.md#`addTo(property: string, value:
      number | bigint)`
    - reference/v5/components/javascript-environment.md#Module Formats
  sourceCommit: cddf258150e04a5a0f4cfc96b6ab6cf6897448f0
  inputHash: d2951bf477b7c87a
---

# Programmatic Table Requests

Instructions for the agent to follow when interacting with Harper tables programmatically using the `tables` object.

**Instead of:** ORM and query-builder clients (Prisma, Drizzle, Knex). Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when writing server-side Harper code that reads, writes, queries, or transacts against tables defined in `schema.graphql`. Use it whenever you need to call `search(`, `addTo`, `select`, `sort`, `transaction()`, or other Resource API methods directly in JavaScript/TypeScript rather than through REST or GraphQL endpoints.

## How It Works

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

## Examples

### Basic CRUD and query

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

### Nested conditions with `operator`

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

### Relationship group (one related record must meet all conditions)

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

### Background job with `transaction()`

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

### SSR with Vite

```typescript
import { tables } from 'harper';

export async function render(url: string): Promise<string> {
	const product = await tables.Product.get(idFromUrl(url));
	return renderToString(/* <App product={product} /> */);
}
```

Set `ssr: { external: ['harper'] }` in `vite.config` to keep `harper` external.

## Notes

- Calls through `tables` and `databases` run in a trusted server-side context and do not automatically apply the target table's role permissions. To enforce authorization, set `checkPermission: true` on the query and pass the authenticated `context` as the second argument to `search()` or `get()`. Harper then authorizes the read using `context.user`, including table, selected-property, and full-text source-field permissions.
- Scope destructive `update`, `patch`, and `delete` calls with specific `conditions` and validate the affected set before writing. These operations act on live data and are not easily reversible.
- `transaction()` is safe to call defensively: if a transaction is already active on the context, it reuses it and executes the callback immediately.
- Writes across tables in the same database are committed with atomicity; cross-database writes have no atomicity guarantee.
- `addTo` is CRDT-safe for concurrent updates. Multiple `addTo` calls on the same property within one transaction fold into a single operand.
- `resetReadSnapshot()` on the `txn` object refreshes the read view to the latest committed state mid-transaction.
- Use `enforceExecutionOrder: true` only for debugging; it disables Harper's query optimizer.
- Bare `@primaryKey` is treated as not indexed for sort purposes. Sorting by primary key alone with no conditions triggers the `HdbError: <attribute> is not indexed and not combined with any other conditions` error. Add a condition or use `allowFullScan: true`.

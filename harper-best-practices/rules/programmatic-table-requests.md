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
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: 3c144ab260dbedc4
---

# Programmatic Table Requests

Instructions for the agent to follow when interacting with Harper tables programmatically using the `tables` object.

**Instead of:** ORM and query-builder clients (Prisma, Drizzle, Knex). Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when writing server-side Harper code that reads, writes, queries, or transacts against tables directly — for example, in resource handlers, background jobs, timers, or SSR entry points. Use it whenever you need to construct a query with `conditions`, `sort`, `select`, `limit`, or `offset`, or when you need explicit transaction control via `transaction()`.

## How It Works

1. **Import `tables` from `harper`**: Access tables defined in `schema.graphql` as properties of the `tables` object. Each property is the table class implementing the Resource API.

   ```javascript
   import { tables, transaction } from 'harper';
   const { Product } = tables;
   // same as: databases.data.Product
   ```

   For standalone components, link the package first:

   ```bash
   npm link harper
   ```

2. **Define your schema with `@table`**: Every type you want to access via `tables` must be declared with `@table` in `schema.graphql`. Mark attributes you intend to sort or filter on efficiently with `@indexed`.

   ```graphql
   type Product @table {
   	id: Long @primaryKey
   	name: String
   	price: Float
   }
   ```

3. **Use CRUD methods on the table class**: Call `create`, `patch`, `get`, `put`, and `update` directly on the table class.

   ```javascript
   const created = await Product.create({ name: 'Shirt', price: 9.5 });
   await Product.patch(created.id, { price: Math.round(created.price * 0.8 * 100) / 100 });
   const record = await Product.get(created.id);
   ```

4. **Query with `search(`**: Pass a Query object to `Product.search(query)`. The method returns an async iterable. If order doesn't matter, omit `sort` entirely and `search({})` will iterate without an index requirement.

   ```javascript
   const query = {
   	conditions: [{ attribute: 'price', comparator: 'less_than', value: 8.0 }],
   };
   for await (const record of Product.search(query)) {
   	// process record
   }
   ```

5. **Build `conditions`**: Each entry in the `conditions` array is a condition object. Compose nested and top-level conditions using the properties below.

   | Property                   | Description                                                                                                                                                                                                                                                                                                         |
   | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `attribute`                | Property name, or array for chained/joined properties (e.g. `['brand', 'name']`)                                                                                                                                                                                                                                    |
   | `value`                    | The value to match                                                                                                                                                                                                                                                                                                  |
   | `comparator`               | `equals` (default), `greater_than`, `greater_than_equal`, `less_than`, `less_than_equal`, `starts_with`, `contains`, `ends_with`, `between`, `not_equal`, or a full-text comparator (`matches`, `matches_all`, `matches_phrase`, `matches_prefix`, `matches_fuzzy`, `matches_fuzzy_prefix`, and their `not_` forms) |
   | `conditions`               | Nested conditions array; with `attribute`, conditions on the related table one related record must meet                                                                                                                                                                                                             |
   | `operator`                 | `and` (default) or `or` for the nested `conditions`                                                                                                                                                                                                                                                                 |
   | `fields`                   | Full-text source fields to search                                                                                                                                                                                                                                                                                   |
   | `boost`                    | Optional full-text score multiplier (`number`, default `1`)                                                                                                                                                                                                                                                         |
   | `should`                   | Optional nonempty array of additional scoring clauses                                                                                                                                                                                                                                                               |
   | `fuzzyDistance`            | Integer edit distance for a fuzzy condition                                                                                                                                                                                                                                                                         |
   | `fuzzyTranspositions`      | Boolean controlling whether adjacent transpositions count as one edit                                                                                                                                                                                                                                               |
   | `includeHighlights`        | Include configured full-text highlights                                                                                                                                                                                                                                                                             |
   | `maxIndexLagMilliseconds`  | Maximum accepted full-text index lag                                                                                                                                                                                                                                                                                |
   | `waitForIndexMilliseconds` | Time to wait for acceptable full-text coverage                                                                                                                                                                                                                                                                      |

   Nested conditions example:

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

   Chained attribute reference (relationship traversal):

   ```javascript
   Product.search({ conditions: [{ attribute: ['brand', 'name'], value: 'Harper' }] });
   ```

6. **Apply `select`**: Specify which properties to return. Use an array of names, a nested object for related records, or a string for a single property.

   ```javascript
   // Partial related record
   const book = await Book.get({
   	id: 42,
   	select: ['id', 'title', { name: 'author', select: ['name'] }],
   });

   // Nested relationships
   select: [
   	'id',
   	'name',
   	{ name: 'segments', select: ['id', 'name', { name: 'client', select: ['id', 'name'] }] },
   ];
   ```

   Special `select` properties: `$id`, `$updatedtime`, `$distance`, `$score`, `$highlights`.

7. **Apply `sort`**: Provide a sort object with `attribute`, optional `descending`, and optional `next` for tie-breaking. The sort `attribute` must be `@indexed`, or at least one `conditions` entry must be present — otherwise Harper throws:

   > `HdbError: <attribute> is not indexed and not combined with any other conditions`

   To iterate a whole table in primary-key order, add an open-ended condition:

   ```javascript
   Product.search({
   	conditions: [{ attribute: 'id', comparator: 'greater_than', value: '' }],
   	sort: { attribute: 'id' },
   });
   ```

   | Property     | Description                                              |
   | ------------ | -------------------------------------------------------- |
   | `attribute`  | Property name or array for chained relationship property |
   | `descending` | Sort descending if `true` (default: `false`)             |
   | `next`       | Secondary sort to resolve ties (same structure)          |

8. **Paginate with `limit` and `offset`**: Set `limit` to cap the number of returned records and `offset` to skip records for pagination.

   ```javascript
   Product.search({
   	conditions: [{ attribute: 'price', comparator: 'less_than', value: 100 }],
   	limit: 20,
   	offset: 40,
   });
   ```

9. **Debug with `explain`**: Set `explain: true` on the query to return conditions reordered as Harper will execute them.

   ```javascript
   Product.search({ conditions: [...], explain: true });
   ```

10. **Control execution order with `enforceExecutionOrder`**: Set `enforceExecutionOrder: true` to force conditions to execute in the order supplied, disabling Harper's automatic re-ordering optimization.

    ```javascript
    Product.search({ conditions: [...], enforceExecutionOrder: true });
    ```

11. **Use `addTo` for concurrent-safe numeric updates**: Call `addTo` on a mutable Resource instance to increment or decrement a property using CRDT incrementation — safe across threads and nodes.

    ```javascript
    const record = await Product.update(32);
    record.addTo('quantity', -1); // decrement safely across nodes
    ```

12. **Wrap background work in `transaction()`**: Use `transaction()` explicitly when code runs outside a natural transaction context (timers, background jobs). Always `await` the call and `catch` errors. Guard against overlapping runs.

    ```javascript
    import { isMainThread } from 'node:worker_threads';
    import { tables, transaction } from 'harper';
    const { MyTable } = tables;

    if (isMainThread) {
    	let running = false;
    	setInterval(async () => {
    		if (running) return;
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
    	}, 3600000);
    }
    ```

    The `txn` object exposes:

    | Member                | Type            | Description                                            |
    | --------------------- | --------------- | ------------------------------------------------------ |
    | `commit()`            | `() => Promise` | Commits the current transaction                        |
    | `abort()`             | `() => void`    | Aborts the transaction and resets it                   |
    | `resetReadSnapshot()` | `() => void`    | Resets the read snapshot to the latest committed state |
    | `timestamp`           | `number`        | Timestamp associated with the current transaction      |

13. **Understand atomicity boundaries**: Transactions span a single database. All tables within the same database share one transactional context — reads return a consistent snapshot and writes are committed atomically. Tables in different databases each get their own transaction with no cross-database atomicity guarantee.

14. **Keep `harper` external when bundling for SSR**: In `vite.config`, mark `harper` as external so it resolves to the runtime rather than being bundled.

    ```javascript
    // vite.config
    ssr: {
    	external: ['harper'];
    }
    ```

## Examples

### Relationship group — one related record must meet all conditions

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

### Nested select with constraints (sort, limit, offset on related records)

```javascript
const brand = await Brand.get({
	id: 42,
	select: [
		'id',
		{
			name: 'products',
			conditions: [{ attribute: 'price', comparator: 'greater_than_equal', value: 30 }],
			sort: { attribute: 'price' },
			offset: 0,
			limit: 1,
			select: ['id', 'price'],
		},
	],
});
```

### CRDT increment with `addTo`

```javascript
static async post(target, data) {
  const record = await this.update(target.id);
  record.addTo('quantity', -1); // decrement safely across nodes
}
```

### SSR entry point reading from `tables`

```typescript
import { tables } from 'harper';

export async function render(url: string): Promise<string> {
	const product = await tables.Product.get(idFromUrl(url));
	return renderToString(/* <App product={product} /> */);
}
```

## Notes

- Calls through `tables` and `databases` run in a trusted server-side context and do not automatically apply the target table's role permissions. To enforce authorization, set `checkPermission: true` on the query and pass the authenticated `context` as the second argument to `search()` or `get()`. Harper then authorizes the read using `context.user`, including table, selected-property, and full-text source-field permissions.
- Programmatic `update`, `patch`, and `delete` operate on live data. Scope destructive operations with specific `conditions`, validate the affected set before writing, and gate them behind authorization controls.
- Sorting by bare `@primaryKey` alone (no conditions) triggers `HdbError: <attribute> is not indexed and not combined with any other conditions` because the primary key uses its own primary store rather than a secondary index. Add an open-ended range condition or pass `allowFullScan: true`.
- If `transaction()` is called with a context that already has an active transaction, it reuses that transaction and executes the callback immediately — making it safe to call defensively.
- Use `npm link harper` for components in their own directory to ensure typings match the running installation. All installed components have `harper` automatically linked.
- In `vite.config`, set `ssr: { external: ['harper'] }` to prevent bundling the `harper` package and ensure it resolves to the live runtime.

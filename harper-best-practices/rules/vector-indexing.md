---
name: vector-indexing
description: How to enable and query vector indexes for similarity search in Harper.
metadata:
  mode: generate
  sources:
    - reference/v5/database/schema.md#Vector Indexing
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: d680d21e7f581ce5
---

# Vector Indexing with HNSW

Instructions for the agent to enable HNSW vector indexes on table attributes and query them for similarity search in Harper.

**Instead of:** Pinecone, Weaviate, pgvector. Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when adding a vector similarity search capability to a Harper table — for example, storing text embeddings and querying for nearest neighbors, filtering by distance threshold, or combining vector search with record-level access control. See [adding-tables-with-schemas.md](adding-tables-with-schemas.md) for how to define the table schema before adding a vector index.

## How It Works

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

## Examples

### Full schema with custom HNSW parameters

```graphql
type Document @table {
	id: Long @primaryKey
	textEmbeddings: [Float]
		@indexed(type: "HNSW", distance: "euclidean", optimizeRouting: 0, efConstructionSearch: 100)
}
```

### Nearest-neighbor search with distance output

```javascript
let results = Document.search({
	select: ['name', '$distance'],
	sort: { attribute: 'textEmbeddings', target: searchVector },
	limit: 5,
});
```

### Filtered vector search with function predicate and tuned traversal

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

### Row-level access control with `rowFilter` and `eventFilter` on subscriptions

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

## Notes

### HNSW Parameters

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

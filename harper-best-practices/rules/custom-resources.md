---
name: custom-resources
description: How to define custom REST endpoints with JavaScript or TypeScript in Harper.
metadata:
  mode: generate
  sources:
    - reference/v5/resources/overview.md#Custom External Data Source
    - reference/v5/resources/overview.md#Exporting Resources as Endpoints
    - reference/v5/components/javascript-environment.md#Module Formats
  sourceCommit: cddf258150e04a5a0f4cfc96b6ab6cf6897448f0
  inputHash: 9c3fb78517da357c
---

# Custom Resources

Instructions for the agent to follow when defining custom REST endpoints with JavaScript or TypeScript in Harper.

**Instead of:** Express, Fastify, or Koa route handlers; serverless functions. Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when creating custom HTTP endpoints, wrapping external APIs, or registering programmatic routes in a Harper application. Use it any time business logic must live outside a standard table-backed resource, or when the URL path needs dynamic segments or a non-default shape.

## How It Works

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

## Examples

### Custom endpoint with external API and table cache source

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

### Path parameters with `static path`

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

### Programmatic registration

```javascript
import { Resource } from 'harper';

export class MyEndpoint extends Resource {
	static get(target) {
		return { data: doSomething() };
	}
}

server.resources.set('my-path', MyEndpoint);
```

## Notes

- Do not create conflicting exports between a schema definition and a JavaScript class that extends the same table-backed resource.
- Parameterized routes appear in the generated OpenAPI document as templated paths (e.g. `/widget/{id}/action/{action}`) and in MCP `resources/templates/list` as `{param}` URI templates.
- When bundling for SSR with a tool like Vite, keep `harper` external so it resolves to the runtime: e.g. `ssr: { external: ['harper'] }` in `vite.config`.
- Link the `harper` package in standalone component directories to ensure typings match the running installation: `npm link harper`. All installed components have `harper` automatically linked.

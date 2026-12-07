---
name: custom-resources
description: How to define custom REST endpoints with JavaScript or TypeScript in Harper.
metadata:
  mode: generate
  sources:
    - reference/v5/resources/overview.md#Custom External Data Source
    - reference/v5/resources/overview.md#Exporting Resources as Endpoints
    - reference/v5/components/javascript-environment.md#Module Formats
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: bddc6269ae447489
---

# Custom Resources

Instructions for the agent to follow when defining custom REST endpoints with JavaScript or TypeScript in Harper.

**Instead of:** Express, Fastify, or Koa route handlers; serverless functions. Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when creating custom HTTP endpoints in a Harper application, wrapping external APIs as resources, or registering endpoints programmatically. Use it whenever the built-in table endpoints are insufficient and business logic must live in a dedicated `Resource` class.

## How It Works

1. **Import `Resource` from `harper`**: Always import from the `harper` package rather than relying on globals.

   ```javascript
   import { tables, Resource } from 'harper';
   ```

   CommonJS alternative:

   ```javascript
   const { tables, Resource } = require('harper');
   ```

2. **Define a class that `extends Resource`**: Use `export class` so Harper exposes it as an endpoint. Implement HTTP methods as `static` methods on the class.

   ```javascript
   export class CustomEndpoint extends Resource {
   	static get(target) {
   		return {
   			data: doSomething(),
   		};
   	}
   }
   ```

3. **Implement async methods for external APIs**: Use `static async` methods to fetch or write to external services.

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

   // Use as a cache source for a local table
   tables.MyCache.sourcedFrom(MyExternalData);
   ```

4. **Control the URL by choosing an export form**: The shape of the export determines the resulting URL path.

   | Export form                                 | URL             | Notes                                                           |
   | ------------------------------------------- | --------------- | --------------------------------------------------------------- |
   | `export class Foo extends Resource {}`      | `/Foo/`         | Class name becomes the path segment. Case-sensitive.            |
   | `export const Bar = { Foo };`               | `/Bar/Foo/`     | Nest under an object to add a path prefix.                      |
   | `export const bar = { 'foo-baz': Foo };`    | `/bar/foo-baz/` | Use object keys for lowercase, hyphens, or non-identifier URLs. |
   | `export { Foo as '/widget/:id' }`           | `/widget/:id`   | Rename the export to set the path directly.                     |
   | `static path = '/widget/:id'` (class field) | `/widget/:id`   | Declare path on the class; overrides the export name.           |
   | `server.resources.set('my-path', Foo);`     | `/my-path/`     | Programmatic registration for dynamic paths.                    |

   URL path matching is case-sensitive — `/Foo/` and `/foo/` are different endpoints.

5. **Register programmatically when the path is dynamic**: Use `server.resources.set(` to register a resource without a static export.

   ```javascript
   server.resources.set('my-path', Foo);
   ```

6. **Declare path parameters using `static path`**: Use `:name` for a single segment and `*name` as a catch-all. Matched values are bound onto `target.<name>`.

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

   - A leading `/` in `static path` makes the path root-relative (top-level), independent of the file's location.
   - A leading `./` or bare name resolves relative to the component directory.
   - A bare `*` (no name) binds under `target.wildcard`. A wildcard must be the final segment.
   - `static path` takes precedence over the export name.
   - Exact and static paths always win over parameterized ones. Among parameterized routes, more specific paths win: a literal segment beats `:param`, which beats `*`, compared left to right.

## Examples

**Custom endpoint with external API wrapping and cache sourcing:**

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

**Path parameters with `static path`:**

```javascript
import { Resource } from 'harper';

export class Widget extends Resource {
	static path = '/widget/:id/action/:action';
	static get(target) {
		return { id: target.id, action: target.action };
	}
}
```

**Programmatic registration:**

```javascript
import { Resource } from 'harper';
import { server } from 'harper';

class Foo extends Resource {
	static get(target) {
		return { ok: true };
	}
}

server.resources.set('my-path', Foo);
```

## Notes

- Do not create conflicting exports between a schema definition and a JavaScript `Resource` implementation for the same table.
- Parameterized routes appear in the generated OpenAPI document as templated paths (e.g. `/widget/{id}/action/{action}`) and in MCP `resources/templates/list` as `{param}` URI templates.
- When bundling for SSR with a tool like Vite, keep `harper` external so it resolves to the runtime: e.g. `ssr: { external: ['harper'] }` in `vite.config`.
- For components in their own directory, run `npm link harper` to ensure typings match the running installation. All installed components have `harper` automatically linked.

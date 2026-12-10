---
name: logging
description: >-
  Best practices for logging in Harper, including console capture, the granular
  logger interface, and programmatic log retrieval.
metadata:
  mode: generate
  sources:
    - reference/v5/logging/overview.md
    - reference/v5/logging/api.md
  sourceCommit: cddf258150e04a5a0f4cfc96b6ab6cf6897448f0
  inputHash: 532e85d5b90a805b
---

# Logging in Harper

Instructions for the agent to follow when implementing structured logging in Harper applications, including direct logger usage, tagged loggers, console capture, and status reporting.

**Instead of:** Separate log shippers for app logs (pino or winston transports). Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule whenever writing Harper application or plugin code that needs to emit log entries, tag log output by component, capture existing `console.log` calls, or report component health status. Use it when configuring or extending observability in any JavaScript component running inside Harper.

## How It Works

1. **Use the `logger` global directly** — `logger` is available in all JavaScript components without any imports. Call the method matching the desired severity level:

   ```javascript
   logger.trace('detailed trace message');
   logger.debug('debug info', { someContext: 'value' });
   logger.info('informational message');
   logger.warn('potential issue');
   logger.error('error occurred', error);
   logger.fatal('fatal error');
   logger.notify('server is ready');
   ```

   Only entries at or above the configured `logging.level` (or `logging.external.level`) are written to `hdb.log`.

2. **Create a tagged logger with `withTag(`** — Call `logger.withTag(tag)` once per module or class and reuse the returned `TaggedLogger`. Because `TaggedLogger` methods for disabled levels are `null`, always use optional chaining (`?.`) when calling them:

   ```javascript
   const log = logger.withTag('my-resource');

   log.debug?.('Fetching record', { id });
   log.warn?.('Record not found', { id });
   log.error?.('Failed to update record', err);
   ```

   Tagged entries appear in `hdb.log` with the tag in the header:

   ```
   2023-03-09T14:25:05.269Z [info] [my-resource]: Updating record
   ```

3. **Understand the `MainLogger` vs `TaggedLogger` interfaces** — `logger` is a `MainLogger` with all methods always defined and a `withTag()` method. `TaggedLogger` has the same log-level methods but they may be `null`, and it does **not** have a `withTag()` method:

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

4. **Enable console capture when porting existing code** — When `logging.console: true` is set, writes via `console.log`, `console.warn`, `console.error`, etc. are appended verbatim to `hdb.log`. Captured lines bypass `logger`'s level filter. Prefer `logger` directly in production code so that level filtering and tagging apply; console capture is intended for porting existing code and debugging.

5. **Report component status with `status()`** — Call `logger.status(options)` or `taggedLogger.status(options)` and chain a log method to write a log entry and set a status in one call. Report status only when state changes, not on every request:

   ```javascript
   logger.status({ resolves: 'orders.upstream' }).info('Upstream accepting orders again');
   logger.status({ problem: 'orders.upstream' }).error('Upstream rejecting orders');
   ```

   To set a status without writing a log entry, chain nothing:

   ```javascript
   logger.status({ problem: 'orders.backlog', level: 'warn', expires: 60 });
   ```

   `StatusLogger` methods are never `null`, even on a `TaggedLogger`. The status is recorded whether or not the log entry is written.

   | Log method chained                         | Status set |
   | ------------------------------------------ | ---------- |
   | `fatal`, `error`                           | `error`    |
   | `warn`, `notify`, `info`, `debug`, `trace` | `warning`  |
   | any method, with `resolves`                | `healthy`  |

6. **Name status keys by component** — Use dot-separated keys starting with your component name (e.g., `my-app.queue`) so the component tree shows them under your component. Each dot adds a level to the tree. A `problem` key stays until a `resolves` call replaces it, or use `expires` (seconds) for conditions that recover on their own.

7. **Know the log levels** — From most verbose to least:

   | Level    | Description                                                          |
   | -------- | -------------------------------------------------------------------- |
   | `trace`  | Highly detailed internal execution tracing.                          |
   | `debug`  | Diagnostic information useful during development.                    |
   | `info`   | General operational events.                                          |
   | `warn`   | Potential issues that don't prevent normal operation.                |
   | `error`  | Errors that affect specific operations.                              |
   | `fatal`  | Critical errors causing process termination.                         |
   | `notify` | Important operational milestones. Always logged regardless of level. |

   The default log level is `warn`. Setting a level includes that level and all more-severe levels.

## Examples

### Basic logging with `logger`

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

### Tagged logging with `withTag(`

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

### Status reporting with state tracking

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

## Notes

- All log output is written to `<ROOTPATH>/log/hdb.log` (default: `~/hdb/log/hdb.log`).
- Each log entry follows the format: `<timestamp> [<thread>/<id>] [<level>] ...[<tags>]: <message>`
- Log entry format for `logger`: `<timestamp> [<level>] [<thread>/<id>]: <message>`
- Log entry format for `TaggedLogger`: `<timestamp> [<level>] [<tag>]: <message>`
- To also log to `stdout`/`stderr`, set `logging.stdStreams: true`. When enabled, run Harper in the foreground (`harper`, not `harper start`).
- `console.log` output is only forwarded to `hdb.log` when `logging.console: true` is set; it is not filtered by log level.
- `TaggedLogger` does not have a `withTag()` method — only `MainLogger` does.
- Always use `?.` optional chaining on `TaggedLogger` methods; they may be `null` for levels below the configured threshold.
- `StatusLogger` methods are never `null` and are safe to call without `?.`.
- Under `strictNullChecks`, call `status` as `logger.status!(...)` since the exported TypeScript `Logger` type declares it optional.
- Pass only text and errors safe to display publicly to `status()` — never tokens, passwords, or record contents, as anyone who can call `get_status` reads both the message and the error.
- Status keys are per-thread; a `resolves` call clears the key only on the calling thread.

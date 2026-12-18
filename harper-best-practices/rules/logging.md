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
  inputHash: 435a7c02e96729cb
---

# Logging in Harper

Instructions for the agent to follow when implementing structured logging in Harper applications, including direct logger usage, tagged loggers, console capture, and status reporting.

**Instead of:** Separate log shippers for app logs (pino or winston transports). Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule whenever writing Harper JavaScript components that need diagnostic output, structured log entries, or operational status reporting. Use it when porting existing code that uses `console.log` to Harper's native logging system, or when adding observability to custom resources, plugins, or scheduled tasks.

## How It Works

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

## Examples

### Basic logging in a Resource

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

Tagged entries appear in `hdb.log` with the tag included:

- Log entry format for `logger`: `<timestamp> [<level>] [<thread>/<id>]: <message>`
- Log entry format for `TaggedLogger`: `<timestamp> [<level>] [<tag>]: <message>`

### Status reporting with `status()`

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
- By default, logs are written only to the log file. To also log to `stdout`/`stderr`, set `logging.stdStreams: true`. When enabled, run Harper in the foreground (`harper`, not `harper start`).
- `console.log` output is only forwarded to the log file when `logging.console: true` is set; it is not filtered by log level.
- `StatusLogger` methods are never `null`, even on a `TaggedLogger`. The status is recorded whether or not the log entry is written.
- Under `strictNullChecks`, call `status` as `logger.status!(...)` since the exported TypeScript `Logger` type declares `status` optional.
- Use `expires` for events that recover on their own; use `resolves` for conditions your code can detect ending.
- Never pass tokens, passwords, or record contents to `status()` — anyone who can call `get_status` reads both the message and the error.
- `TaggedLogger` does not have a `withTag()` method; only `MainLogger` does.

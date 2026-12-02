// What `npm run format` does to a file. The generator checks a rule body after
// this because oxfmt can split a fact the model wrote whole: a bare
// `key: { … }` fence is read as a labeled block and spread over three lines.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';

// oxfmt's own message, capped so it fits a failure report.
export function formatterError(err: { stderr?: unknown; message: string }): string {
	const text = String(err.stderr ?? '').trim() || err.message;
	return text.length > 2000 ? `${text.slice(0, 2000)} …(truncated)` : text;
}

export function oxfmtString(content: string): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oxfmt-string-'));
	const tmp = path.join(dir, 'content.md');
	try {
		fs.writeFileSync(tmp, content);
		const config = ['--config', path.join(process.cwd(), '.oxfmtrc.json'), tmp];
		// The installed binary, not `npx`: a render can format a file several times.
		const local = path.join(process.cwd(), 'node_modules', '.bin', 'oxfmt');
		const [command, args] = fs.existsSync(local) ? [local, config] : ['npx', ['oxfmt', ...config]];
		execFileSync(command, args, {
			stdio: ['ignore', 'ignore', 'pipe'],
		});
		return fs.readFileSync(tmp, 'utf-8');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

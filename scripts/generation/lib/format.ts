// What `npm run format` does to a file. The generator checks a rule body after
// this because oxfmt can split a fact the model wrote whole: a bare
// `key: { … }` fence is read as a labeled block and spread over three lines.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';

export function oxfmtString(content: string): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oxfmt-string-'));
	const tmp = path.join(dir, 'content.md');
	try {
		fs.writeFileSync(tmp, content);
		execFileSync('npx', ['oxfmt', '--config', path.join(process.cwd(), '.oxfmtrc.json'), tmp], {
			stdio: ['ignore', 'ignore', 'pipe'],
		});
		return fs.readFileSync(tmp, 'utf-8');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

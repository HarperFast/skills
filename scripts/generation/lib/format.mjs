// oxfmt over a string, with the repository's config: what `npm run format`
// does to a file. The generator checks a rule body after this, since the
// formatter can rewrite a fact the model wrote whole (a bare `key: { … }`
// fence is read as a labeled block and spread over three lines), and
// validate-generated reads the formatted file. It throws when oxfmt fails.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';

export function oxfmtString(content) {
	const tmp = path.join(os.tmpdir(), `oxfmt-string-${process.pid}-${Date.now()}.md`);
	fs.writeFileSync(tmp, content);
	try {
		execFileSync('npx', ['oxfmt', '--config', path.join(process.cwd(), '.oxfmtrc.json'), tmp], {
			stdio: 'ignore',
		});
		return fs.readFileSync(tmp, 'utf-8');
	} finally {
		try {
			fs.unlinkSync(tmp);
		} catch {
			/* ignore */
		}
	}
}

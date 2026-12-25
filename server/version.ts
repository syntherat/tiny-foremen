// The version of this server, from the package.json beside it: the project's own, or the one scripts/build.ts puts into dist/.
import fs from 'node:fs';

export const VERSION = (JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

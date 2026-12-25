// Whether npm has a newer Tiny Foremen than the one installed here. npm tells nobody by itself (docs/releasing.md).
// Asks npm's registry for one number and sends nothing along; NO_UPDATE_CHECK=1 leaves it out.
import { older } from '../shared/version.ts';

const LATEST = 'https://registry.npmjs.org/tiny-foremen/latest';

// Only a copy that npm put there: the source is updated with git, the extension by the editor.
export const fromNpm = (file: string): boolean => /[/\\]node_modules[/\\]tiny-foremen[/\\]/.test(file);

export async function newer(mine: string, ask: (url: string) => Promise<Response> = url => fetch(url, { signal: AbortSignal.timeout(3000) })): Promise<string | undefined> {
  try {
    const { version } = await (await ask(LATEST)).json() as { version?: unknown };
    return typeof version === 'string' && older(mine, version) ? version : undefined;
  } catch { return undefined; } // offline, say
}

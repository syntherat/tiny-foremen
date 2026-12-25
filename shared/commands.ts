// Is a shell command a test run? An install? A build?
//
// Tests send the worker to the testing ground, installs to the harbour, builds
// to the pasture; any other command (ls, git, cat...) is done where the worker stands.
//
// A command line can chain several commands: `cd app && npm test | tail`.
// It counts as a test if any one of them is a test. Each one is checked like this:
//   1. drop the noise in front:  FOO=1, env, time, npx, uv run, python -m ...
//   2. a test runner by name:    jest, vitest, pytest, rspec ...
//   3. a tool + "test...":        npm test, go test, cargo test, make test ...
//   4. a few special cases:      npm run test:unit, node --test, xcodebuild test

// Run tests just by being called.
const TEST_RUNNERS = new Set([
  'jest', 'vitest', 'mocha', 'ava', 'karma', 'pytest', 'py.test', 'unittest', 'nose2',
  'tox', 'nox', 'rspec', 'phpunit', 'ctest',
]);

// Run tests when their first argument starts with "test" (test, tests, test:unit).
const TOOLS_WITH_TEST_COMMAND = new Set([
  'npm', 'pnpm', 'yarn', 'bun', 'deno', 'go', 'cargo', 'swift', 'dotnet', 'mix',
  'mvn', 'gradle', 'gradlew', 'make', 'rake', 'flutter', 'dart', 'zig', 'playwright',
]);

// Words in front of the real command that we skip over.
const PREFIXES = new Set(['&', 'env', 'time', 'sudo', 'nice', 'npx', 'bunx', 'pnpx', 'exec']);
const TWO_WORD_PREFIXES = ['uv run', 'poetry run', 'pipenv run', 'bundle exec', 'pnpm exec', 'yarn dlx', 'npm exec'];

// ---------- installs ----------
//
// A package manager fetching packages: they come from outside, so a ship brings
// them to the harbour. The size of the job picks the ship:
//
//   npm install, npm ci, pip install -r reqs.txt, uv sync   -> large (the whole lot)
//   pnpm add zod, pip install requests flask                 -> medium (a few named)
//   npm i a b c d                                            -> large (three or more)

export type Cargo = 'small' | 'medium' | 'large';

const INSTALL_WORDS = new Set(['install', 'i', 'ci', 'add', 'sync', 'update', 'upgrade', 'get', 'require', 'fetch']);
const INSTALLERS = new Set([
  'npm', 'pnpm', 'yarn', 'bun', 'deno', 'pip', 'pip3', 'uv', 'poetry', 'pipenv', 'cargo', 'go', 'gem', 'bundle',
  'composer', 'brew', 'apt', 'apt-get', 'conda', 'mix', 'dotnet', 'flutter', 'dart', 'swift', 'gradle', 'mvn',
]);
const MANY_PACKAGES = 3;

export function isInstallCommand(command: string): boolean {
  return installSize(command) !== null;
}

// How big an install is, or null if the command installs nothing.
// Chained commands: the biggest part.
export function installSize(command: string): Cargo | null {
  const sizes = command.split(/&&|\|\||[;|\n]/).map((part) => installWords(words(part)));
  return sizes.includes('large') ? 'large' : sizes.includes('medium') ? 'medium' : null;
}

function installWords(args: string[]): Cargo | null {
  let tool = toolOf(args);
  let rest = args.slice(1);
  if (tool === 'uv' && rest[0] === 'pip') rest = rest.slice(1); //    uv pip install
  if (tool === 'go' && rest[0] === 'mod') return rest[1] === 'download' ? 'large' : null;
  if (tool === 'dotnet' && rest[0] === 'restore') return 'large';
  if ((tool === 'flutter' || tool === 'dart') && rest[0] === 'pub') rest = rest.slice(1); // flutter pub get
  if (tool === 'swift' && rest[0] === 'package') rest = rest.slice(1); // swift package resolve
  if (tool === 'swift' && rest[0] === 'resolve') return 'large';
  if (!INSTALLERS.has(tool)) return null;
  const first = rest.find((a) => !a.startsWith('-')) ?? '';
  if (!INSTALL_WORDS.has(first)) return null;
  if (tool === 'cargo' && first === 'fetch') return 'large';
  if (tool === 'go' && first !== 'get') return null;
  if (['mvn', 'gradle'].includes(tool)) return null; // their "install" builds the project
  // The packages named after the word: not flags, nor a flag's file (-r reqs.txt).
  const after = rest.slice(rest.indexOf(first) + 1);
  const named = after.filter((a, i) => !a.startsWith('-') && !/^-(r|c|e)$|^--(requirement|constraint)$/.test(after[i - 1] ?? ''));
  const fromFile = after.some((a) => /^-(r|c)$|^--requirement/.test(a));
  if (named.length === 0 || fromFile) return 'large';
  return named.length >= MANY_PACKAGES ? 'large' : 'medium';
}

// ---------- builds ----------
//
// Same idea, for the pasture: a build tool (installs go to the harbour, above).
//   cargo build, go build, make, tsc, vite build, npm run build, docker build...

const BUILDERS = new Set(['tsc', 'webpack', 'esbuild', 'rollup', 'make', 'cmake', 'ninja', 'bazel', 'xcodebuild', 'msbuild']);
const TOOLS_WITH_BUILD_COMMAND = new Set([
  'npm', 'pnpm', 'yarn', 'bun', 'deno', 'go', 'cargo', 'swift', 'dotnet', 'mvn', 'gradle', 'gradlew',
  'vite', 'next', 'nuxt', 'astro', 'docker', 'flutter', 'dart', 'zig', 'poetry', 'uv',
]);

export function isBuildCommand(command: string): boolean {
  return command.split(/&&|\|\||[;|\n]/).some((part) => isBuildWords(words(part)));
}

function isBuildWords(args: string[]): boolean {
  const tool = toolOf(args);
  const first = args.slice(1).find((a) => !a.startsWith('-')) ?? '';
  if (BUILDERS.has(tool)) return !first.startsWith('test');
  if (!TOOLS_WITH_BUILD_COMMAND.has(tool)) return false;
  if (first.startsWith('build') || first === 'compile' || (['mvn', 'gradle', 'gradlew'].includes(tool) && ['install', 'package', 'assemble'].includes(first))) return true;
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(tool) && first === 'run') {
    const script = args.slice(args.indexOf('run') + 1).find((a) => !a.startsWith('-')) ?? '';
    return script.startsWith('build');
  }
  return false;
}

// ---------- tests ----------

export function isTestCommand(command: string): boolean {
  return command.split(/&&|\|\||[;|\n]/).some((part) => isTestWords(words(part)));
}

// ./gradlew -> gradlew, .\gradlew.bat -> gradlew
const toolOf = (args: string[]): string => (args[0] ?? '').replace(/^["']|["']$/g, '').split(/[/\\]/).pop()!.replace(/\.(exe|cmd|bat|ps1)$/i, '');

function words(part: string): string[] {
  const all = part.trim().split(/\s+/).filter((w) => w !== '');
  let i = 0;
  while (i < all.length) {
    const w = all[i]!;
    const pair = `${w} ${all[i + 1] ?? ''}`;
    if (/^\w+=/.test(w) || PREFIXES.has(toolOf([w]))) i += 1; //                   FOO=1, npx
    else if (TWO_WORD_PREFIXES.includes(pair)) i += 2; //               uv run
    else if (/^python[\d.]*$/.test(w) && all[i + 1] === '-m') i += 2; // python -m
    else break;
  }
  return all.slice(i);
}

function isTestWords(args: string[]): boolean {
  const tool = toolOf(args);
  const first = args.slice(1).find((a) => !a.startsWith('-')) ?? ''; // skip flags

  if (TEST_RUNNERS.has(tool)) return true;
  if (TOOLS_WITH_TEST_COMMAND.has(tool) && first.startsWith('test')) return true;
  if (tool === 'cargo' && first === 'nextest') return true;
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(tool) && first === 'run') {
    const script = args.slice(args.indexOf('run') + 1).find((a) => !a.startsWith('-')) ?? '';
    return script.startsWith('test');
  }
  if (tool === 'node' && args.includes('--test')) return true;
  if (tool === 'xcodebuild' && args.includes('test')) return true;
  return false;
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSize, isBuildCommand, isInstallCommand, isTestCommand } from './commands.ts';

test('test commands', () => {
  for (const command of [
    'npm test',
    'npm run test:unit',
    'pnpm test -- --watch=false',
    'yarn test',
    'bun test',
    'npx vitest run',
    'jest src/foo.test.ts',
    'node --test',
    'pytest -q',
    'python3 -m pytest tests/',
    'python -m unittest discover',
    'uv run pytest',
    'go test ./...',
    'cargo test',
    'cargo nextest run',
    './gradlew test',
    'mvn test',
    'make test',
    'bundle exec rspec',
    'swift test',
    'xcodebuild -scheme App test',
    'CI=1 npm test',
  ]) {
    assert.equal(isTestCommand(command), true, command);
  }
});

test('chained commands count if any part is a test', () => {
  assert.equal(isTestCommand('cd app && npm test 2>&1 | tail -4'), true);
  assert.equal(isTestCommand('npm run build; go test ./...'), true);
});

test('other commands', () => {
  for (const command of [
    'ls -la',
    'git status',
    'cat server/main.ts',
    "sed -n '8,200p' log.txt",
    'npm install',
    'npm run build',
    'npm run lint',
    'node scripts/demo.ts',
    'grep -rn test src',
    'echo test',
    'go build ./...',
    'cargo build',
    'make',
    'python script.py',
  ]) {
    assert.equal(isTestCommand(command), false, command);
  }
});

test('install commands, and how big each is', () => {
  const sizes: [string, string | null][] = [
    ['npm install', 'large'], ['npm ci', 'large'], ['cd app && npm i', 'large'], ['pip install -r requirements.txt', 'large'],
    ['uv sync', 'large'], ['bundle install', 'large'], ['go mod download', 'large'], ['pip install -e .', 'large'],
    ['pnpm add zod', 'medium'], ['python -m pip install requests flask', 'medium'], ['brew install jq', 'medium'],
    ['cargo add serde', 'medium'], ['go get example.com/x', 'medium'], ['uv pip install numpy', 'medium'],
    ['npm i a b c', 'large'],
    ['yarn', null], ['npm run build', null], ['mvn install', null], ['go build ./...', null], ['npm test', null], ['ls', null],
  ];
  for (const [command, size] of sizes) {
    assert.equal(installSize(command), size, command);
    assert.equal(isInstallCommand(command), size !== null, command);
  }
});

test('commands as they are written on Windows', () => {
  for (const c of ['npm.cmd test', '.\\gradlew.bat test', '& "C:\\tools\\pytest.exe" -q', 'npx.cmd vitest run']) assert.equal(isTestCommand(c), true, c);
  for (const c of ['npm.cmd run build', '.\\gradlew.bat build', '.\\node_modules\\.bin\\tsc.cmd']) assert.equal(isBuildCommand(c), true, c);
  assert.equal(isInstallCommand('npm.cmd ci'), true);
});

test('build commands (installs are not builds)', () => {
  for (const c of ['cargo build --release', 'go build ./...', 'npx tsc', 'make', 'npm run build', 'docker build .', 'mvn install']) {
    assert.equal(isBuildCommand(c), true, c);
  }
  for (const c of ['npm install', 'pnpm add zod', 'ls', 'git status', 'npm test', 'make test', 'cargo test', 'npm run dev', 'node server.ts']) {
    assert.equal(isBuildCommand(c), false, c);
  }
});

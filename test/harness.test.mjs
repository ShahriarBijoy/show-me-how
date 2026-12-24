import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const skillsDir = new URL('../skills/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.md') ? [p] : [];
  });
}

// The skills run under Claude Code, Codex and OpenCode from one source tree. Anything that only
// one harness understands may be named as that harness's variant, but never used bare as if every
// harness had it.
test('Claude-Code-only tokens appear only on lines that name the harness', () => {
  const claudeOnly = [/run_in_background/, /\bAskUserQuestion\b/, /\bTask\(/, /CLAUDE_PLUGIN_ROOT/];
  for (const f of walk(skillsDir)) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      for (const re of claudeOnly) {
        if (re.test(line)) assert.match(line, /Claude Code/, `${f}: ${re} used without naming Claude Code:\n${line}`);
      }
    }
  }
});

test('no skill interpolates a harness variable; script paths go through PLUGIN', () => {
  for (const f of walk(skillsDir)) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /\$\{CLAUDE_PLUGIN_ROOT\}/, `${f} interpolates CLAUDE_PLUGIN_ROOT`);
    for (const m of text.matchAll(/node "([^"]*scripts\/[a-z]+\.mjs)"/g)) {
      assert.match(m[1], /^\$PLUGIN\//, `${f}: ${m[0]} does not start with $PLUGIN`);
    }
  }
});

test('codex plugin manifest mirrors the claude one', () => {
  const claude = JSON.parse(readFileSync(new URL('.claude-plugin/plugin.json', root)));
  const codex = JSON.parse(readFileSync(new URL('.codex-plugin/plugin.json', root)));
  for (const k of ['name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords']) {
    assert.deepEqual(codex[k], claude[k], `${k} differs between manifests`);
  }
  assert.equal(codex.skills, './skills/');
  const pkg = JSON.parse(readFileSync(new URL('package.json', root)));
  assert.equal(codex.version, pkg.version);
});

test('the key Claude Code keeps reaches a session as one plain line, and nothing else ever does', () => {
  const hook = JSON.parse(readFileSync(new URL('.claude-plugin/plugin.json', root))).hooks.SessionStart[0].hooks[0];
  const script = hook.args[0].replace('${CLAUDE_PLUGIN_ROOT}/', fileURLToPath(root));
  const written = (extra) => {
    const file = join(mkdtempSync(join(tmpdir(), 'smh-env-')), 'env'); writeFileSync(file, '');
    const { GEMINI_API_KEY, ...clean } = process.env;
    assert.equal(spawnSync(process.execPath, [script], { env: { ...clean, CLAUDE_ENV_FILE: file, ...extra } }).status, 0);
    return readFileSync(file, 'utf8');
  };
  // not GEMINI_API_KEY: that would make every storybook in the session use Google's paid image model
  for (const pasted of [' AIzaFake_key-1 ', '"AIzaFake_key-1"', "'AIzaFake_key-1'"]) assert.equal(written({ CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY: pasted }), "export SHOW_ME_HOW_GEMINI_KEY='AIzaFake_key-1'\n", pasted);
  assert.equal(written({ CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY: 'a/b+c==' }), "export SHOW_ME_HOW_GEMINI_KEY='a/b+c=='\n");
  assert.equal(written({}), '');
  assert.equal(written({ CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY: "x'; rm -rf ~ #" }), '', 'the file runs as shell code');
  const { stdout } = spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, CLAUDE_ENV_FILE: join(tmpdir(), 'smh-never'), CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY: 'my secret' } });
  assert.match(stdout, /not one.*\/plugin configure/); assert.doesNotMatch(stdout, /secret/, 'and it is not repeated');
});

test('the file that carries the key is for its owner only', { skip: process.platform === 'win32' && 'Windows has no such modes; the profile folder is private there' }, () => {
  const script = fileURLToPath(new URL('scripts/session-env.mjs', root)), dir = mkdtempSync(join(tmpdir(), 'smh-env-'));
  writeFileSync(join(dir, 'open'), 'export A=1\n', { mode: 0o644 });
  for (const name of ['open', 'new']) {
    const { GEMINI_API_KEY, ...clean } = process.env, file = join(dir, name);
    assert.equal(spawnSync(process.execPath, [script], { env: { ...clean, CLAUDE_ENV_FILE: file, CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY: 'AIzaFake' } }).status, 0);
    assert.equal(statSync(file).mode & 0o777, 0o600, name);
  }
  assert.match(readFileSync(join(dir, 'open'), 'utf8'), /^export A=1\nexport SHOW_ME_HOW_GEMINI_KEY/, 'what other hooks wrote stays');
});

test('release-please bumps the codex manifest too', () => {
  const cfg = JSON.parse(readFileSync(new URL('release-please-config.json', root)));
  const paths = cfg.packages['.']['extra-files'].map((f) => f.path);
  assert.ok(paths.includes('.codex-plugin/plugin.json'));
});

// `npx skills add` reads the header as YAML and leaves out a skill whose description has a bare ": ".
test('every skill header is valid YAML', () => {
  for (const name of readdirSync(new URL('skills', root))) {
    const head = readFileSync(new URL(`skills/${name}/SKILL.md`, root), 'utf8').split(/\r?\n---/)[0];
    for (const [, key, value] of head.matchAll(/^([\w-]+): (.*)$/gm)) assert.ok(/^".*"$/.test(value) || !/: | #/.test(value), `${name}: put quotes around ${key}`);
  }
});

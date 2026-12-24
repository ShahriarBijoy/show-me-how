import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { slugify, topicSlug, shotFilename } from '../scripts/lib/slug.mjs';

test('slugify basics', () => {
  assert.equal(slugify('Magic-link Login!'), 'magic-link-login');
  assert.equal(slugify('  Rate   Limiter (v2) '), 'rate-limiter-v2');
  assert.equal(slugify('PR 412: Add retry queue'), 'pr-412-add-retry-queue');
});

test('topicSlug caps length and trims dashes', () => {
  const long = 'a'.repeat(80);
  assert.equal(topicSlug(long).length, 60);
  assert.equal(topicSlug('--hello--'), 'hello');
  assert.equal(topicSlug('PR 9: run the same skills under Claude Code, Codex and OpenCode today'), 'pr-9-run-the-same-skills-under-claude-code-codex-and');
  assert.equal(topicSlug('exactly sixty letters are fine and they stay just as they are'), 'exactly-sixty-letters-are-fine-and-they-stay-just-as-they');
  assert.equal(topicSlug(''), 'untitled');
});

test('shotFilename zero-pads', () => {
  assert.equal(shotFilename(1, 'Login before/after'), '01-login-before-after');
  assert.equal(shotFilename(12, 'x'), '12-x');
});

test('slug.mjs CLI prints topicSlug of its argument', () => {
  const out = execFileSync(process.execPath, ['scripts/slug.mjs', 'Magic-link Login!']);
  assert.equal(out.toString(), 'magic-link-login\n');
});

test('a topic without a single latin letter still gets a folder of its own', () => {
  const a = topicSlug('Как работает кэш'), b = topicSlug('Как работает очередь');
  assert.match(a, /^topic-[0-9a-f]{6}$/); assert.notEqual(a, b); assert.equal(a, topicSlug(' Как работает кэш '));
  assert.equal(topicSlug('Кэш Redis'), 'redis');
});

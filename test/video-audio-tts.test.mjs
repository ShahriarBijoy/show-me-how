import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGeminiTtsRequest, detectTts, parseGeminiTtsResponse, resolveTtsModel, speak } from '../scripts/lib/video/audio/tts.mjs';
import { toSay, toSsml } from '../scripts/lib/video/audio/system-voice.mjs';
import { encodeWav, readWav } from '../scripts/lib/video/audio/wav.mjs';
import { plainText } from '../scripts/lib/video/audio/text.mjs';

const none = () => false;
const all = () => true;
const TEXT = 'The cache is wrong again, naturally, and nobody is surprised.';
const speech = (seconds, rate = 24000) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 180 * i / rate));
const wavB64 = (seconds) => encodeWav(speech(seconds), 24000).toString('base64');
const spoken = (data) => ({ steps: [{ type: 'thought', content: [] }, { type: 'model_output', content: [{ type: 'text', text: 'ok' }, { type: 'audio', data: 'AAAA' }, { type: 'audio', data }] }] });
const outFile = () => join(mkdtempSync(join(tmpdir(), 'smh-tts-test-')), 'voice', '01.wav');

// Answers the queued responses in order, repeating the last one.
function fakeFetch(...answers) {
  const calls = [];
  const f = async (url, init) => {
    const a = answers[Math.min(calls.length, answers.length - 1)];
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (a instanceof Error) throw a;
    const { status = 200, json, bytes, text = '', headers = {} } = a;
    return { ok: status < 400, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => text, json: async () => json, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
  };
  f.calls = calls;
  return f;
}
function sleeper() { const waits = []; const s = async (ms) => { waits.push(ms); }; s.waits = waits; return s; }
const gemini = (extra) => ({ backend: 'gemini-api', text: TEXT, voice: 'Kore', style: 'Dry.', out: outFile(), env: { GEMINI_API_KEY: 'sekrit' }, sleep: sleeper(), ...extra });

test('detectTts picks gemini, then openrouter, then text and music; the OS voice only by name', () => {
  const both = { GEMINI_API_KEY: 'g', OPENROUTER_API_KEY: 'o' };
  const g = detectTts({ env: both, which: all });
  assert.equal(g.name, 'gemini-api');
  assert.equal(g.model, 'gemini-3.8-flash-tts');
  assert.ok(g.estimatedUsdPerMinute > 0 && g.estimatedUsdPerMinute < 0.1);
  assert.equal(detectTts({ env: { OPENROUTER_API_KEY: 'o' }, which: all }).model, 'google/gemini-3.8-flash-tts');
  const nokey = detectTts({ env: {}, platform: 'win32', which: all });
  assert.deepEqual([nokey.name, nokey.needsKey], ['silent', true]);
  assert.match(nokey.note, /text on screen, with music.*GEMINI_API_KEY.*free key.*https:\/\/aistudio\.google\.com\/apikey/);
  const system = detectTts({ pinned: 'system', env: {}, platform: 'win32', which: all });
  assert.equal(system.name, 'system');
  assert.match(system.note, /Windows voice/);
  assert.equal(detectTts({ pinned: 'system', env: {}, platform: 'linux', which: (c) => c === 'espeak' }).name, 'system');
  assert.equal(detectTts({ pinned: 'silent', env: {} }).needsKey, undefined, 'whoever chose silence is not asked for a key again');
});

test('detectTts fails loudly for a pin that is not ready, an unknown name, or an unknown model', () => {
  assert.throws(() => detectTts({ pinned: 'gemini-api', env: {}, which: all }), /pinned but GEMINI_API_KEY is not set.*aistudio\.google\.com\/apikey/);
  assert.throws(() => detectTts({ pinned: 'openrouter', env: {}, which: all }), /OPENROUTER_API_KEY is not set/);
  assert.throws(() => detectTts({ pinned: 'system', platform: 'darwin', env: {}, which: none }), /no system voice found \(looked for say\)/);
  assert.throws(() => detectTts({ pinned: 'elevenlabs' }), /Unknown TTS backend "elevenlabs"\. Use auto \| gemini-api \| openrouter \| system \| silent/);
  assert.throws(() => detectTts({ model: 'gemini-9', env: { GEMINI_API_KEY: 'k' }, which: all }), /not a gemini-api model\. Use gemini-3\.8-flash-tts \| gemini-3\.8-flash-lite-tts/);
  assert.equal(detectTts({ pinned: 'silent', env: {}, which: none }).name, 'silent');
  assert.equal(resolveTtsModel('openrouter', 'gemini-3.8-flash-lite-tts'), 'google/gemini-3.8-flash-lite-tts');
  assert.equal(resolveTtsModel('gemini-api', 'google/gemini-3.8-flash-lite-tts'), 'gemini-3.8-flash-lite-tts');
});

test('the gemini request carries the transcript verbatim, the style as an annotation, and one voice', () => {
  const { url, init } = buildGeminiTtsRequest({ text: 'Hi <sigh>.', voice: 'Kore', style: 'Dry.', model: 'gemini-3.8-flash-tts', apiKey: 'k' });
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(init.headers['x-goog-api-key'], 'k');
  assert.deepEqual(JSON.parse(init.body), {
    model: 'gemini-3.8-flash-tts',
    input: [{ type: 'user_input', content: [{ type: 'text', text: 'Hi <sigh>.', annotations: [{ type: 'speech_metadata', style: 'Dry.' }] }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: 'Kore' }] },
  });
  assert.equal('annotations' in JSON.parse(buildGeminiTtsRequest({ text: 'x', voice: 'Kore', style: '', model: 'm', apiKey: 'k' }).init.body).input[0].content[0], false);
});

test('the gemini parser takes the last audio part, headerless PCM, or output_audio, and explains an empty answer', () => {
  assert.ok(Math.abs(parseGeminiTtsResponse(spoken(wavB64(1))).samples.length - 24000) < 2);
  const raw = encodeWav(speech(0.5), 24000).subarray(44).toString('base64');
  const headerless = parseGeminiTtsResponse({ output_audio: { data: raw } });
  assert.equal(headerless.sampleRate, 24000);
  assert.equal(headerless.samples.length, 12000);
  assert.ok(Math.abs(headerless.samples[33] - speech(0.5)[33]) < 1e-3);
  assert.equal(parseGeminiTtsResponse({ output_audio: { data: raw, mime_type: 'audio/l16;rate=16000' } }).sampleRate, 16000);
  assert.throws(() => parseGeminiTtsResponse({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'I cannot say that' }] }] }), /gemini returned no audio: I cannot say that/);
  assert.throws(() => parseGeminiTtsResponse({}), /no audio: empty response/);
});

test('speak with gemini writes a trimmed WAV and reports seconds and cost', async () => {
  const padded = new Float32Array(24000 * 6);
  padded.set(speech(4), 24000);
  const fetch = fakeFetch({ json: spoken(encodeWav(padded, 24000).toString('base64')) });
  const args = gemini({ fetch });
  const r = await speak(args);
  assert.equal(r.ok, true, r.stderr);
  assert.equal(r.backend, 'gemini-api');
  assert.ok(existsSync(r.out));
  assert.ok(Math.abs(r.seconds - 4.08) < 0.03, `${r.seconds}`);
  assert.ok(Math.abs(readWav(r.out).samples.length / 24000 - r.seconds) < 1e-6);
  assert.ok(Math.abs(r.estimatedUsd - 0.028 * r.seconds / 60) < 1e-9);
  assert.equal(fetch.calls.length, 1);
});

test('speak with openrouter posts to audio/speech and accepts the raw audio body', async () => {
  const fetch = fakeFetch({ bytes: encodeWav(speech(4), 24000), headers: { 'content-type': 'audio/wav' } });
  const r = await speak({ backend: 'openrouter', text: TEXT, voice: 'Kore', style: 'Dry.', out: outFile(), env: { OPENROUTER_API_KEY: 'or' }, fetch });
  assert.equal(r.ok, true, r.stderr);
  const { url, init, body } = fetch.calls[0];
  assert.equal(url, 'https://openrouter.ai/api/v1/audio/speech');
  assert.equal(init.headers.Authorization, 'Bearer or');
  assert.equal(init.headers['X-Title'], 'show-me-how');
  assert.deepEqual(body, { model: 'google/gemini-3.8-flash-tts', input: TEXT, voice: 'Kore', response_format: 'wav', instructions: 'Dry.' });
  const pcm = Buffer.from(speech(4).map((v) => v * 32767).reduce((b, v, i) => (b.writeInt16LE(Math.round(v), i * 2), b), Buffer.alloc(4 * 24000 * 2))), other = fakeFetch({ bytes: pcm, headers: { 'content-type': 'audio/pcm' } });
  const o = await speak({ backend: 'openrouter', text: TEXT, voice: 'alloy', model: 'openai/gpt-4o-mini-tts', out: outFile(), env: { OPENROUTER_API_KEY: 'or' }, fetch: other });
  assert.equal(o.ok, true, o.stderr); assert.equal(other.calls[0].body.response_format, 'pcm'); assert.ok(Math.abs(o.seconds - 4) < 0.1);
  const bad = await speak({ backend: 'openrouter', text: TEXT, voice: 'Kore', out: outFile(), env: { OPENROUTER_API_KEY: 'or' }, sleep: sleeper(), fetch: fakeFetch({ bytes: Buffer.from('{"error":"no provider"}') }) });
  assert.match(bad.stderr, /openrouter returned no audio.*no provider/);
});

test('speak retries 429, 5xx, timeouts and empty audio, and waits as long as the server asks, up to a minute', async () => {
  const good = { json: spoken(wavB64(4)) };
  const cases = [
    [{ status: 429, headers: { 'retry-after': '7' } }, 7000],
    [{ status: 429, headers: { 'retry-after': '900' } }, 60000],
    [{ status: 429, text: '{"error":{"details":[{"retryDelay": "34s"}]}}' }, 34000],
    [{ status: 503, text: 'busy' }, 1000],
    [new Error('socket hang up'), 1000],
    [{ json: spoken(encodeWav(new Float32Array(9000), 24000).toString('base64')) }, 1000],
    [{ json: {} }, 1000],
  ];
  for (const [first, waited] of cases) {
    const sleep = sleeper(), fetch = fakeFetch(first, good);
    const r = await speak(gemini({ fetch, sleep }));
    assert.equal(r.ok, true, r.stderr);
    assert.deepEqual(sleep.waits, [waited]);
    assert.equal(fetch.calls.length, 2);
  }
});

test('no error repeats the key, not even one from the network layer', async () => {
  const env = { GEMINI_API_KEY: ' secret-key-123\n' };
  const leaky = fakeFetch(new Error('Headers.append: "secret-key-123" is an invalid header value'), new Error('secret-key-123'), new Error('sent secret-key-123'));
  const r = await speak(gemini({ env, fetch: leaky, sleep: sleeper() }));
  assert.equal(r.ok, false); assert.doesNotMatch(r.stderr, /secret-key/); assert.match(r.stderr, /\*\*\*/);
  assert.equal(leaky.calls[0].init.headers['x-goog-api-key'], 'secret-key-123', 'a pasted newline is trimmed');
  const odd = await speak(gemini({ env: { GEMINI_API_KEY: 'abc\u2026def' }, fetch: fakeFetch(), sleep: sleeper() }));
  assert.match(odd.stderr, /copy the key again/); assert.doesNotMatch(odd.stderr, /abc/);
});

test('speak waits when a minute is full, but not for a used-up day, and never repeats the key', async () => {
  const minute = sleeper(), full = fakeFetch({ status: 429, text: '{"error":{"message":"Rate limit exceeded (limit: 5 requests per minute). Please retry in 36.5s."}}' }, { json: spoken(wavB64(4)) });
  assert.equal((await speak(gemini({ fetch: full, sleep: minute }))).ok, true);
  assert.deepEqual(minute.waits, [36500]);
  const day = sleeper(), spent = fakeFetch({ status: 429, text: '{"error":{"message":"Rate limit exceeded for model gemini-3.8-flash-tts (limit: 10 requests per day on Free Tier). Please retry in 20h30m or upgrade."}}' });
  const r = await speak(gemini({ fetch: spent, sleep: day }));
  assert.equal(spent.calls.length, 1); assert.deepEqual(day.waits, []);
  assert.match(r.stderr, /used up\. It resets in about 21 h\..*--tts-model gemini-3\.8-flash-lite-tts.*--tts system/);
  assert.match(r.stderr, /flash-lite-tts \([^)]*sometimes adds words/, 'says what the lite model costs you');
  assert.match((await speak(gemini({ fetch: fakeFetch({ status: 429, text: 'limit: 10 requests per day. Please retry in 12m30s.' }) }))).stderr, /resets in about 13 min\./);
  const echo = await speak(gemini({ fetch: fakeFetch({ status: 400, text: 'bad key sekrit' }) }));
  assert.match(echo.stderr, /bad key \*\*\*/);
});

test('speak gives up after three tries, and at once on a rejected key; it never throws', async () => {
  const sleep = sleeper();
  const busy = fakeFetch({ status: 500, text: 'boom' });
  const r = await speak(gemini({ fetch: busy, sleep }));
  assert.equal(r.ok, false);
  assert.match(r.stderr, /HTTP 500: boom/);
  assert.equal(busy.calls.length, 3);
  assert.deepEqual(sleep.waits, [1000, 3000]);
  const denied = fakeFetch({ status: 403, text: 'API key not valid' });
  assert.match((await speak(gemini({ fetch: denied }))).stderr, /HTTP 403.*check GEMINI_API_KEY/);
  assert.equal(denied.calls.length, 1);
  assert.match((await speak(gemini({ env: {} }))).stderr, /GEMINI_API_KEY is not set/);
  assert.match((await speak({ backend: 'parrot', text: 'x', out: outFile() })).stderr, /Unknown TTS backend "parrot"/);
});

test('speak times out on a response body that never finishes', async () => {
  const stalled = async (url, init) => ({ ok: true, status: 200, json: () => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  const r = await speak(gemini({ fetch: stalled, timeoutMs: 10 }));
  assert.equal(r.ok, false);
  assert.match(r.stderr, /timeout after 0s/);
});

test('a clip far too long or short for its text is asked for once more and the closer one is kept', async () => {
  const fixed = fakeFetch({ json: spoken(wavB64(20)) }, { json: spoken(wavB64(4)) });
  const r = await speak(gemini({ fetch: fixed }));
  assert.ok(Math.abs(r.seconds - 4) < 0.1);
  assert.equal(r.warning, undefined);
  assert.ok(r.estimatedUsd > 0.028 * 23 / 60, 'both takes are billed');
  const stuck = fakeFetch({ json: spoken(wavB64(20)) }, { json: spoken(wavB64(30)) });
  const s = await speak(gemini({ fetch: stuck }));
  assert.equal(stuck.calls.length, 2);
  assert.ok(Math.abs(s.seconds - 20) < 0.1);
  assert.match(s.warning, /clip is 20\.0s but the text should take about/);
});

test('silent writes silence as long as the line takes to read', async () => {
  const r = await speak({ backend: 'silent', text: TEXT, out: outFile() });
  assert.equal(r.ok, true);
  assert.ok(r.seconds > 3 && r.seconds < 6, `${r.seconds}`);
  assert.equal(r.estimatedUsd, 0);
  assert.ok(readWav(r.out).samples.every((v) => v === 0));
});

// Stands in for the OS engine: records the call, reads the text file, and writes the WAV.
function fakeEngine({ voices = '' } = {}) {
  const calls = [];
  const run = async (cmd, args, { env = {} } = {}) => {
    if (args[0] === '-v' && args[1] === '?') return { code: 0, stdout: voices, stderr: '' };
    const wav = env.SMH_TTS_OUT ?? args[args.indexOf(cmd === 'say' ? '-o' : '-w') + 1];
    const file = env.SMH_TTS_TEXT ?? args[args.indexOf('-f') + 1];
    calls.push({ cmd, args, env, text: readFileSync(file, 'utf8') });
    if (cmd === 'espeak-ng') return { code: 1, stdout: '', stderr: 'spawn ENOENT' };
    writeFileSync(wav, encodeWav(speech(2, 22050), 22050));
    return { code: 0, stdout: /powershell\.exe$/.test(cmd) ? 'Microsoft Hazel Desktop' : '', stderr: '' };
  };
  run.calls = calls;
  return run;
}

test('the OS voice gets its text from a file, never from the command line', async () => {
  const nasty = 'Run `rm -rf` & "$(whoami)"; <short pause> a < b. <sigh> Fine.';
  const win = fakeEngine();
  const r = await speak({ backend: 'system', text: nasty, voice: 'Kore', out: outFile(), platform: 'win32', run: win, env: {} });
  assert.equal(r.ok, true, r.stderr);
  assert.equal(r.voice, 'Microsoft Hazel Desktop');
  assert.match(win.calls[0].cmd, /^[A-Za-z]:\\.*\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe$/, 'never looked up in the current folder');
  assert.ok(!JSON.stringify(win.calls[0].args).includes('whoami'));
  assert.equal(win.calls[0].env.SMH_TTS_VOICE, '', 'a Google voice name means nothing to the OS');
  assert.equal(win.calls[0].text, 'Run `rm -rf` &amp; "$(whoami)"; <break time="400ms"/> a &lt; b. Fine.');

  const mac = fakeEngine({ voices: 'Albert              en_US    # Hi\nDaniel              en_GB    # Hi\nEddy (English (UK)) en_GB    # Hi\n' });
  assert.equal((await speak({ backend: 'system', text: nasty, out: outFile(), platform: 'darwin', run: mac, env: {} })).voice, 'Daniel');
  assert.deepEqual(mac.calls[0].args.slice(0, 2), ['-v', 'Daniel']);
  assert.match(mac.calls[0].text, /; \[\[slnc 400\]\] a < b\./);

  const linux = fakeEngine();
  assert.equal((await speak({ backend: 'system', text: nasty, out: outFile(), platform: 'linux', run: linux, env: {} })).ok, true);
  assert.deepEqual(linux.calls.map((c) => c.cmd), ['espeak-ng', 'espeak']);
});

test('the OS voice has its long sentence breaks cut to size', async () => {
  const gap = new Float32Array(22050 * 4.4);
  gap.set(speech(1.5, 22050), 0); gap.set(speech(1.8, 22050), 22050 * 2.6);
  const run = async (cmd, args, { env }) => { writeFileSync(env.SMH_TTS_OUT, encodeWav(gap, 22050)); return { code: 0, stdout: 'Microsoft Hazel Desktop', stderr: '' }; };
  const r = await speak({ backend: 'system', text: 'The cache is wrong. Nobody is surprised.', out: outFile(), platform: 'win32', run, env: {} });
  assert.ok(Math.abs(r.seconds - (1.5 + 0.45 + 1.8)) < 0.06, `${r.seconds}`);
});

test('system failures come back as stderr, and markup in the text cannot reach the engine as markup', async () => {
  const run = async () => ({ code: 1, stdout: '', stderr: 'no Windows speech voice is installed' });
  const r = await speak({ backend: 'system', text: 'Hi.', out: outFile(), platform: 'win32', run, env: {} });
  assert.equal(r.ok, false);
  assert.match(r.stderr, /Windows speech failed: no Windows speech voice/);
  assert.match((await speak({ backend: 'system', text: '<sigh>', out: outFile(), platform: 'win32', run, env: {} })).stderr, /nothing to say/);
  assert.equal(toSsml('a <long pause> b & c'), 'a <break time="1000ms"/> b &amp; c');
  assert.equal(toSay('list[[0]] <pause> x'), 'list[ [0]] [[slnc 400]] x');
});

test('half a clip is asked for again, not kept', async () => {
  const whole = encodeWav(speech(4), 24000), half = whole.subarray(0, Math.round(whole.length * 0.55)), fetch = fakeFetch({ json: spoken(half.toString('base64')) }, { json: spoken(whole.toString('base64')) });
  const r = await speak(gemini({ fetch })); assert.equal(r.ok, true, r.stderr); assert.equal(fetch.calls.length, 2); assert.ok(r.seconds > 3.8);
  const never = await speak(gemini({ fetch: fakeFetch({ json: spoken(half.toString('base64')) }) })); assert.equal(never.ok, false); assert.match(never.stderr, /stops early/);
});

// word for word what Google answers to a wrong key: status 400, and a list around the object
test('a wrong Google key says so in one line', async () => {
  const text = JSON.stringify([{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID', domain: 'googleapis.com', metadata: { service: 'generativelanguage.googleapis.com' } }] } }], null, 2);
  const fetch = fakeFetch({ status: 400, text }), r = await speak(gemini({ fetch }));
  assert.equal(r.stderr, 'HTTP 400: API key not valid. Please pass a valid API key. — check GEMINI_API_KEY'); assert.equal(fetch.calls.length, 1, 'asking again would not help');
});

test('a computer voice that cannot read the language is an error, not a silent line', async () => {
  const run = async (tool, args, { env }) => { writeFileSync(env.SMH_TTS_OUT, encodeWav(new Float32Array(0), 22050)); return { code: 0, stdout: 'David', stderr: '' }; };
  const r = await speak({ backend: 'system', text: '缓存很快。', out: outFile(), platform: 'win32', env: {}, run });
  assert.equal(r.ok, false); assert.match(r.stderr, /David.*cannot read "缓存很快。"/);
});

test('a generic type in a line is not a stage direction', () => {
  assert.equal(plainText('It returns a List<String> and a Promise<void>.'), 'It returns a List<String> and a Promise<void>.');
  assert.equal(plainText('Well <sigh>, fine. <short pause> Next.'), 'Well, fine. Next.');
});

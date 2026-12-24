import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { tightenPauses } from './align.mjs';
import { plainText, PAUSE_TAG } from './text.mjs';
import { readWav } from './wav.mjs';

// No shell and no string building: narration is free text that quotes code, so anything that
// could reach a command line would sooner or later contain a quote, a `$` or a backtick.
export function runTool(cmd, args, { env = process.env, timeoutMs = 120_000 } = {}) {
  return new Promise((done) => {
    const p = spawn(cmd, args, { env, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', (err) => done({ code: 1, stdout, stderr: err.message }));
    p.on('close', (code, signal) => done({ code: code ?? 1, stdout, stderr: signal ? `${stderr} (stopped after ${Math.round(timeoutMs / 1000)}s)` : stderr }));
  });
}

// The script is a constant; everything that varies arrives in environment variables or in the
// UTF-8 text file. Voices of other languages are ranked last because they read English as
// gibberish, and xml:lang must match the chosen voice or SAPI quietly switches to another one.
const POWERSHELL = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $all = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo })
  $v = $all | Where-Object { $_.Name -eq $env:SMH_TTS_VOICE } | Select-Object -First 1
  if (-not $v) {
    $v = $all | Sort-Object { $c = $_.Culture.Name; $m = $_.Gender -eq 'Male'
      if ($c -eq 'en-GB' -and $m) { 0 } elseif ($c -eq 'en-GB') { 1 } elseif ($c -like 'en-*' -and $m) { 2 } elseif ($c -like 'en-*') { 3 } else { 4 } }, Name | Select-Object -First 1
  }
  if (-not $v) { throw 'no Windows speech voice is installed' }
  $s.SelectVoice($v.Name)
  $s.Rate = -1
  $body = [IO.File]::ReadAllText($env:SMH_TTS_TEXT, [Text.Encoding]::UTF8)
  $s.SetOutputToWaveFile($env:SMH_TTS_OUT)
  $s.SpeakSsml('<speak version=''1.0'' xmlns=''http://www.w3.org/2001/10/synthesis'' xml:lang=''' + $v.Culture.Name + '''>' + $body + '</speak>')
  [Console]::Out.Write($v.Name)
} finally { $s.Dispose() }
`;

const pauseMs = (tag) => Math.round((/long/i.test(tag) ? PAUSE_TAG.long : PAUSE_TAG.short) * 1000);

// Split on the pause tags first, so each spoken stretch can be escaped for the engine while the
// pauses become whatever markup that engine understands.
function withPauses(text, escape, pause) {
  return String(text).split(/(<(?:short |long )?pause>)/i).map((part, i) => (i % 2 ? pause(pauseMs(part)) : escape(plainText(part)))).join(' ').trim();
}

export function toSsml(text) {
  const escape = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return withPauses(text, escape, (ms) => `<break time="${ms}ms"/>`);
}

export function toSay(text) {
  return withPauses(text, (s) => s.replace(/\[\[/g, '[ ['), (ms) => `[[slnc ${ms}]]`);
}

async function macVoice(run, voice) {
  const listed = await run('say', ['-v', '?'], {});
  const voices = String(listed.stdout).split('\n').map((l) => l.match(/^(.+?)\s{2,}([a-z]{2}[_-][A-Z]{2})/)).filter(Boolean).map((m) => ({ name: m[1].trim(), lang: m[2].replace('-', '_') }));
  return voices.find((v) => v.name.toLowerCase() === voice.toLowerCase())?.name
    ?? voices.find((v) => /^Daniel\b/.test(v.name))?.name
    ?? voices.find((v) => v.lang === 'en_GB')?.name
    ?? '';
}

// Returns decoded audio plus the voice that spoke. Throws with the engine's own message.
export async function systemSpeech({ text, voice = '', platform = process.platform, env = process.env, run = runTool }) {
  if (!plainText(text)) throw new Error('nothing to say: the line has no words in it');
  const dir = mkdtempSync(join(tmpdir(), 'smh-tts-'));
  const textFile = join(dir, 'line.txt'), wavFile = join(dir, 'line.wav');
  const must = (r, tool) => { if (r.code !== 0) throw new Error(`${tool} failed: ${String(r.stderr || r.stdout).trim().slice(-500) || `exit code ${r.code}`}`); return r; };
  try {
    let spoke = voice;
    if (platform === 'win32') {
      writeFileSync(textFile, toSsml(text), 'utf8');
      // by its full path: a bare name would be looked for in the repo we are standing in first
      const powershell = win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const r = must(await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', POWERSHELL], { env: { ...env, SMH_TTS_TEXT: textFile, SMH_TTS_OUT: wavFile, SMH_TTS_VOICE: voice } }), 'Windows speech');
      spoke = String(r.stdout).trim();
    } else if (platform === 'darwin') {
      writeFileSync(textFile, toSay(text), 'utf8');
      spoke = await macVoice(run, voice);
      must(await run('say', [...(spoke ? ['-v', spoke] : []), '-r', '165', '-o', wavFile, '--file-format=WAVE', '--data-format=LEI16@24000', '-f', textFile], { env }), 'say');
    } else {
      writeFileSync(textFile, toSsml(text), 'utf8');
      spoke = voice || 'en-gb';
      const args = ['-v', spoke, '-s', '150', '-m', '-w', wavFile, '-f', textFile];
      const r = await run('espeak-ng', args, { env });
      if (r.code !== 0) must(await run('espeak', args, { env }), 'espeak');
    }
    // Windows leaves more than a second between sentences, which reads as the narrator losing
    // their place. No SAPI setting changes that, so the silence is cut out afterwards.
    const wav = readWav(readFileSync(wavFile));
    return { ...wav, samples: tightenPauses(text, wav.samples, wav.sampleRate), voice: spoke };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

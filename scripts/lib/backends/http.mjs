import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

export function refsToParts(refs = [], cwd = process.cwd()) {
  return refs.map((r) => {
    const path = resolve(cwd, r);
    return { path, mime: MIME[extname(path).toLowerCase()] ?? 'image/png', data: readFileSync(path).toString('base64') };
  });
}

// Same wording codex gets, so a mascot reference is treated as a style anchor, not an edit target.
export function referencePreamble(refCount) {
  return (refCount ? 'The attached image(s) are style references for the mascot character -- reference role, not edit targets. ' : '') + 'Landscape 16:9. ';
}

// What the service said, without the JSON around it. Google wraps the object in a list.
function reason(bodyText) {
  try { const body = JSON.parse(bodyText), { error } = Array.isArray(body) ? body[0] : body; return [error.message ?? error, error.metadata?.raw].filter(Boolean).join(': ').slice(0, 500); } catch { return String(bodyText).slice(-500); }
}

export function httpFailure(status, bodyText = '', keyVar = '') {
  let msg = `HTTP ${status}: ${reason(bodyText)}`;
  // Google answers a wrong key with 400
  if ((status === 401 || status === 403 || /API_KEY_INVALID|api key not valid/i.test(bodyText)) && keyVar) msg += ` — check ${keyVar}`;
  if (status === 429) msg += ' — rate limited, retry later';
  return msg;
}

// `fetchImpl` is injected so tests never touch the network. A generation can take a minute on a
// busy model, so the default timeout is generous; the message reports whole seconds.
export async function fetchWithTimeout(fetchImpl, url, init = {}, ms = 120_000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    return await fetchImpl(url, { ...init, signal: ac.signal });
  } catch (err) {
    if (ac.signal.aborted) throw new Error(`timeout after ${Math.round(ms / 1000)}s`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

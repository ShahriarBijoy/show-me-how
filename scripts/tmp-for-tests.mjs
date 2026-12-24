// Loaded before the tests (see "test" in package.json). They make many folders in the system's temp
// folder; this gives every test process one folder of its own and removes it at the end.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PREFIX = 'smh-test-', remove = (path) => rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
const all = tmpdir(), dir = mkdtempSync(join(all, PREFIX));
for (const name of ['TMPDIR', 'TEMP', 'TMP']) process.env[name] = dir;
// Windows does not remove a picture that sharp still has open, so what an earlier run left goes now.
for (const name of readdirSync(all)) {
  if (!name.startsWith(PREFIX)) continue;
  const old = join(all, name);
  try { if (Date.now() - statSync(old).mtimeMs > 600e3) remove(old); } catch (e) { if (e.code !== 'ENOENT') console.error(`old test folder not removed: ${old} (${e.message})`); }
}
process.on('exit', () => { try { remove(dir); } catch (e) { if (e.code !== 'EBUSY' && e.code !== 'EPERM') console.error(`test folder not removed: ${dir} (${e.message})`); } });

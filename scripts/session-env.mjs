// Claude Code asks for the Gemini key (`/plugin configure`) and keeps it with its own login, but
// hands it to hooks only. This one passes it on to the commands a skill runs in this session.
// The file is executed as shell code, so a value that does not look like a key is not written.
import { appendFileSync, chmodSync } from 'node:fs';

const key = process.env.CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY?.trim(), file = process.env.CLAUDE_ENV_FILE;
if (key && file && !process.env.GEMINI_API_KEY && /^[\w.-]+$/.test(key)) {
  appendFileSync(file, '', { mode: 0o600 }); // creates it for the owner only; one that exists may be open to others
  chmodSync(file, 0o600);
  appendFileSync(file, `export GEMINI_API_KEY='${key}'\n`);
}

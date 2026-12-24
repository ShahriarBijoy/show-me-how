// Claude Code asks for the Gemini key (`/plugin configure`) and keeps it with its own login, but
// hands it to hooks only. This one passes it on to the commands a skill runs in this session.
// It gets a name of its own: every command in the session sees it, and a plain GEMINI_API_KEY would
// also switch the storybooks to Google's image model, which is not free like the voice.
// The file is executed as shell code, so a value that does not look like a key is not written.
import { appendFileSync, chmodSync } from 'node:fs';

const key = process.env.CLAUDE_PLUGIN_OPTION_GEMINI_API_KEY?.trim().replace(/^(["'])(.*)\1$/, '$2').trim(), file = process.env.CLAUDE_ENV_FILE;
if (key && file) {
  if (/^[\w./+=-]+$/.test(key)) {
    appendFileSync(file, '', { mode: 0o600 }); // creates it for the owner only; one that exists may be open to others
    chmodSync(file, 0o600);
    appendFileSync(file, `export SHOW_ME_HOW_GEMINI_KEY='${key}'\n`);
  } else console.log('show-me-how: the Gemini key saved for this plugin is not one (it has spaces or other characters no key has), so cartoons have no narrator. To paste it again: /plugin configure show-me-how@show-me-how'); // Claude reads this line
}

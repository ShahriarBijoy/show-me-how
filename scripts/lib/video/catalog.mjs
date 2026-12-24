import { ACTOR_ACTS, PROP_ACTS, STAGE, STAGE_ACTS, MOODS } from './acts.mjs';
import { PROPS } from './props/index.mjs';
import { SFX } from './audio/sfx.mjs';
import { TONES, VOICES } from './audio/voices.mjs';
import { TRANSITIONS } from './storyboard.mjs';

// The vocabulary, printed from the code that performs it. The skill tells the author to run this
// instead of carrying its own list, so the two cannot drift apart.

const acts = (title, table) => `## ${title}\n` + Object.entries(table).map(([name, a]) => {
  const ps = Object.entries(a.params).map(([k, v]) => `${k.replace('!', '')}${k.endsWith('!') ? '*' : ''}: ${v}`).join('; ');
  return `- ${name}: ${a.about}${ps ? ` [${ps}]` : ''}`;
}).join('\n');

const SECTIONS = {
  acts: () => [
    '`*` = required. Any act also takes `for` (seconds), `delay` (seconds) and a cue: `at` (called `when` for look and point, whose own parameter is `at`).',
    acts('Characters (who: a character id)', ACTOR_ACTS), acts('Props (who: a prop id)', PROP_ACTS), acts('Stage (leave `who` out)', STAGE_ACTS),
    `## Moods\n${Object.keys(MOODS).join(', ')}`, `## Transitions into a scene\n${TRANSITIONS.join(', ')} (default slide)`,
  ].join('\n\n'),
  props: () => '## Props ("is")\n(width x height) as a share of the stage, the same units as `x`; the mascot is 0.14 x 0.38. `w`, `h` and `size` knobs are in px of a 1920 wide stage and come out 1.3x bigger.\n' + Object.entries(PROPS).map(([n, p]) => {
    const knobs = Object.keys(p.params).map((k) => `${k}${p.knobs?.[k] ? `: ${p.knobs[k]}` : ''}`).join('; ');
    return `- ${n} (${p.box ? 'as big as its words' : `${(p.w * STAGE.UNIT / STAGE.W).toFixed(2)} x ${(p.h * STAGE.UNIT / STAGE.H).toFixed(2)}`}): ${p.about}${knobs ? ` [${knobs}]` : ''}`;
  }).join('\n'),
  sounds: () => `## Sounds\nMost acts already make their own noise. Extra ones for \`sound\`:\n${Object.keys(SFX).join(', ')}`,
  tones: () => '## Tones\n' + Object.values(TONES).map((t) => `- ${t.id}: ${t.blurb} (voice ${t.voice}, music ${t.music})`).join('\n') + `\n\n## Google voices\n${VOICES.map((v) => `${v.name} (${v.label})`).join(', ')}`,
};

export function catalog(section) {
  if (section && !SECTIONS[section]) return `unknown section "${section}". Use ${Object.keys(SECTIONS).join(' | ')}\n`;
  return (section ? [section] : Object.keys(SECTIONS)).map((s) => SECTIONS[s]()).join('\n\n') + '\n';
}

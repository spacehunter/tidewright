// The small story, told in single lines at the edges of play: a page of Anselm's
// notebook as a dawn comes up, a word from Ines about the day's takings as night
// falls, Tobi when the lift is hurt, the radio with tonight's forecast, and the two
// ways a season ends. Pure: it reads the season and returns words. Nothing here
// ever stops the game; the page decides how long a line stays up.

import { MOUNTAIN } from './rules.js';
import { stormAfter, weatherAt, raceAt, raceIn, carriesOver, dayPossible } from './season.js';
import { stormWords } from './content.js';
import { CAST, PLACE } from './names.js';

const FOREST = MOUNTAIN.feat.map((f, i) => (f === 'T' ? i : -1)).filter((i) => i >= 0);
const money = (k) => `$${k}k`;
const pick = (list, n) => list[((n % list.length) + list.length) % list.length];
const capital = (text) => text[0].toUpperCase() + text.slice(1);

// how many of the forest's cells are flat in a state
const lostIn = (state) => FOREST.filter((i) => !state.forest[i]).length;
// the same for a state as the season's log keeps it: the apron's cells as a string, 1 where trees stand
const lostInPacked = (packed) => FOREST.filter((i) => packed.forest[i - MOUNTAIN.feat.length + packed.forest.length] !== '1').length;

// Anselm's notebook, one page a dawn in the first season: the long form, and the few
// words he is down to once half of his grandfather's forest is gone.
const NOTEBOOK = {
  1: [`${CAST.patroller}. ${capital(PLACE.peak)} is yours now. Never the top first. Ask me how I know.`, 'Never the top first.'],
  2: ['The red goes at noon whether you like it or not. Don’t fight it. Starve it.', 'Starve the red.'],
  3: ['The radio is right more often than I was. Read tonight before you spend today.', 'Read tonight first.'],
  4: ['From here the mountain remembers what you did to it yesterday.', 'It remembers.'],
  5: ['A quiet slope is not a safe one. Count what the wind will bring.', 'Count the wind.'],
  6: [`My grandfather planted ${PLACE.forest}. It has stopped more than I ever did.`, 'Mind the trees.'],
  7: ['Two storms at once. Decide what you can live without.', 'Two storms.'],
  8: [`${CAST.owner} wants her race. Nobody has asked the mountain.`, 'The race.'],
  9: ['One day of work can be aimed at one run. Two days is better.', 'Aim it.'],
  10: ['Race day. People will stand where the Horn drains. Remember that.', 'Race day.'],
  11: ['All twenty cells at once. I saw it twice in forty winters. Choose what to lose.', 'Choose.'],
  12: ['The thaw. Everything you left up there comes down. After today the page is yours.', 'The thaw.'],
};

// The page shown as a dawn comes up, or null. `S` is the season at that dawn.
export function dawnNote(S) {
  if (S.practice) return null;
  const lost = lostIn(S.start);
  if (S.spec.id !== 0) {
    // a winter by its seed has no teacher: one line on its first morning
    return S.dawn === 1 ? { who: 'mentor', text: `Seed ${S.spec.id}. A winter I never saw. Read it yourself.`, short: false } : null;
  }
  // the morning after the trees went, he has little to say
  const before = S.log.length ? lostInPacked(S.log[S.log.length - 1].start) : 0;
  if (lost > before) return { who: 'mentor', text: lost >= FOREST.length ? 'The trees are gone.' : `Half of ${PLACE.forest}.`, short: true };
  const page = NOTEBOOK[S.dawn];
  if (!page) return null;
  return { who: 'mentor', text: page[lost > 0 ? 1 : 0], short: lost > 0 };
}

// What is said as night falls on a day: Ines on the takings, Tobi if the lift is down,
// the radio with what is coming. `S` is the season with its Noon pressed (S.day set).
export function eveningLines(S) {
  const lines = [];
  if (S.practice || !S.day || S.state.lodgeHit) return lines;
  const d = S.dawn;
  const day = S.day;
  const possible = dayPossible(S);
  const s = S.state;
  const hitToday = s.towerDown > 0 && !S.start.towerDown;
  // Ines: pleased or pointed
  let ines;
  if (raceAt(S)) {
    ines = day.open.includes('k') ? `${money(day.income)}, and they loved the race. I told you.` : 'I sold tickets to a race nobody could ski.';
  } else if (hitToday) {
    ines = 'No lift, no skiers. Two days of nothing.';
  } else if (s.towerDown > 0) {
    ines = 'Another day with the car park empty.';
  } else if (day.income >= possible) {
    ines = pick([`${money(day.income)}. Every run open. Do that again.`, `A full day. ${money(day.income)} in the till.`, `${money(day.income)}. The bank can wait a little longer.`], d);
  } else if (day.income === 0) {
    ines = pick(['Nothing in the till today.', 'Every run shut. I counted the cars: none.'], d);
  } else if (day.income >= possible * 0.6) {
    ines = pick([`${money(day.income)}. Not a full day, but a day.`, `${money(day.income)}. I’ll take it.`], d);
  } else {
    ines = pick([`${money(day.income)}. The bank will ask about the rest.`, `Only ${money(day.income)}. I hoped for more.`], d);
  }
  lines.push({ who: 'owner', text: ines });
  if (hitToday) lines.push({ who: 'liftman', text: 'Tower two is lying in the snow. Two days, if nothing buries it again.' });
  else if (s.towerDown === 1) lines.push({ who: 'liftman', text: 'She runs again in the morning. Be kind to her.' });
  // the radio: tonight, and tomorrow if it matters
  if (carriesOver(S)) {
    const storm = stormAfter(S);
    let radio = storm === 'A' ? 'The big one tonight: snow on every slope.' : storm ? `Tonight: ${stormWords(storm)}.` : 'A clear night.';
    if (weatherAt(S, d + 1) === 'thaw') radio += ' Tomorrow, the thaw.';
    else if (raceIn(S, d + 1) === 0) radio += ' Tomorrow is race day.';
    lines.push({ who: 'radio', text: radio });
  }
  return lines;
}

// How the season ends. `sum` is the season's summary and `medal` its medal ('gold',
// 'silver', 'bronze' or 'none'). Returns { kept, lines, sign }: when the lodge stands,
// the last page of the notebook is blank and `sign` is the name that goes on it.
export function ending(sum, medal) {
  if (!sum.lodgeStands) {
    return {
      kept: false,
      sign: '',
      lines: [
        { who: 'mentor', text: `The notebook stops at Dawn ${sum.lostAt}.` },
        { who: 'owner', text: 'Nobody was inside. We rebuild in the summer. Come back.' },
      ],
    };
  }
  const ines = {
    gold: `The best winter the ${PLACE.resort} has had. Same again next year?`,
    silver: 'A good winter. The bank has gone quiet.',
    bronze: 'We are still here. That is not nothing.',
    none: 'The lodge stands. The bank is less sure.',
  }[medal] || '';
  return {
    kept: true,
    sign: CAST.patroller,
    lines: [
      { who: 'mentor', text: 'The last page is blank. It is yours to sign.' },
      { who: 'owner', text: ines },
    ],
  };
}

// who is speaking, for the page: a name and the look of the line
export function speaker(who) {
  return {
    mentor: { name: `${CAST.mentor}’s notebook`, kind: 'notebook' },
    owner: { name: CAST.owner, kind: 'owner' },
    liftman: { name: CAST.liftman, kind: 'radio' },
    radio: { name: CAST.radio, kind: 'radio' },
  }[who];
}

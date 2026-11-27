// Semantic caption grouping: expected chunkings for sentences that exercise every rule.
import {describe, expect, it} from 'vitest';
import {buildChunks, chunkText, linesOf, semanticChunks} from '../../src/captions';
import {beat, config, scenesOf} from './fixtures';

const chunk = (sentence: string, short = true, opts = {}) => buildChunks(scenesOf(beat(sentence, opts)), config(short)).map(chunkText);

// [format, sentence, expected chunks]. "/" in a sentence is a spoken pause, not a word.
const CASES: [('short' | 'long'), string, string[]][] = [
  // never end on an article, preposition, conjunction, auxiliary or possessive
  ['short', 'A clock drops into the middle of the room.', ['A clock drops', 'into the middle', 'of the room.']],
  ['short', 'This is the part where everything changes.', ['This is the part', 'where everything changes.']],
  ['short', 'Your stomach growls because the muscles squeeze an empty space.', ['Your stomach growls', 'because the muscles squeeze', 'an empty space.']],
  ['short', 'The cat\'s tail twitched before it jumped onto the table.', ['The cat\'s tail twitched', 'before it jumped', 'onto the table.']],
  ['short', 'The signal travels from your toe to your brain in a split second.', ['The signal travels', 'from your toe', 'to your brain', 'in a split second.']],
  ['short', 'They were going to wake up early.', ['They were going', 'to wake up early.']],
  // a number with its unit, a range, a counted unit
  ['short', 'Your body makes about two liters of saliva every day.', ['Your body makes', 'about two liters', 'of saliva every day.']],
  ['short', 'Most people sleep for about eight hours a night.', ['Most people sleep', 'for about eight hours', 'a night.']],
  ['short', 'The brain uses twenty percent of the energy you burn.', ['The brain uses twenty percent', 'of the energy you burn.']],
  ['short', 'Bacteria double every twenty minutes in warm milk.', ['Bacteria double', 'every twenty minutes', 'in warm milk.']],
  ['short', 'Your eyes blink about fifteen times every minute.', ['Your eyes blink', 'about fifteen times', 'every minute.']],
  ['short', 'It takes three to five days for a cut to close.', ['It takes three to five days', 'for a cut', 'to close.']],
  ['short', 'The pH drops to roughly five and a half on the scale.', ['The pH drops', 'to roughly five and a half', 'on the scale.']],
  ['long', 'The heart pumps about five liters of blood every minute through the whole body.', ['The heart pumps about five liters', 'of blood every minute', 'through the whole body.']],
  // a verb with its particle or its short object
  ['short', 'She picked it up and walked out of the kitchen.', ['She picked it up', 'and walked out', 'of the kitchen.']],
  ['short', 'A tag swings in under it.', ['A tag swings in', 'under it.']],
  ['short', 'The light turns off when the door closes behind you.', ['The light turns off', 'when the door closes', 'behind you.']],
  ['short', 'If you hold your breath, the carbon dioxide builds up fast.', ['If you hold your breath,', 'the carbon dioxide builds up fast.']],
  // a name stays together
  ['short', 'Marie Curie won the prize twice in her lifetime.', ['Marie Curie won', 'the prize twice', 'in her lifetime.']],
  ['short', 'New York has more than eight million people.', ['New York', 'has more than eight million people.']],
  // clause boundaries and punctuation
  ['short', 'When the sun sets, the sky turns orange and then a deep purple.', ['When the sun sets,', 'the sky turns orange', 'and then a deep purple.']],
  ['short', 'Nobody knows exactly why we yawn, but there are clues.', ['Nobody knows exactly why we yawn,', 'but there are clues.']],
  ['short', 'So the next time you shiver, thank your muscles.', ['So the next time you shiver,', 'thank your muscles.']],
  ['long', 'The tiny hairs in your ear bend, and that bending becomes a signal your brain can read.', ['The tiny hairs in your ear bend,', 'and that bending becomes', 'a signal your brain can read.']],
  ['short', 'Plants turn sunlight into sugar and give us oxygen in return.', ['Plants turn sunlight', 'into sugar', 'and give us oxygen in return.']],
  // real pauses, and one-word chunks only as an emphasis
  ['short', 'The ice cracks / and the whole lake / sings.', ['The ice cracks', 'and the whole lake', 'sings.']],
  ['short', 'Wait. / Stop! / Listen to the tiny sound inside the shell.', ['Wait.', 'Stop!', 'Listen to the tiny sound', 'inside the shell.']],
  ['short', 'This one is vertical.', ['This one is vertical.']],
  ['long', 'Every frame here is drawn in code.', ['Every frame here is drawn in code.']],
];

describe('semantic grouping: expected chunks', () => {
  it.each(CASES)('%s: %s', (fmt, sentence, want) => {
    expect(chunk(sentence, fmt === 'short')).toEqual(want);
  });

  it('has at least 25 sentences', () => expect(CASES.length).toBeGreaterThanOrEqual(25));
});

describe('semantic grouping: rules', () => {
  it('reads punctuation from the beat text when the timeline words have none', () => {
    const b = beat('Twelve people tried it for three weeks. On purpose.', {bareWords: true});
    expect(b.words.map((w) => w.w)).not.toContain('weeks.');
    const got = buildChunks(scenesOf(b), config(true)).map(chunkText);
    expect(got).toContain('On purpose');
    expect(got.every((c) => !/weeks On/.test(c))).toBe(true);
  });

  it('breaks at a real pause even mid-phrase when the phrase is long', () => {
    expect(chunk('We waited / for the kettle to boil.')[0]).toBe('We waited');
  });

  it('keeps a lone word only when it is an emphasis', () => {
    // no pause around "really": it is not an emphasis, so it does not stand alone
    expect(chunk('It is really cold here.').some((c) => c.split(' ').length === 1)).toBe(false);
    expect(chunk('The lid lifts, / NOTHING / happens at all.')).toEqual(['The lid lifts,', 'NOTHING', 'happens at all.']);
    // framed by long pauses on both sides, a plain word is an emphasis too
    expect(chunk('The lid lifts / nothing / happens at all.')).toContain('nothing');
  });

  it('chooses an earlier break instead of overflowing the band', () => {
    const cfg = config(true);
    const long = 'Extraordinarily complicated biochemical mechanisms regulate photosynthesis continuously.';
    const chunks = semanticChunks(scenesOf(beat(long)), cfg);
    for (const c of chunks) {
      if (c.words.length > 1) expect(linesOf(c.words.map((w) => w.w), cfg.wordWidth, cfg.bandWidth).lines).toBeLessThanOrEqual(cfg.semantic.maxLines);
    }
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('a long video fits a chunk on one line of the 1600 px band', () => {
    const cfg = config(false);
    const chunks = semanticChunks(scenesOf(beat('The tiny hairs in your ear bend, and that bending becomes a signal your brain can read and remember for later.')), cfg);
    for (const c of chunks) expect(linesOf(c.words.map((w) => w.w), cfg.wordWidth, cfg.bandWidth).lines).toBe(1);
  });

  it('beats are hard breaks', () => {
    const got = buildChunks(scenesOf(beat('It is'), beat('the end.', {t0: 1})), config(true)).map(chunkText);
    expect(got).toEqual(['It is', 'the end.']);
  });

  it('takes another language from the theme tokens (lists replace the English ones)', () => {
    // Spanish: "de" and "la" are function words there, not in English
    const es = {words: {articles: ['el', 'la', 'los', 'las', 'un', 'una'], prepositions: ['de', 'en', 'a', 'con', 'por', 'para'], conjunctions: ['y', 'o', 'pero', 'porque', 'que'], auxiliaries: ['es', 'son', 'ha', 'han'], possessives: ['su', 'sus', 'mi'], modifiers: ['muy', 'no'], subjects: [], clauseStarts: ['y', 'pero', 'porque'], particles: [], objects: ['lo', 'la'], units: ['minutos', 'horas', 'litros'], numbers: ['dos', 'tres', 'cinco']}};
    const cfg = config(true, 'semantic', es);
    const got = buildChunks(scenesOf(beat('El corazón bombea cinco litros de sangre en cada minuto.')), cfg).map(chunkText);
    for (const c of got.slice(0, -1)) expect(['de', 'en', 'el', 'cada', 'cinco']).not.toContain(c.split(' ').pop());
    expect(got.join(' | ')).toContain('cinco litros');
  });
});

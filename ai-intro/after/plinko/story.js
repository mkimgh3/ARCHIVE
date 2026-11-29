// Every word the plinko sequence shows, in one place. Scenes read from AF.STORY; change wording here, not in scenes.
// Token ids are made up but plausible (BPE-style numbers); a token's vector is derived from its id (AF.tokVec in
// core.js) so the same word always has the same bumps.
(() => {
'use strict';
const AF = (window.AF = window.AF || {});

// the visitor's question from the ChatGPT screen, cut into tokens (a leading space belongs to the token, as in BPE)
const PROMPT = [
  { t: 'Hey', id: 19182 }, { t: ' Chat', id: 13149 }, { t: ',', id: 11 }, { t: ' how', id: 1268 },
  { t: ' does', id: 1587 }, { t: ' AI', id: 15592 }, { t: ' work', id: 990 }, { t: '?', id: 30 },
];

// the word slots along the bottom of the board (the vocabulary). Order is left to right. Every word any scene needs
// to land on is here; the rest are filler so that an untrained board lands on nonsense.
const SLOTS = ['river', 'It', 'glass', 'the', 'seven', 'guesses', 'blue', 'next', 'under', 'word', 'open', 'from', 'predicts', 'text', 'patterns', '.'];

// s1: untrained, the balls land wherever physics takes them: whatever slots they hit is the "answer" (no plan)
// s3: trained, the same 8 tokens fall and land on a natural sentence
// s1's landings are planned onto these slots so the "random" answer is the same every run (and s2 can pick up from it)
const GIBBERISH = ['glass', 'seven', 'the', 'under', 'river', '.', 'blue', 'open'];
const ANSWER = ['It', 'guesses', 'the', 'next', 'word', 'from', 'text', '.'];

// s4 reasoning: each pass is written after the prompt. Pass 1 grey (a draft), later passes lit, changed words green.
const PASSES = [
  ['It', 'guesses', 'the', 'next', 'word', 'from', 'text', '.'],
  ['It', 'predicts', 'the', 'next', 'word', 'from', 'text', '.'],       // "predicts" corrected
  ['It', 'predicts', 'the', 'next', 'word', 'from', 'patterns', '.'],   // "patterns" corrected
];

// s5 agentic: a question the board cannot answer from training alone. Half way down, two tokens are taken out to
// the tool boards at the sides, fall through them, and come back as new balls into the lower half of the main board.
const AGENT = {
  prompt: [
    { t: 'Hey', id: 19182 }, { t: ' Chat', id: 13149 }, { t: ',', id: 11 }, { t: ' what’s', id: 1867 },
    { t: ' the', id: 262 }, { t: ' weather', id: 6193 }, { t: ' today', id: 1909 }, { t: '?', id: 30 },
  ],
  slots: ['It', 'cold', 'is', 'river', '4', 'glass', 'degrees', 'and', 'sunny', 'snowing', 'blue', 'outside', 'open', '.', 'seven', 'rain'],
  answer: ['It', 'is', '4', 'degrees', 'and', 'snowing', 'outside', '.'],
  tools: [
    { side: 'left', name: 'WEB SEARCH', takes: [5], gives: [{ t: '4', id: 19 }] },          // ' weather' → '4'
    { side: 'right', name: 'WEATHER API', takes: [6], gives: [{ t: ' snowing', id: 48419 }] },  // ' today' → 'snowing'
  ],
};

// s6/s7/s8: a conversation. Each turn is a paragraph; every new answer is made by dropping EVERYTHING above it.
const TURNS = [
  { who: 'user', text: 'We are designing a small public library on a tight corner lot. What should we think about first?' },
  { who: 'ai', text: 'Start with daylight and the street. A tall reading room lit from the north, a low base that wraps the corner, and a quiet garden tucked inside.' },
  { who: 'user', text: 'The client also wants a room for kids and a space for evening events.' },
  { who: 'ai', text: 'Put the kids room on the garden at grade, and let the front hall double as an event room at night, so the library stays part of the street after dark.' },
  { who: 'user', text: 'Will the garden still get sun if the reading room is that tall?' },
  { who: 'ai', text: 'Yes, if the tall volume sits on the north edge. The garden faces south, and the reading room takes its light from skylights instead.' },
  { who: 'user', text: 'Make the base brick to match the neighbours.' },
  { who: 'ai', text: 'A brick base with deep window reveals will sit well on the street. Above it, a lighter skin keeps the reading room from feeling heavy.' },
  { who: 'user', text: 'What about the budget? It is tight.' },
  { who: 'ai', text: 'Keep the structure simple and repetitive, spend on the reading room and the garden wall, and use plain, durable finishes everywhere else.' },
  { who: 'user', text: 'Can we fit a small cafe?' },
  { who: 'ai', text: 'A cafe can share the front hall: a counter by the entrance, tables that spill into the garden in summer.' },
];

// s7 compaction: the pieces kept (about a quarter), as exact substrings of TURNS[i].text, and the compact context
// they collapse into
const KEEP = [
  [0, 'small public library'], [0, 'tight corner lot'],
  [1, 'tall reading room lit from the north'], [1, 'low base that wraps the corner'], [1, 'garden'],
  [3, 'kids room on the garden at grade'], [3, 'event room at night'],
  [5, 'garden faces south'], [5, 'skylights'],
  [7, 'brick base'], [7, 'lighter skin'],
  [9, 'structure simple'], [11, 'cafe can share the front hall'],
];
const COMPACT = 'Small public library, tight corner lot. Tall north-lit reading room, skylights; low brick base wraps the corner, lighter skin above. South-facing garden; kids room on it at grade. Front hall: events at night, cafe by day. Simple structure, tight budget.';

// s8 fatigue: as the field converges, answers start to repeat themselves
const FATIGUE = {
  ask: 'Any other ideas for the facade?',
  answers: [
    'A brick base with deep reveals, and a lighter skin above the reading room.',
    'A brick base, deep reveals, a lighter skin above. The brick base matches the street.',
    'Brick base. Deep reveals. Brick base, lighter skin, brick base, brick base.',
  ],
  file: 'library-notes.md',
  md: ['# Library notes', '- small public library, tight corner lot', '- tall north-lit reading room, skylights', '- brick base, lighter skin above', '- south garden, kids room at grade', '- front hall: events at night, cafe by day', '- simple structure, tight budget'],
};

// s2 training: walls of ordinary text that rain down as tokens (original filler, many voices and subjects)
const TRAIN = [
  'The river was high that spring, and the old bridge groaned every time a truck went over it.',
  'To make bread, mix flour, water, salt and yeast, then let the dough rest until it doubles in size.',
  'She opened the window and the whole street came in: buses, gulls, someone practising the trumpet.',
  'In 1969 two people walked on the moon while millions watched on small grey screens at home.',
  'The function returns the index of the first match, or minus one if nothing is found.',
  'Light travels about three hundred thousand kilometres every second.',
  'He said he would call back after lunch, but the phone stayed quiet all afternoon.',
  'A good stair has risers no higher than eighteen centimetres and treads wide enough for a whole foot.',
  'Dear team, thank you all for the extra hours this week; the drawings went out on time.',
  'The cat watched the snow fall past the window and did not move for an hour.',
  'Prices rose again in March, led by food and rent, while wages barely moved.',
  'Once upon a time there was a lighthouse keeper who had never seen the sea in daylight.',
  'Concrete gains most of its strength in the first twenty eight days after it is poured.',
  'The meeting is moved to Thursday at ten; please bring the updated plans.',
  'Mountains make their own weather, and the clouds pile up on the windward side.',
  'I think, therefore I am, wrote a philosopher who was tired of doubting everything.',
];

// the main board every story scene uses (keep scenes consistent): a coarser lattice than the engine default so tokens
// are big enough to read on a phone
const BOARD = { cols: 16, rows: 19, flapLen: 0.22, tokenK: 0.25, ext: 12 };   // ext: the endless field past each side
// the sentence line above the board (prompt + answers), shared so it never jumps between scenes:
// S.line({ x: 0, y: B.top + LINE.dy, size: LINE.size, maxW: LINE.maxW, align: 'left', valign: 'bottom' }) — grows upward
const LINE = { dy: 2.3, size: 0.5, maxW: 9.6 };
// the standard whole-board view (board + line above it), as a camera target for a board B:
// { x: 0, y: (B.bottom + B.top + 3.4) / 2, w: 11, h: B.H + 4.4 }

// filler vocabulary for the slots of the endless field past the board's sides (the vocabulary is bigger than the screen);
// no word here may also be a slot label in any scene (s1–s3 SLOTS, s5 AGENT.slots, s6–s8 conversation slots)
const FILLER = ['stone', 'begin', 'north', 'quiet', 'above', 'line', 'every', 'small', 'after', 'frame', 'paper', 'again', 'tower', 'near', 'still', 'floor', 'other', 'wood', 'early', 'first', 'water', 'edge', 'think', 'city', 'between', 'draw', 'wall', 'long', 'new', 'steel', 'place', 'time', 'roof', 'old', 'model', 'door', 'three', 'shape', 'front', 'south', 'layer', 'core', 'most', 'window', 'level', 'never', 'stair', 'plan', 'through', 'corner', 'height', 'cloud', 'music', 'green', 'slow', 'bridge', 'salt'];

AF.STORY = { BOARD, LINE, FILLER, PROMPT, SLOTS, GIBBERISH, ANSWER, PASSES, AGENT, TURNS, KEEP, COMPACT, FATIGUE, TRAIN };
})();

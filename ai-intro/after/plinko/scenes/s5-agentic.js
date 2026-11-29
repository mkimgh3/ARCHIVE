// s5 agentic: the model calls tools mid-thought. From s4's end the lower boards fall away and the camera returns to
// board 1; a new question is written ("what's the weather today?") and the slots flip to a new vocabulary. Two small
// boards slide in at the sides (WEB SEARCH, WEATHER API), linked to the main board by glowing chutes. The question's
// tokens drop; two of them are caught half way down by an arm, carried up to a side board, fall through it, come out
// as new tokens ("4", " snowing") and are fed back into the lower half of the main board. The answer is written after
// the question; the words that came from the tools in cyan.
(() => {
'use strict';
const AF = window.AF, U = AF.util, ST = AF.STORY;
AF.ends = AF.ends || {};

/*@@S45@@*/
const H = AF.S45, { clamp, lerp, ease, TAU } = U;

// ===== copy and styles s5 adds (story.js has the words; this is only how tool words look) =====
const TOOL_COL = '#7fd8ff';                                   // tool-sourced words, tool tokens, chutes (green stays for corrections)
AF.STYLE.tool = AF.STYLE.tool || { color: TOOL_COL, glow: 0.55 };
const TOKEN_TINT = '#a9e6ff';

// ===== layout =====
const A = ST.AGENT;
const SIDE_X = 7.9;                     // side boards' centres (±)
const FUNNEL = (u) => (u >= 0 ? 1 : -1) * (0.5 + 0.06 * Math.abs(u));   // every flap leans toward the middle
const SIDE = { scale: 0.4, cols: 6, rows: 4, slots: 3, topPad: 1.2, slotH: 1.4, flapLen: 0.22, tokenK: 0.25, field: FUNNEL, labels: false, tension: 0.55 };
// which prompt token lands on which answer word (tool tokens: their gives land on their own word). Chosen so every
// planned fall on the trained field is found quickly (measured over all pairings)
const LAND = { 0: 'degrees', 1: 'It', 2: 'is', 3: '.', 4: 'outside', 7: 'and' };
const SPAWN_X = [-3.1, -1.7, -0.5, 0.7, 1.9, -2.3, 2.3, 3.2];   // fixed (never from text widths: plans must not depend on fonts)
const T = { fade: 0.3, cam1: 0.5, clear: 1.25, flip: 1.9, ask: 2.5, tools: 4.3, wide: 4.3, drops: 7.0, gap: 0.62, tool1: 10.4, tool2: 17.4, last: 20.4, final: 0, glow: 0 };

AF.scene({
  id: 's5', title: 'Agents', sec: 40, order: 5,
  enter(S) {
  },
});
})();

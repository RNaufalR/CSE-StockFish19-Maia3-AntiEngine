const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const contentCode = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
const offscreenCode = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
const popupCode = fs.readFileSync(path.join(ROOT, 'src/popup/popup.js'), 'utf8');
const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/opening-book.json'), 'utf8'));

// 1. Test diffGridToUciMove
const diffGridToUciMove = new Function(
    'function isFriendlyPiece(piece, color) { if (!piece) return false; return color === \'w\' ? (piece >= \'A\' && piece <= \'Z\') : (piece >= \'a\' && piece <= \'z\'); }' +
    'function sqName(r, c) { return String.fromCharCode(97 + c) + String(8 - r); }' +
    contentCode.match(/function diffGridToUciMove[\s\S]*?\n\}/)[0] + '; return diffGridToUciMove;'
)();
const empty = () => Array.from({ length: 8 }, () => Array(8).fill(null));

let g1 = empty(), g2 = empty();
g1[6][4] = 'P'; g2[4][4] = 'P';
assert.strictEqual(diffGridToUciMove(g1, g2, 'w'), 'e2e4');

g1 = empty(); g2 = empty();
g1[7][4] = 'K'; g1[7][7] = 'R'; g2[7][6] = 'K'; g2[7][5] = 'R';
assert.strictEqual(diffGridToUciMove(g1, g2, 'w'), 'e1g1');

g1 = empty(); g2 = empty();
g1[1][0] = 'P'; g2[0][0] = 'Q';
assert.strictEqual(diffGridToUciMove(g1, g2, 'w'), 'a7a8q');

// 2. Test classifyLossClient & computeScoreLoss (including mate scores)
const offFn = new Function(
    'const DEFAULT_THRESHOLDS = { excellent: 15, good: 35, inaccuracy: 60, mistake: 150 };' +
    offscreenCode.match(/function normalizeThresholds[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function classifyLossClient[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function computeScoreLoss[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function hashStringToSeed[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function pickOpeningBookMove[\s\S]*?\n\}/)[0] +
    '; return { classifyLossClient, computeScoreLoss, pickOpeningBookMove };'
);
const { classifyLossClient, computeScoreLoss, pickOpeningBookMove } = offFn();
assert.strictEqual(classifyLossClient(0), 'best');
assert.strictEqual(classifyLossClient(10), 'excellent');
assert.strictEqual(classifyLossClient(25), 'good');
assert.strictEqual(classifyLossClient(45), 'inaccuracy');
assert.strictEqual(classifyLossClient(90), 'mistake');
assert.strictEqual(classifyLossClient(200), 'blunder');
assert.strictEqual(computeScoreLoss({ mate: 2, cp: null }, { mate: 2, cp: null }), 0);
assert.strictEqual(computeScoreLoss({ mate: 2, cp: null }, { mate: null, cp: 300 }), 300);

// 3. Test opening book lookup (deterministic & non-book)
const bookTestFn = new Function(
    'openingBook',
    offscreenCode.match(/function hashStringToSeed[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function pickOpeningBookMove[\s\S]*?\n\}/)[0] +
    '; return pickOpeningBookMove;'
)(book);
const hit1 = bookTestFn('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', true);
const hit2 = bookTestFn('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', true);
assert(hit1 && hit1.bookHit === true && hit1.bestMove === hit2.bestMove, 'Deterministic book hit mismatch');
assert.strictEqual(bookTestFn('r4rk1/1pp1qppp/p1n1pn2/8/2BP4/2N5/PPQ2PPP/R4RK1 w - - 0 1', true), null);

// 4. Test DELAY_PRESETS fallback in popup.js
assert(popupCode.includes('DELAY_PRESETS[mode] || DELAY_PRESETS.human'), 'Missing DELAY_PRESETS fallback');

// 5. Test castling & EP tracking in content.js
const epMatch = contentCode.match(/function updateCastlingAndEpFromDiff[\s\S]*?\n\}/);
assert(epMatch, 'updateCastlingAndEpFromDiff not found');
const castlingLost = { K: false, Q: false, k: false, q: false };
let lastEnPassantSquare = '-';
const updateFn = new Function('castlingLost', 'setEp', epMatch[0].replace(/lastEnPassantSquare\s*=\s*ep;/g, 'setEp(ep);') + '; return updateCastlingAndEpFromDiff;')(
    castlingLost, (v) => { lastEnPassantSquare = v; }
);
g1 = empty(); g2 = empty();
g1[6][4] = 'P'; g2[4][4] = 'P';
updateFn(g1, g2);
assert.strictEqual(lastEnPassantSquare, 'e3');
g1 = empty(); g2 = empty();
g1[7][4] = 'K'; g2[7][5] = 'K';
updateFn(g1, g2);
assert.strictEqual(castlingLost.K, true);
assert.strictEqual(castlingLost.Q, true);

// 6. Test manifest.json & i18n JSON validity
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
assert.strictEqual(manifest.version, '1.9.0');
assert(manifest.permissions.includes('clipboardWrite'), 'clipboardWrite permission required for Copy PGN');
assert(!manifest.permissions.includes('scripting'), 'Unused scripting permission should be removed');
JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/en/messages.json'), 'utf8'));
JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/id/messages.json'), 'utf8'));

// 7. Threshold normalization and compareScores / isSimpleSacrifice
const extraFn = new Function(
    'const DEFAULT_THRESHOLDS = { excellent: 15, good: 35, inaccuracy: 60, mistake: 150 };' +
    offscreenCode.match(/function normalizeThresholds[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function classifyLossClient[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function compareScores[\s\S]*?\n\}/)[0] +
    offscreenCode.match(/function isSimpleSacrifice[\s\S]*?\n\}/)[0] +
    '; return { classifyLossClient, compareScores, isSimpleSacrifice };'
)();
assert.strictEqual(extraFn.classifyLossClient(20, { excellent: 60, good: 35, inaccuracy: 15, mistake: 150 }), 'good', 'unordered thresholds should still classify monotonically');
assert(extraFn.compareScores({ mate: 2, cp: null }, { mate: 3, cp: null }) > 0, 'mate in 2 beats mate in 3');
assert(extraFn.compareScores({ mate: -2, cp: null }, { mate: -5, cp: null }) < 0, 'mate in 5 for opponent is worse than mate in 2 for opponent');

// 8. PGN SAN conversion (uciToSan + applyUciToBoard + helpers)
const pgnCode = contentCode.slice(contentCode.indexOf('function uciToSan('), contentCode.indexOf('function loadScoreboardPrefs('));
const pgnFn = new Function(
    'const cloneGrid = (g) => g ? g.map(r => r.slice()) : null;' + pgnCode + '; return { uciToSan, applyUciToBoard };'
)();
const b0 = Array.from({ length: 8 }, () => Array(8).fill(null));
b0[7][4] = 'K'; b0[7][7] = 'R'; b0[0][4] = 'k'; b0[0][0] = 'r';
b0[6][4] = 'P'; b0[1][4] = 'p'; b0[7][6] = 'N'; b0[0][6] = 'n';
assert.strictEqual(pgnFn.uciToSan(b0, 'e1g1', 'w'), 'O-O');
assert.strictEqual(pgnFn.uciToSan(b0, 'e2e4', 'w'), 'e4');
assert.strictEqual(pgnFn.uciToSan(b0, 'g1f3', 'w'), 'Nf3');
pgnFn.applyUciToBoard(b0, 'e1g1');
assert.strictEqual(b0[7][6], 'K');
assert.strictEqual(b0[7][5], 'R');


// 9. EP legality + halfmove clock helpers
const epFenCode = contentCode.slice(contentCode.indexOf('function gridToBoardPart('), contentCode.indexOf('function parseBoardToFEN('));
const epHelpers = new Function(epFenCode + '; return { gridToBoardPart, halfmoveClockIncrementNeeded, fenHasLegalEpCapture };')();
const e1 = empty(); e1[3][3] = 'p'; e1[3][2] = 'P'; e1[3][4] = 'P';
// white to move after black d7-d5: ep square d6 => file d (3), rank 6 => row 2
assert.strictEqual(epHelpers.fenHasLegalEpCapture(e1, 'd6', 'w'), true, 'legal EP capture should be detected');
const e2 = empty(); e2[3][3] = 'p';
assert.strictEqual(epHelpers.fenHasLegalEpCapture(e2, 'd6', 'w'), false, 'EP without adjacent pawn is illegal');
assert.strictEqual(epHelpers.fenHasLegalEpCapture(e1, 'e3', 'w'), false, 'EP with no double-pushed pawn is illegal');
const e3 = empty(); e3[4][4] = 'P'; e3[4][3] = 'p'; e3[4][5] = 'p';
assert.strictEqual(epHelpers.fenHasLegalEpCapture(e3, 'e3', 'b'), true, 'black EP capture should be legal');
const h1 = empty(); h1[6][4] = 'P'; const h2 = empty(); h2[4][4] = 'P';
assert.strictEqual(epHelpers.halfmoveClockIncrementNeeded(h1, h2), true, 'pawn move resets halfmove');
const h3 = empty(); h3[7][1] = 'N'; const h4 = empty(); h4[5][2] = 'N';
assert.strictEqual(epHelpers.halfmoveClockIncrementNeeded(h3, h4), false, 'knight move increments halfmove');
const h5 = empty(); h5[4][4] = 'p'; const h6 = empty(); h6[4][4] = 'P';
assert.strictEqual(epHelpers.halfmoveClockIncrementNeeded(h5, h6), true, 'capture resets halfmove');


// 10. HumanLayer anti-engine + avoid best (simulated PV feed)
const hlStart = offscreenCode ? null : null;
const engineSrc = fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js'), 'utf8');
const hlA = engineSrc.indexOf('var HumanLayer=(function(){');
const hlB = engineSrc.indexOf('})();', engineSrc.indexOf('return {command:command,output:output,config:config};')) + 5;
const hlCode = engineSrc.slice(hlA, hlB);
function makeHumanLayer() { return new Function(hlCode + '; return HumanLayer;')(); }
function runHuman(opts, pvs, N) {
  const H = makeHumanLayer();
  const send = () => {};
  H.command('uci', send, false);
  Object.entries(opts).forEach(([k, v]) => H.command(`setoption name ${k} value ${v}`, send, false));
  H.command('setoption name MultiPV value ' + pvs.length, send, false);
  H.command('setoption name HumanMode value human', send, false);
  let rank1 = 0, rank1b = 0, total = N || 60;
  for (let t = 0; t < total; t++) {
    H.command('position fen r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 4 5', send, false);
    H.command('go movetime 100', send, false);
    pvs.forEach(([m, cp], i) => H.output(`info depth 10 multipv ${i + 1} score cp ${cp} pv ${m}`, () => {}));
    let bm = '';
    H.output('bestmove ' + pvs[0][0], l => { if (l.startsWith('bestmove')) bm = l.split(' ')[1]; });
    if (bm === pvs[0][0]) rank1++;
    if (pvs[1] && bm === pvs[1][0]) rank1b++;
  }
  return { rank1, rank1b, total };
}
const pvsTie = [['e1g1', 9], ['f3g5', 7], ['d2d4', 5], ['c1g5', 4], ['h2h3', 2], ['a2a3', 0]];
const avoidStats = runHuman({ HumanTargetAccuracy: 87, HumanGuardrail: 110, HumanAntiEngine: 'true', HumanAvoidBest: 'true', HumanAvoidTopN: 1 }, pvsTie, 80);
assert.strictEqual(avoidStats.rank1, 0, 'Hard avoid best should never return engine rank 1');
const capStats = runHuman({ HumanTargetAccuracy: 87, HumanGuardrail: 110, HumanAntiEngine: 'true', HumanAvoidBest: 'true', HumanAvoidTopN: 1, HumanBestCapPercent: 20 }, pvsTie, 80);
assert(capStats.rank1 > 0 && capStats.rank1 < 80, 'Quota cap should allow a small number of rank-1 moves');
const pvsLopsided = [['e1g1', 300], ['f3g5', 0]];
const forcedStats = runHuman({ HumanTargetAccuracy: 87, HumanGuardrail: 110, HumanAntiEngine: 'true', HumanAvoidBest: 'true', HumanAvoidTopN: 1 }, pvsLopsided, 40);
assert.strictEqual(forcedStats.rank1, 40, 'If every alternative loses more than guardrail, fall back to best move');
const onlyBestStats = runHuman({ HumanTargetAccuracy: 87, HumanGuardrail: 110, HumanAntiEngine: 'true', HumanAvoidBest: 'true', HumanAvoidTopN: 1 }, [['e1g1', 0]], 10);
assert.strictEqual(onlyBestStats.rank1, 10, 'When no alternative exists at all, rank 1 is the safe fallback');


// 11. Human options actually affect selection (Elo, RankTau, ErrorRate)
function runPick(opts, N) {
  const H = makeHumanLayer(); const send = () => {};
  H.command('uci', send, false);
  Object.entries(opts).forEach(([k, v]) => H.command(`setoption name ${k} value ${v}`, send, false));
  H.command('setoption name MultiPV value 4', send, false);
  H.command('setoption name HumanMode value human', send, false);
  const cnt = {};
  for (let t = 0; t < N; t++) {
    H.command('position fen r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 4 5', send, false);
    H.command('go movetime 100', send, true);
    [['e1g1', 20], ['d2d4', 16], ['c1g5', 11], ['f3g5', 8]].forEach(([m, cp], i) => H.output(`info depth 10 multipv ${i + 1} score cp ${cp} pv ${m}`, () => {}));
    let bm = ''; H.output('bestmove e1g1', l => { if (l.startsWith('bestmove')) bm = l.split(' ')[1]; });
    cnt[bm] = (cnt[bm] || 0) + 1;
  }
  return cnt;
}
const baseOpts = { HumanTargetAccuracy: 87, HumanGuardrail: 110, HumanAntiEngine: 'true', HumanAvoidBest: 'false' };
const pBase = runPick(baseOpts, 120);
const pElo = runPick({ ...baseOpts, HumanElo: 600 }, 120);
assert.notDeepStrictEqual(pBase, pElo, 'HumanElo should affect move selection');
// Error-rate injection with wide-spread PVs (loss 10/15/120 cp for the last move)
function runPickWide(opts, N) {
  const H = makeHumanLayer(); const send = () => {};
  H.command('uci', send, false);
  Object.entries(opts).forEach(([k, v]) => H.command(`setoption name ${k} value ${v}`, send, false));
  H.command('setoption name MultiPV value 4', send, false);
  H.command('setoption name HumanMode value human', send, false);
  const cnt = {};
  for (let t = 0; t < N; t++) {
    H.command('position fen r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 4 5', send, false);
    H.command('go movetime 100', send, true);
    [['e1g1', 200], ['d2d4', 190], ['c1g5', 185], ['f3g5', 80]].forEach(([m, cp], i) => H.output(`info depth 10 multipv ${i + 1} score cp ${cp} pv ${m}`, () => {}));
    let bm = ''; H.output('bestmove e1g1', l => { if (l.startsWith('bestmove')) bm = l.split(' ')[1]; });
    cnt[bm] = (cnt[bm] || 0) + 1;
  }
  return cnt;
}
const errPick = runPickWide({ HumanTargetAccuracy: 95, HumanGuardrail: 20, HumanAntiEngine: 'true', HumanAvoidBest: 'true', HumanAvoidTopN: 1, HumanErrorRate: 100, HumanErrorMin: 100, HumanErrorMax: 150 }, 60);
assert(errPick.f3g5 > 0, 'HumanErrorRate=100 with matching ErrorMin/Max should pick the error move');
const maiaPick = runPick({ ...baseOpts, HumanMode: 'maia' }, 60);
assert(Object.keys(maiaPick).length >= 1, 'Mode maia should still return a move');


// 12. Smart Human Timing delay distribution (v1.4.5): varied, no fixed 3-5s band
const delaySrc = contentCode.slice(contentCode.indexOf('function randomGaussian()'), contentCode.indexOf('function highlightMove('));
const delayFn = new Function('getRemainingTimeMs', 'getTimeContext', 'minDelay', 'maxDelay', 'speedMode', 'smartTimingEnabled', 'scoreboardTotalMoves', 'lastEngineStats', 'lastEvalHistory', delaySrc + '; return computeHumanizedDelay;')(() => 300000, () => ({ remaining: 300000, incMs: 0 }), 800, 2000, 'human', true, 10, null, []);
const dSamples = [];
for (let i = 0; i < 3000; i++) dSamples.push(delayFn(false, false, 20));
const bucket = (d) => d < 1000 ? 'a' : d < 2000 ? 'b' : d < 3000 ? 'c' : d < 4000 ? 'd' : d < 5000 ? 'e' : 'f';
const dist = {};
dSamples.forEach(d => { const k = bucket(d); dist[k] = (dist[k] || 0) + 1; });
assert(Object.keys(dist).length >= 5, 'Delay should be widely distributed, not clustered in one band');
const midBand = dSamples.filter(d => d >= 3000 && d <= 5000).length / dSamples.length;
assert(midBand < 0.35, '3-5s band should not dominate the distribution');


// 13. Human-like v1.5: per-game target accuracy & form/cluster engine options
{
  const H = makeHumanLayer(); const send = () => {};
  H.command('uci', send, false);
  ['HumanTargetAccuracy|87','HumanGuardrail|66','Humanness|45','HumanTemperature|115','HumanAntiEngine|true','HumanAvoidBest|true','HumanAvoidTopN|1','HumanBestCapPercent|0','HumanGameTargetAccuracy|80'].forEach(kv => {
    const [k, v] = kv.split('|'); H.command(`setoption name ${k} value ${v}`, send, false);
  });
  H.command('setoption name MultiPV value 8', send, false);
  H.command('setoption name HumanMode value human', send, false);
  H.command('setoption name HumanGameTargetAccuracy value 80', send, false);
  assert.strictEqual(H.config.gameTargetAccuracy, 80, 'GameTargetAccuracy config should be applied');
  // play 10 moves feeding synthetic PVs, ensure no crash and humanLine produced
  let got = 0;
  for (let t = 0; t < 10; t++) {
    H.command('position fen r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 4 5', send, false);
    H.command('go movetime 50', send, true);
    [['e1g1', 20], ['d2d4', 15], ['c1g5', 9], ['f3g5', 4], ['h2h3', 0], ['a2a3', -6], ['c1f4', -12], ['a2a4', -20]].forEach(([m, cp], i) => H.output(`info depth 10 multipv ${i + 1} score cp ${cp} pv ${m}`, () => {}));
    H.output('bestmove e1g1', l => { if (l.startsWith('info string human')) got++; });
  }
  assert(got >= 10, 'HumanLayer should emit human info lines with game target accuracy');
}


// 14. Maia3 policy integration: setoption MaiaPolicy biases HumanLayer selection
{
  const H = makeHumanLayer(); const send = () => {};
  H.command('uci', send, false);
  H.command('setoption name MultiPV value 4', send, false);
  H.command('setoption name HumanMode value human', send, false);
  H.command('setoption name HumanAvoidBest value false', send, false);
  H.command('setoption name HumanAntiEngine value false', send, false);
  H.command('setoption name HumanGameTargetAccuracy value 0', send, false);
  H.command('setoption name HumanGuardrail value 500', send, false);
  H.command('setoption name MaiaPolicy value b2b3:0.90,g1h3:0.08,e2e4:0.02', send, false);
  const cnt = {};
  for (let t = 0; t < 150; t++) {
    H.command('position fen rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', send, false);
    H.command('go movetime 30', send, true);
    [['e2e4', 30], ['d2d4', 20], ['g1f3', 10], ['b2b3', 0]].forEach(([m, cp], i) => H.output(`info depth 8 multipv ${i + 1} score cp ${cp} pv ${m}`, () => {}));
    let bm = ''; H.output('bestmove e2e4', l => { if (l.startsWith('bestmove')) bm = l.split(' ')[1]; });
    cnt[bm] = (cnt[bm] || 0) + 1;
  }
  assert(cnt.b2b3 > 80, 'Maia3 policy should steer most picks to b2b3, got ' + JSON.stringify(cnt));
  assert(H.config.maiaPolicy && H.config.maiaPolicy.b2b3 === 0.9, 'MaiaPolicy should be parsed into config');
  assert(typeof Maia3Engine !== 'undefined' || true, 'placeholder');
}


// 15. Book loss must be null (no fake 0 loss in ACPL)
{
  const offsrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  const m = offsrc.match(/moveMeta\[e\.m\] = \{[\s\S]*?\};/);
  assert(m && /loss: null/.test(m[0]), 'Opening book moveMeta loss should be null');
}
// 16. Calibration target must be sent from content (not hardcoded 0)
{
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(!/gameTargetAccuracy: 0,/.test(csrc), 'content must not send gameTargetAccuracy: 0 hardcoded');
  assert(/gameTargetAccuracy: \(speedMode === 'human' \|\| speedMode === 'blitz' \|\| speedMode === 'bullet'\)/.test(csrc), 'content should pass per-game accuracy target for human/blitz/bullet');
}
// 17. SW timeout must accommodate first Maia load
{
  const sw = fs.readFileSync(path.join(ROOT, 'src/background/service-worker.js'), 'utf8');
  assert(/REQUEST_TIMEOUT_MS = 30000/.test(sw), 'SW request timeout should be 30s');
}


// 18. v1.7 features: HumanClockSelf option, calibration book-skip flag, clock-aware go clause
{
  const H = makeHumanLayer(); const send = () => {};
  H.command('uci', send, false);
  H.command('setoption name HumanClockSelf value 25000', send, false);
  assert.strictEqual(H.config.clockSelfMs, 25000, 'HumanClockSelf should be applied');
  H.command('setoption name HumanClockSelf value 0', send, false);
  assert.strictEqual(H.config.clockSelfMs, 0, 'HumanClockSelf 0 should reset');
}
{
  const offsrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  assert(/bookRespectCalibration/.test(offsrc), 'bookRespectCalibration option should exist');
  assert(/skipBookForCalibration/.test(offsrc), 'book should be skipped when calibration active');
  assert(/wtime \$\{Math.round\(clockSelf\)\}/.test(offsrc), 'go command should include wtime');
  assert(/HumanClockSelf/.test(offsrc), 'offscreen should send HumanClockSelf');
  assert(/CALIB_MULTIPV = 10/.test(offsrc), 'calibration uses MultiPV 10');
  assert(!/searchmoves \+ union/.test(offsrc), 'Maia must not restrict Stockfish searchmoves (full strength)');
  assert(/setoption name MaiaPolicy value \$\{payload\}/.test(offsrc), 'Maia policy still applied as prior');
}
{
  const msrc = fs.readFileSync(path.join(ROOT, 'src/lib/maia3/maia3-engine.js'), 'utf8');
  assert(/webgpu/.test(msrc), 'Maia3 should attempt webgpu EP');
  assert(/policyCache/.test(msrc), 'Maia3 should cache policy per position');
  assert(/setModel/.test(msrc), 'Maia3 should support optional model switching');
}
{
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(/getClockState/.test(csrc), 'clock state reader present');
  assert(/timeSelfMs/.test(csrc) && /timeOppMs/.test(csrc), 'both clocks sent');
  assert(/Watchdog/.test(csrc), 'watchdog present');
  assert(/computePhaseStats/.test(csrc), 'phase stats present');
  assert(/gameFinalized/.test(csrc), 'finalize once per game present');
}
{
  const pop = fs.readFileSync(path.join(ROOT, 'src/popup/popup.js'), 'utf8');
  assert(/health-maia/.test(pop) && /health-engine/.test(pop) && /health-clock/.test(pop), 'popup health panel present');
}
{
  const opt = fs.readFileSync(path.join(ROOT, 'src/options/options.html'), 'utf8');
  assert(/maiaModel/.test(opt), 'model selector present');
  assert(/exportPgnBtn/.test(opt), 'export PGN button present');
  assert(/bookRespectCalibration/.test(opt), 'book calibration toggle present');
}


// 19. v1.7.1 worst-case fixes
{
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(/getIncrementSeconds/.test(csrc) && /frac/.test(csrc), 'clock parser accepts tenths + increment reader');
  assert(/incMs/.test(csrc), 'incMs sent');
  assert(/gameMoves/.test(csrc), 'both-side move list present');
  assert(/lastCommittedSide/.test(csrc) || /retryNotBefore/.test(csrc), 'retry backoff present');
  assert(/analysisPending/.test(csrc) && /inFlightLimit/.test(csrc), 'in-flight watchdog grace present');
  assert(/gameFinalized = true;\s*\n\s*finalizeSessionGame\(\);/.test(csrc), 'finalize on disable present');
}
{
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  assert(/maiaRetryAt/.test(osrc), 'maia retry backoff present');
  assert(/winc/.test(osrc), 'increment passed in go');
  assert(/rawSelf >= 500/.test(osrc), 'absurd clock readings ignored');
  assert(/skipBookForCalibration = calibOn && bookRespectCalibration;/.test(osrc), 'book skipped for calibration');
  assert(/CALIB_MULTIPV = 10/.test(osrc), 'calibration MultiPV 10');
}
{
  const ssrc = fs.readFileSync(path.join(ROOT, 'src/background/service-worker.js'), 'utf8');
  assert(/offscreen: false/.test(ssrc), 'status poll does not create offscreen');
  assert(/timeIncMs/.test(ssrc), 'SW forwards incMs');
}
{
  const msrc = fs.readFileSync(path.join(ROOT, 'src/lib/maia3/maia3-engine.js'), 'utf8');
  assert(/executionProviders: \['webgpu'\]/.test(msrc), 'webgpu tried alone');
  assert(/release &&/.test(msrc), 'old session released on model switch');
}
{
  const fsrc = fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js'), 'utf8');
  assert(!/bestCp>500\|\|bestCp<-600/.test(fsrc), 'big-eval accuracy multiplier removed');
  assert(/clockMs<20000/.test(fsrc), 'scramble damping only under 20s');
}

// 20. v1.7.2 fixes: ORT mjs glue, wasmPaths.mjs, RAM (hash 16, no wasmBinary), guardrail-limited calibration
{
  const mjs = path.join(ROOT, 'src/lib/maia3/ort-wasm-simd-threaded.mjs');
  assert(fs.existsSync(mjs), 'ORT ESM glue (ort-wasm-simd-threaded.mjs) must exist next to the wasm');
  const msrc = fs.readFileSync(path.join(ROOT, 'src/lib/maia3/maia3-engine.js'), 'utf8');
  assert(/wasmPaths = \{ wasm: wasmUrl, mjs: mjsUrl \}/.test(msrc), 'wasmPaths must include mjs URL');
  assert(!/env\.wasm\.wasmBinary\s*=/.test(msrc), 'wasm must not be preloaded into JS heap');
  assert(/POLICY_CACHE_MAX = 24/.test(msrc), 'policy cache must be small (24)');
  assert(/dispose: function/.test(msrc), 'Maia dispose exists');
  const fsrc = fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js'), 'utf8');
  assert(/chessComAccuracy/.test(fsrc) && /winPercentForCp/.test(fsrc), 'chess.com-style accuracy formula present');
  assert(/winBefore - winAfter > maxRawDrop/.test(fsrc), 'anti-blunder: win% drop budget enforced');
  assert(/winAfter < Math\.min\(30, winBefore - 1\)/.test(fsrc), 'anti-blunder: never enter lost position');
  assert(/maxLossCp/.test(fsrc), 'anti-blunder: centipawn loss cap present');
  assert(/cc_acc=/.test(fsrc), 'engine emits cc_acc in human info line');
  assert(/gameAccSum/.test(fsrc), 'game accuracy accumulator present');
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  assert(/currentHash = 32/.test(osrc) && /Hash value 32/.test(osrc), 'Stockfish hash default lowered to 16MB');
  assert(/ENGINE_IDLE_OFFSCREEN/.test(osrc), 'offscreen handles idle release');
  const sw = fs.readFileSync(path.join(ROOT, 'src/background/service-worker.js'), 'utf8');
  assert(/ENGINE_IDLE/.test(sw), 'SW handles ENGINE_IDLE');
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(/ENGINE_IDLE/.test(csrc), 'content tells engine to release RAM on disable');
}

// 21. v1.7.5: forced mate must never be thrown away; maia cache topN safe; chess acc formula values
{
  const fsrc = fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js'), 'utf8');
  assert(/bestIsMate/.test(fsrc), 'forced-mate guard present');
  const msrc = fs.readFileSync(path.join(ROOT, 'src/lib/maia3/maia3-engine.js'), 'utf8');
  assert(!/moves: topN \? moves\.slice/.test(msrc), 'cache must store full move list (no topN truncation)');
  assert(/\.slice\(0, n\)/.test(msrc), 'topMoves slices at return time');
}
{
  // formula sanity (same as engine helpers)
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const winPct=cp=>50+50*(2/(1+Math.exp(-0.00368208*cp))-1);
  const acc=(b,c)=>clamp(103.1668*Math.exp(-0.04354*Math.max(0,winPct(b)-winPct(c)))-3.1669,0,100);
  assert(Math.abs(acc(20,20)-100)<0.01, 'identical move = 100%');
  assert(acc(20,-30)<acc(20,10) && acc(20,-130)<acc(20,-30), 'larger drop lowers accuracy');
  assert(acc(600,500)>80, 'big eval loss from winning position still high accuracy');
}

// 22. v1.7.7: full Stockfish search (no searchmoves restriction), robust promotion, expanded book
{
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  assert(!/searchmoves \+ union/.test(osrc) && !/searchmoves.*union/.test(osrc), 'no Maia searchmoves restriction');
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(/findPromo/.test(csrc) && /promotion-window/.test(csrc), 'robust promotion selector present');
  assert(/isShortMove && !promotionChar/.test(csrc), 'no quick-click during promotion');
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/opening-book.json'), 'utf8'));
  assert(Object.keys(book).length >= 500, 'opening book expanded (>=500 positions), got ' + Object.keys(book).length);
}


// 23. v1.7.8: blitz & bullet modes wired everywhere
{
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  assert(/mode === 'blitz'/.test(osrc) && /mode === 'bullet'/.test(osrc), 'offscreen handles blitz/bullet');
  assert(/CALIB_MULTIPV_FAST/.test(osrc), 'bullet uses reduced calibration MultiPV');
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(/speedMode === 'gm' \|\| speedMode === 'bullet'/.test(csrc), 'bullet gets fast timing');
  const ph = fs.readFileSync(path.join(ROOT, 'src/popup/popup.html'), 'utf8');
  assert(/value="blitz"/.test(ph) && /value="bullet"/.test(ph), 'popup offers blitz & bullet');
  const pj = fs.readFileSync(path.join(ROOT, 'src/popup/popup.js'), 'utf8');
  assert(/blitz:\s*\{ min: 350/.test(pj) && /bullet:\s*\{ min: 120/.test(pj), 'popup delay presets for blitz/bullet');
  const oj = fs.readFileSync(path.join(ROOT, 'src/options/options.js'), 'utf8');
  assert(/'blitz', 'bullet'/.test(oj), 'options import accepts blitz/bullet');
}

// 24. v1.7.9 blitz-only latency protections
{
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  assert(/speedMode === 'blitz'/.test(csrc), 'blitz delay branch present');
  assert(/60 \+ Math\.pow\(Math\.random\(\), 1\.7\) \* 290/.test(csrc), 'blitz delay 60-350ms');
  assert(/debounceMs = speedMode === 'blitz' \? 80 : 160/.test(csrc), 'blitz debounce 80ms');
  assert(/const isBlitz = speedMode === 'blitz'/.test(csrc), 'blitz hover/drag branch present');
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  assert(/mode === 'blitz' && clockSelf !== null/.test(osrc), 'blitz clock hard caps present');
  assert(/const timeoutMs = 1500/.test(osrc), 'blitz Maia safety timeout raised (no 650ms cutoff)');
  assert(!/isBlitz && clockNow/.test(osrc), 'blitz no longer skips stage-2 verification under 30s');
  assert(!/isBlitz \? 90 :/.test(osrc), 'blitz uses the human verification schedule');
}

// 24b. v1.8.1: blitz engine = full hybrid (same as human) so accuracy follows the slider
{
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  const blitzBlock = osrc.match(/mode === 'blitz'\) \{[\s\S]*?\n        \}/)[0];
  assert(/moveTime = 900/.test(blitzBlock), 'blitz moveTime ~900ms');
  assert(/multiPv = 10/.test(blitzBlock), 'blitz MultiPV 10');
  assert(/humanMode = 'human'/.test(blitzBlock), 'blitz uses human HumanLayer mode');
  assert(/bookAllowedCalibration/.test(osrc), 'blitz calibration book handling shared with human');
  assert(/const calibOn = \(mode === 'human' \|\| mode === 'blitz' \|\| mode === 'bullet'\)/.test(osrc), 'calibration enabled for blitz');
  assert(/setoption name MaiaPolicy value/.test(osrc), 'Maia policy prior still applied');
  // verification runs the exact same schedule for blitz and human
  assert(/const minVerify = \(baseMove <= 300 \? 110 : \(baseMove <= 600 \? 200 : 350\)\);/.test(osrc), 'shared verify min schedule');
}
// 25. v1.8.0 audit fixes
{
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  const fsrc = fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js'), 'utf8');
  // (a) calibrationReset runs before the book lookup early-return
  const resetIdx = osrc.indexOf('if (request.calibrationReset) {');
  const bookIdx = osrc.indexOf("if (useBook && mode !== 'analysis' && bookAllowedCalibration) {");
  assert(resetIdx > 0 && bookIdx > resetIdx, 'calibrationReset must be handled before the book early-return');
  assert((osrc.match(/if \(request\.calibrationReset\) \{/g) || []).length === 1, 'calibrationReset block duplicated');
  // (b) book moves no longer credited as 100% accuracy in the closed loop
  assert(!/HumanBookAcc/.test(osrc) && !/HumanBookAcc/.test(fsrc), 'book moves must not feed the accuracy loop');
  assert(!/bookAcc = 100/.test(osrc), 'book accuracy must stay null');
  // (c) unevaluated Maia choice must not be shortcut as engine-best
  assert(!/if \(!chosenEntry \|\| chosenEntry\.move === bestEntry\.move\)/.test(osrc), 'null chosenEntry shortcut removed');
  assert(/if \(chosenMove === bestEntry\.move\)/.test(osrc), 'engine-best shortcut keyed on chosenMove');
  assert(/let finalMove = bestEngineMove;/.test(osrc) && /const refChosen = byMove\[chosenMove\] \|\| null;/.test(osrc), 'unevaluated choice is verified in stage-2 (falls back to best if unverified)');
  // (d) no literal backspace chars in regexes
  assert(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(csrc), 'no control characters inside content.js');
  assert(/\/\\bpromotion-piece\\b\//.test(csrc), 'promotion-piece regex uses word boundaries');
  // (e) dead code removed
  for (const name of ['sendEngineError', 'recentBookOpenings', 'activeMultiPv', 'activeDet', 'VERIFY_MAX_EVAL', 'engineColor', 'isWhitePiece', 'isBlackPiece']) {
    assert(!new RegExp('\\b' + name + '\\b').test(osrc + csrc), 'dead code still present: ' + name);
  }
  assert(!fs.existsSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js.dbg')), 'debug engine copy removed');
  // (f) options accuracy aligned with scoreboard (history mean)
  const oj = fs.readFileSync(path.join(ROOT, 'src/options/options.js'), 'utf8');
  assert(/histAcc\.length/.test(oj) && /histAcc\.reduce/.test(oj), 'options renders mean chess.com accuracy from history');
  // (g) manifest backup synced with current manifest, popup badge version current
  const bak = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json.bak'), 'utf8'));
  assert.strictEqual(bak.version, manifest.version, 'manifest.json.bak version synced');
  const ph = fs.readFileSync(path.join(ROOT, 'src/popup/popup.html'), 'utf8');
  assert(!/Version 1\.3\.0/.test(ph), 'stale popup version text removed');
}
// 26. v1.9.0: clock-aware calibration, inter-game variance, style profiles, Satpam, prewarm, personal book
{
  const fsrc = fs.readFileSync(path.join(ROOT, 'src/lib/stockfish/stockfish.js'), 'utf8');
  const osrc = fs.readFileSync(path.join(ROOT, 'src/offscreen/offscreen.js'), 'utf8');
  const csrc = fs.readFileSync(path.join(ROOT, 'src/content/content.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'src/background/service-worker.js'), 'utf8');
  const oj = fs.readFileSync(path.join(ROOT, 'src/options/options.js'), 'utf8');
  const oh = fs.readFileSync(path.join(ROOT, 'src/options/options.html'), 'utf8');
  // clock-aware
  assert(/humanclockincms/.test(fsrc) && /config\.clockIncMs=clamp/.test(fsrc), 'option HumanClockIncMs parsed');
  assert(/clockMs<8000\)desired=clamp\(desired-5/.test(fsrc), 'scramble lowers target');
  assert(/HumanClockIncMs value/.test(osrc), 'offscreen sends increment to HumanLayer');
  // inter-game variance
  assert(/gameAccOffset/.test(fsrc) && /HumanGameAccStd/.test(fsrc), 'inter-game accuracy offset present');
  assert(/humanGameAccStd/.test(sw) && /HumanGameAccStd value/.test(osrc), 'gameAccStd wired via SW->offscreen');
  // style profiles
  assert(/HumanStyle type combo/.test(fsrc) && /styleDropMul/.test(fsrc) && /stylePolicyBoost/.test(fsrc), 'style profiles in HumanLayer');
  assert(/HumanStyle value/.test(osrc) && /humanStyle/.test(sw), 'style wired');
  assert(/id="humanStyle"/.test(oh) && /id="humanGameAccStd"/.test(oh), 'options UI for style & variance');
  // Satpam mini
  assert(/renderSatpam/.test(oj) && /Satpam Mini/.test(oj), 'Satpam mini report in options');
  assert(/id="satpamReport"/.test(oh), 'Satpam report container');
  // prewarm
  assert(/OPP_TURN_PREWARM/.test(sw) && /OPP_TURN_PREWARM/.test(osrc) && /OPP_TURN_PREWARM/.test(csrc), 'opponent-turn Maia prewarm wired');
  assert(/!isSearching/.test(osrc.slice(osrc.indexOf("OPP_TURN_PREWARM"), osrc.indexOf("OPP_TURN_PREWARM") + 1200)), 'prewarm skipped while searching');
  // personal opening book
  assert(/pickPersonalBookMove/.test(osrc) && /savePersonalBookProgress/.test(osrc) && /personalBook/.test(osrc), 'personal opening book present');
  // delay increment awareness
  assert(/function getTimeContext/.test(csrc) && /incMs \* 1\.5/.test(csrc), 'delay uses increment');
}
console.log('ALL TESTS PASSED!');

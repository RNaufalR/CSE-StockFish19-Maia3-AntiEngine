// This script runs in a hidden document, so it has access to full Worker API
console.log("Offscreen Document Loaded");

let engineWorker = null;
let currentSkillLevel = 20;
let currentMultiPV = 3;
let currentHumanMode = 'human';
let currentThreads = 1;
let currentHash = 32;
let currentContempt = 0;

let topMovesCache = {};
let allMovesCache = {};
let lastHumanInfo = null;
let openingBook = null;
let isSearching = false;
let discardBestmoveCount = 0;
let currentTopLimit = 3;
let lastEngineError = null;
let activeRequestId = null;
let activeDebugMode = false;
let activeThresholds = null;
let activeSearchFen = '';
let activeSearchMode = 'human';
let searchStartTime = 0;
let latestStats = { depth: 0, nodes: 0, nps: 0, hashfull: 0, time: 0, pvLines: [] };
let maiaReady = null;
let maiaLastError = null;
let maiaLastAttemptAt = 0;
let maiaRetryAt = 0;
let perftCollector = null;
let analysisSeq = 0; // bumped per ANALYZE_OFFSCREEN; stale async work checks against it
let appliedMaiaModel = null;
let lastBookHitFlag = false;
// v1.7.6 two-stage calibration state
let searchStage = 'idle';       // 'pre' | 'cand' | 'verify'
let stageCtx = null;            // context carried between stages
let ignoreHumanInfo = false;    // do not trust info string human during pre/verify stages
let recentBookByKey = {};       // per-position recent book choices (variety memory)
let currentBookLine = [];       // book moves chosen in the current game
let lastGameBookLine = [];      // book line of the previous game (avoid repeating it)
let activeMoveTime = 1200;
let verifyMaps = { byRank: {} };
let verifyActive = false;
const CALIB_MULTIPV = 10;
const CALIB_MULTIPV_FAST = 8;
let activeCalibMultiPv = CALIB_MULTIPV;
const ACC_DROP_SCALE = (typeof ChessHumanUtils !== 'undefined' && ChessHumanUtils) ? ChessHumanUtils.ACC_DROP_SCALE : 2.7; // canonical: src/lib/shared/human-utils.js

const DEFAULT_THRESHOLDS = {
    excellent: 15,
    good: 35,
    inaccuracy: 60,
    mistake: 150
};

function loadOpeningBook() {
    if (openingBook) return;
    fetch('../lib/stockfish/opening-book.json')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
            if (data && typeof data === 'object') {
                openingBook = data;
                console.log('Opening Book loaded:', Object.keys(openingBook).length, 'positions');
            }
        })
        .catch(() => {});
}

let playerProfiles = null;
function loadPlayerProfiles() {
    if (playerProfiles) return;
    fetch('../lib/maia3/player-profiles.json')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
            if (data && typeof data === 'object') {
                playerProfiles = data;
                console.log('Player Profiles loaded:', Object.keys(playerProfiles).length, 'profiles');
            }
        })
        .catch(() => {});
}
function getPlayerProfile(slug) {
    return (playerProfiles && slug) ? (playerProfiles[slug] || null) : null;
}
function profilePosKey(fen) {
    return String(fen || '').trim().split(/\s+/).slice(0, 4).join(' ');
}
// Blend Maia3 policy with empirical human-move frequencies for this position:
// blended(m) ∝ maia_p(m) * (emp_p(m) + eps)^beta. Beta is fitted per player on
// held-out games (tools/chess_dataset/build_profiles.py). With no Maia moves,
// the empirical prior itself becomes the policy (support data when Maia is
// unavailable/slow); with no empirical entry or beta=0, Maia is unchanged.
function blendMaiaWithEmpirical(maiaMoves, empirical, beta) {
    const b = Number(beta) || 0;
    const emp = (empirical && typeof empirical === 'object') ? empirical : {};
    const hasEmp = Object.keys(emp).some(k => Number(emp[k]) > 0);
    if (!hasEmp || !(b > 0)) return maiaMoves;
    if (!maiaMoves || !maiaMoves.length) {
        return Object.entries(emp)
            .filter(([, p]) => Number(p) > 0)
            .map(([move, policy]) => ({ move, policy: Number(policy) }))
            .sort((x, y) => y.policy - x.policy);
    }
    const EPS = 0.01;
    const adjusted = maiaMoves.map(m => ({
        move: m.move,
        policy: Math.max(1e-9, Number(m.policy) || 0) * Math.pow((Number(emp[m.move]) || 0) + EPS, b)
    }));
    const sum = adjusted.reduce((a, m) => a + m.policy, 0);
    if (!(sum > 0)) return maiaMoves;
    for (const m of adjusted) m.policy /= sum;
    adjusted.sort((x, y) => y.policy - x.policy);
    return adjusted;
}

function hashStringToSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}

function openingPhasePly(fen) {
    const parts = String(fen || '').trim().split(/\s+/);
    if (parts.length < 2) return 99;
    const full = parseInt(parts[5], 10);
    const turn = parts[1] === 'b' ? 1 : 0;
    const fm = isFinite(full) && full > 0 ? full : 1;
    return (fm - 1) * 2 + turn;
}

function pickOpeningBookMove(fen, deterministic) {
    if (!openingBook || !fen) return null;
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 3) return null;
    const key = `${parts[0]} ${parts[1]} ${parts[2]}`;
    const entries = openingBook[key];
    if (!entries || !entries.length) return null;
    // Book entries are sorted by weight descending; keep a sorted copy defensively.
    const sorted = entries.slice().sort((a, b) => (Number(b.w) || 0) - (Number(a.w) || 0));

    let totalW = 0;
    for (const e of sorted) totalW += (Number(e.w) || 1);
    const roll = deterministic ? ((hashStringToSeed(key) % 10000) / 10000) : Math.random();
    let r = roll * totalW;
    let chosen = sorted[0].m;
    for (const e of sorted) {
        r -= (Number(e.w) || 1);
        if (r <= 0) {
            chosen = e.m;
            break;
        }
    }
    // Human variety: avoid repeating recent choices at this position and (more weakly) the
    // exact line played last game, re-rolling once among the alternatives.
    if (!deterministic && sorted.length > 1) {
        const recent = recentBookByKey[key] || [];
        const depth = Math.min(currentBookLine.length, 30);
        const lastGameSameLine = lastGameBookLine.length > depth && lastGameBookLine[depth] === chosen;
        if (recent.includes(chosen) && Math.random() < 0.65 || (lastGameSameLine && Math.random() < 0.5)) {
            const others = sorted.filter(e => e.m !== chosen);
            let tw = 0;
            for (const e of others) tw += (Number(e.w) || 1);
            let rr = Math.random() * tw;
            for (const e of others) {
                rr -= (Number(e.w) || 1);
                if (rr <= 0) { chosen = e.m; break; }
            }
        }
    }

    const topMoves = sorted.slice(0, 3).map(e => e.m);
    if (!topMoves.includes(chosen)) {
        topMoves.unshift(chosen);
        if (topMoves.length > 3) topMoves.pop();
    }
    const moveMeta = {};
    for (const e of sorted) {
        moveMeta[e.m] = {
            classification: 'book',
            loss: null,
            cp: null,
            mate: null,
            chessAcc: null,
            bookHit: true
        };
    }
    if (!deterministic) {
        const prior = recentBookByKey[key] || [];
        prior.push(chosen);
        if (prior.length > 4) prior.shift();
        recentBookByKey[key] = prior;
        currentBookLine.push(chosen);
        if (currentBookLine.length > 40) currentBookLine.shift();
    }
    return { bestMove: chosen, topMoves, moveMeta, bookHit: true };
}

function personalBookKey(fen) {
    const parts = String(fen || '').trim().split(/\s+/);
    if (parts.length < 3) return null;
    return `${parts[0]} ${parts[1]} ${parts[2]}`;
}
const PERSONAL_BOOK_WEIGHT_CAP = 12; // per-move weight cap: prevents self-reinforcing feedback loops
function normalizeProfileName(name) {
    const n = String(name || '').trim().slice(0, 64);
    return n || 'default';
}
function personalBookStorageKey(profileName) {
    return `personalBook:${normalizeProfileName(profileName)}`;
}
function personalBookBucket(profileName) {
    try {
        if (!globalThis.__personalBooks || typeof globalThis.__personalBooks !== 'object') globalThis.__personalBooks = {};
        const key = normalizeProfileName(profileName);
        if (!globalThis.__personalBooks[key] || typeof globalThis.__personalBooks[key] !== 'object') globalThis.__personalBooks[key] = {};
        return globalThis.__personalBooks[key];
    } catch (_) { return {}; }
}
function savePersonalBookProgress(fen, uci, profileName) {
    if (!uci || uci.length < 4) return;
    const key = personalBookKey(fen);
    if (!key) return;
    const profile = normalizeProfileName(profileName);
    const storageKey = personalBookStorageKey(profile);
    chrome.storage.local.get([storageKey], (r) => {
        try {
            let pb = (r && r[storageKey] && typeof r[storageKey] === 'object' && !Array.isArray(r[storageKey])) ? r[storageKey] : {};
            const cur = pb[key] || {};
            cur[uci] = Math.min(PERSONAL_BOOK_WEIGHT_CAP, (Number(cur[uci]) || 0) + 1);
            pb[key] = cur;
            const keys = Object.keys(pb);
            if (keys.length > 3000) {
                // LRU-ish trim: drop the first keys inserted
                for (let i = 0; i < keys.length - 3000; i += 1) delete pb[keys[i]];
            }
            chrome.storage.local.set({ [storageKey]: pb });
            try {
                if (!globalThis.__personalBooks || typeof globalThis.__personalBooks !== 'object') globalThis.__personalBooks = {};
                globalThis.__personalBooks[profile] = pb;
            } catch (_) {}
        } catch (_) {}
    });
}
// Consistent ENGINE_RESPONSE payload for opening-book hits:
// bestClass/bestLoss must agree with moveMeta[bestMove] (classification 'book', loss null).
function buildBookEngineResponse(requestId, bookHit) {
    const moveMeta = (bookHit && bookHit.moveMeta && typeof bookHit.moveMeta === 'object') ? bookHit.moveMeta : {};
    const bm = bookHit ? moveMeta[bookHit.bestMove] : null;
    if (bm) { bm.classification = 'book'; bm.loss = null; bm.chessAcc = null; }
    return {
        type: 'ENGINE_RESPONSE',
        requestId,
        bestMove: bookHit ? bookHit.bestMove : null,
        bestClass: 'book',
        bestLoss: null,
        bestCp: null,
        bestMate: null,
        bookHit: true,
        topMoves: bookHit ? bookHit.topMoves : [],
        moveMeta,
        chessAcc: null,
        engineStats: { depth: 0, nodes: 0, nps: 0, hashfull: 0, time: 0, pvLines: [], bookHit: true }
    };
}
function pickPersonalBookMove(fen, deterministic, profileName) {
    const pb = personalBookBucket(profileName);
    if (!pb) return null;
    const key = personalBookKey(fen);
    if (!key) return null;
    const entries = pb[key];
    if (!entries || typeof entries !== 'object') return null;
    const moves = Object.keys(entries).filter(m => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
    if (!moves.length) return null;
    const total = moves.reduce((a, m) => a + (Number(entries[m]) || 0), 0);
    if (!(total > 0)) return null;
    let chosen = moves[0];
    if (deterministic) {
        chosen = moves.slice().sort((a, b) => (Number(entries[b]) || 0) - (Number(entries[a]) || 0))[0];
    } else {
        const roll = Math.random() * total;
        let r = roll;
        for (const m of moves) { r -= (Number(entries[m]) || 0); if (r <= 0) { chosen = m; break; } }
    }
    return chosen;
}

function maiaAvailable() {
    return typeof Maia3Engine !== 'undefined' && Maia3Engine && typeof Maia3Engine.topMoves === 'function';
}

function ensureMaia() {
    if (maiaReady) return maiaReady;
    // Backoff after a failure: do not hammer 10MB model / 11MB wasm fetch every status poll.
    if (maiaRetryAt && Date.now() < maiaRetryAt) {
        return Promise.reject(new Error(maiaLastError || 'Maia3 temporarily unavailable'));
    }
    maiaReady = (async () => {
        if (!maiaAvailable()) throw new Error('Maia3 engine not loaded');
        maiaLastAttemptAt = Date.now();
        // Force ORT + model load early (session cached inside Maia3Engine)
        await Maia3Engine.topMoves('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1500, 1500, ['e2e4'], 1);
        maiaRetryAt = 0;
        maiaLastError = null;
        return true;
    })().catch((e) => {
        maiaLastError = String(e && e.message || e);
        maiaReady = null;
        maiaRetryAt = Date.now() + 30000; // retry after 30s
        throw e;
    });
    return maiaReady;
}

// ask Maia3 for human-like policy over the legal moves of a FEN
async function maiaPolicy(fen, eloSelf, eloOppo, legalUci, topN) {
    await ensureMaia();
    const res = await Maia3Engine.topMoves(fen, eloSelf, eloOppo, legalUci, topN || 12);
    maiaLastError = null;
    return res && Array.isArray(res.moves) ? res.moves : [];
}

// Otter (peargentlabs/otter-chess) — skill-conditioned human move policy.
// Adapter contract lives in src/lib/otter/otter-engine.js (OtterEngine.topMoves).
let otterReady = null;
let otterLastError = null;
let otterRetryAt = 0;
let otterEngineReadyNotified = false;

function otterAvailable() {
    return typeof OtterEngine !== 'undefined' && OtterEngine && typeof OtterEngine.topMoves === 'function';
}

function ensureOtter() {
    if (otterReady) return otterReady;
    if (otterRetryAt && Date.now() < otterRetryAt) {
        return Promise.reject(new Error(otterLastError || 'Otter temporarily unavailable'));
    }
    otterReady = (async () => {
        if (!otterAvailable()) throw new Error('Otter engine not loaded');
        // Warm up ORT + model session on the start position (session cached inside OtterEngine).
        await OtterEngine.topMoves('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1500, 1500, ['e2e4'], 1, {});
        otterRetryAt = 0;
        otterLastError = null;
        if (!otterEngineReadyNotified) {
            otterEngineReadyNotified = true;
            try {
                chrome.runtime.sendMessage({ type: 'OTTER_ENGINE_READY', executionProvider: OtterEngine.executionProvider ? OtterEngine.executionProvider() : 'wasm' }).catch(() => {});
            } catch (_) {}
        }
        return true;
    })().catch((e) => {
        otterLastError = String(e && e.message || e);
        otterReady = null;
        otterRetryAt = Date.now() + 30000;
        throw e;
    });
    return otterReady;
}

// ask Otter for skill-conditioned human policy over the legal moves of a FEN
async function otterPolicy(fen, eloSelf, eloOppo, legalUci, topN, opts) {
    await ensureOtter();
    const res = await OtterEngine.topMoves(fen, eloSelf, eloOppo, legalUci, topN || 12, opts || {});
    otterLastError = null;
    return res && Array.isArray(res.moves) ? res.moves : [];
}

// Resolve a pending perft collector immediately (used when a newer request supersedes it),
// instead of leaving the old Promise hanging until its 2.5s timeout.
function cancelPerftCollector() {
    if (!perftCollector) return;
    const stale = perftCollector;
    perftCollector = null;
    try { stale.resolve([]); } catch (_) {}
}

// Build a UCI clock clause with perspective clocks mapped to colors via the side to move.
// White to move: self -> wtime, opp -> btime. Black to move: self -> btime, opp -> wtime.
function uciClockClause(clockSelfMs, clockOppMs, incMs, turn) {
    if (clockSelfMs === null || clockSelfMs === undefined || !isFinite(Number(clockSelfMs))) return '';
    const self = Math.round(Number(clockSelfMs));
    const opp = (clockOppMs !== null && clockOppMs !== undefined && isFinite(Number(clockOppMs))) ? Math.round(Number(clockOppMs)) : null;
    const wtime = turn === 'b' ? opp : self;
    const btime = turn === 'b' ? self : opp;
    let clause = '';
    if (wtime !== null) clause += ` wtime ${wtime}`;
    if (btime !== null) clause += ` btime ${btime}`;
    const inc = (incMs !== null && incMs !== undefined && isFinite(Number(incMs)) && Number(incMs) >= 0) ? Math.round(Number(incMs)) : null;
    if (inc !== null) clause += ` winc ${inc} binc ${inc}`;
    return clause;
}

function collectLegalMoves(fen, seqToken) {
    return new Promise((resolve) => {
        if (!engineWorker) { resolve([]); return; }
        // A previous collector (e.g. from a superseded request) must not hang:
        // resolve it immediately before installing the new one.
        if (perftCollector) {
            const prev = perftCollector;
            perftCollector = null;
            try { prev.resolve([]); } catch (_) {}
        }
        // discard any stale bestmove from a previous search
        if (isSearching) {
            discardBestmoveCount += 1;
            try { engineWorker.postMessage('stop'); } catch (_) {}
            isSearching = false;
        }
        let done = false;
        const collector = {
            moves: [],
            seq: (seqToken !== undefined && seqToken !== null) ? seqToken : null,
            resolve: (moves) => { if (done) return; done = true; clearTimeout(timer); resolve(Array.from(new Set(moves))); }
        };
        const timer = setTimeout(() => {
            if (!done) { done = true; if (perftCollector === collector) perftCollector = null; resolve([]); }
        }, 2500);
        perftCollector = collector;
        engineWorker.postMessage(`position fen ${fen}`);
        engineWorker.postMessage('go perft 1');
    });
}

function normalizeThresholds(thresholds) {
    const raw = thresholds || DEFAULT_THRESHOLDS;
    const vals = [
        Math.max(1, Number(raw.excellent) || DEFAULT_THRESHOLDS.excellent),
        Math.max(2, Number(raw.good) || DEFAULT_THRESHOLDS.good),
        Math.max(3, Number(raw.inaccuracy) || DEFAULT_THRESHOLDS.inaccuracy),
        Math.max(4, Number(raw.mistake) || DEFAULT_THRESHOLDS.mistake)
    ].sort((a, b) => a - b);
    return { excellent: vals[0], good: vals[1], inaccuracy: vals[2], mistake: vals[3] };
}

function classifyLossClient(loss, thresholds) {
    const t = normalizeThresholds(thresholds);
    if (!isFinite(loss)) return 'unknown';
    if (loss <= 0) return 'best';
    if (loss < t.excellent) return 'excellent';
    if (loss < t.good) return 'good';
    if (loss < t.inaccuracy) return 'inaccuracy';
    if (loss < t.mistake) return 'mistake';
    return 'blunder';
}

function compareScores(a, b) {
    // Returns positive if score a is better than score b (handles mate separately from cp)
    const aHasMate = a.mate !== null && a.mate !== undefined && isFinite(a.mate);
    const bHasMate = b.mate !== null && b.mate !== undefined && isFinite(b.mate);
    if (aHasMate && bHasMate) {
        if (a.mate > 0 && b.mate > 0) return b.mate - a.mate; // smaller positive mate is better
        if (a.mate < 0 && b.mate < 0) return b.mate - a.mate; // more negative mate delays loss
        return a.mate > 0 ? 1 : -1;
    }
    if (aHasMate) return a.mate > 0 ? 1 : -1;
    if (bHasMate) return b.mate > 0 ? -1 : 1;
    const acp = a.cp !== null && isFinite(a.cp) ? a.cp : -99999;
    const bcp = b.cp !== null && isFinite(b.cp) ? b.cp : -99999;
    return acp - bcp;
}

function computeScoreLoss(best, item) {
    const bMate = best.mate !== null && best.mate !== undefined && isFinite(best.mate);
    const iMate = item.mate !== null && item.mate !== undefined && isFinite(item.mate);
    if (bMate || iMate) {
        if (bMate && iMate && best.mate === item.mate) return 0;
        if (bMate && best.mate > 0 && (!iMate || item.mate < 0)) return 300;
        if (bMate && iMate && best.mate > 0 && item.mate > 0) return Math.min(200, Math.max(0, (item.mate - best.mate) * 25));
        if (iMate && item.mate < 0 && !bMate) return 400;
        return 100;
    }
    if (best.cp === null || item.cp === null || !isFinite(best.cp) || !isFinite(item.cp)) return 0;
    return Math.max(0, best.cp - item.cp);
}

function isSimpleSacrifice(fen, uciMove) {
    // Canonical implementation lives in src/lib/shared/human-utils.js
    // (loaded by offscreen.html before this script). Fallback: no detection.
    if (typeof ChessHumanUtils !== 'undefined' && ChessHumanUtils && typeof ChessHumanUtils.isPieceSacrifice === 'function') {
        return ChessHumanUtils.isPieceSacrifice(fen, uciMove);
    }
    return false;
}

function clampNum(v, min, max) {
    return Math.min(max, Math.max(min, Number(v) || 0));
}

function winPercentForCp(cp) {
    if (typeof ChessHumanUtils !== 'undefined' && ChessHumanUtils && typeof ChessHumanUtils.winPercentForCp === 'function') {
        return ChessHumanUtils.winPercentForCp(cp);
    }
    cp = clampNum(cp, -100000, 100000);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function chessComAccFor(bestCp, cp) {
    if (typeof ChessHumanUtils !== 'undefined' && ChessHumanUtils && typeof ChessHumanUtils.chessComAccuracy === 'function') {
        return ChessHumanUtils.chessComAccuracy(bestCp, cp);
    }
    if (bestCp === null || bestCp === undefined || cp === null || cp === undefined) return null;
    if (!isFinite(bestCp) || !isFinite(cp)) return null;
    const wb = winPercentForCp(bestCp);
    const wa = winPercentForCp(cp);
    const drop = Math.max(0, wb - wa) * ACC_DROP_SCALE;
    return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
}

function mateToCpClient(mate) {
    if (mate === 0) return 0;
    return mate > 0 ? (100000 - mate * 100) : (-100000 - mate * 100);
}

function entryScoreCp(entry) {
    if (!entry) return null;
    if (entry.mate !== null && entry.mate !== undefined && isFinite(entry.mate)) return mateToCpClient(Number(entry.mate));
    return (entry.cp !== null && entry.cp !== undefined && isFinite(entry.cp)) ? Number(entry.cp) : null;
}

function resetSearchCaches() {
    topMovesCache = {};
    allMovesCache = {};
    lastHumanInfo = null;
    latestStats = { depth: 0, nodes: 0, nps: 0, hashfull: 0, time: 0, pvLines: [] };
}

function auditEntriesFromCaches() {
    const rawTop = Object.keys(topMovesCache)
        .map(k => parseInt(k, 10))
        .sort((a, b) => a - b)
        .map(k => topMovesCache[k])
        .filter(Boolean);
    const allRankedEntries = Object.keys(allMovesCache)
        .map(k => ({ rank: parseInt(k, 10), ...allMovesCache[k] }))
        .sort((a, b) => a.rank - b.rank);
    return { rawTop, allRankedEntries };
}

function restoreCandidateMultiPv(ctx) {
    if (!ctx || !engineWorker) return;
    const mpv = Math.max(1, Math.min(20, Number(ctx.candidateMultiPv) || 3));
    if (currentMultiPV !== mpv) {
        engineWorker.postMessage(`setoption name MultiPV value ${mpv}`);
        currentMultiPV = mpv;
    }
}

function finalizeEngineResponse(bestMove, opts) {
    const o = opts || {};
    const ctx = o.ctx || null;
    const rawTop = o.rawTop || [];
    const allRankedEntries = o.allRankedEntries || [];
    const humanInfo = o.humanInfo || null;
    const verified = o.verified || null;
    const savedStats = (ctx && ctx.stats) ? ctx.stats : null;
    if (savedStats) {
        latestStats = { ...latestStats, ...savedStats, clockSelfMs: latestStats.clockSelfMs, clockOppMs: latestStats.clockOppMs };
    }
    const reqId = (ctx && ctx.requestId) ? ctx.requestId : activeRequestId;
    const sortedByScore = allRankedEntries.slice().sort((a, b) => -compareScores(a, b));
    const bestEntry = sortedByScore[0] || { cp: null, mate: null };
    const secondEntry = sortedByScore[1] || null;

    const moveMeta = {};
    const attempts = rawTop.map(t => t.move);
    if (bestMove && !attempts.includes(bestMove)) {
        attempts.unshift(bestMove);
        if (attempts.length > 3) attempts.length = 3;
    }
    for (const item of allRankedEntries) {
        const loss = computeScoreLoss(bestEntry, item);
        let cls = classifyLossClient(loss, activeThresholds);
        if (item.move === bestEntry.move && loss === 0) {
            const gap12 = (secondEntry && bestEntry.cp !== null && secondEntry.cp !== null && bestEntry.mate === null && secondEntry.mate === null)
                ? (bestEntry.cp - secondEntry.cp)
                : 0;
            if (isSimpleSacrifice(activeSearchFen, item.move) && (bestEntry.mate > 0 || gap12 >= 75 || (bestEntry.cp !== null && bestEntry.cp >= 150))) {
                cls = 'brilliant';
            } else if (gap12 >= 120 && bestEntry.cp !== null && bestEntry.cp < 800) {
                cls = 'great';
            }
        }
        if (!moveMeta[item.move] || loss < moveMeta[item.move].loss) {
            moveMeta[item.move] = {
                classification: cls,
                loss,
                cp: item.cp,
                mate: item.mate,
                pv: item.pv
            };
        }
    }

    const bestClass = (humanInfo && humanInfo.move === bestMove && humanInfo.classification)
        ? humanInfo.classification
        : (moveMeta[bestMove]?.classification || 'best');
    const bestLoss = (humanInfo && humanInfo.move === bestMove && isFinite(Number(humanInfo.loss)))
        ? Number(humanInfo.loss)
        : (moveMeta[bestMove]?.loss ?? 0);
    const bestMate = moveMeta[bestMove]?.mate ?? bestEntry.mate ?? null;
    let evalCp = bestMate !== null
        ? null
        : ((humanInfo && humanInfo.move === bestMove && humanInfo.cp !== null && humanInfo.cp !== undefined && isFinite(Number(humanInfo.cp)))
            ? Number(humanInfo.cp)
            : (moveMeta[bestMove]?.cp ?? bestEntry.cp));
    if (verified && verified.cpChosen !== null && verified.cpChosen !== undefined && isFinite(Number(verified.cpChosen)) && verified.cpChosen > -90000) {
        evalCp = Number(verified.cpChosen);
    }
    const accValue = (verified && verified.acc !== null && verified.acc !== undefined && isFinite(Number(verified.acc)))
        ? Number(verified.acc)
        : ((humanInfo && humanInfo.move === bestMove && humanInfo.chessAcc !== null && humanInfo.chessAcc !== undefined && isFinite(Number(humanInfo.chessAcc)))
            ? Number(humanInfo.chessAcc)
            : null);

    moveMeta[bestMove] = {
        classification: bestClass,
        loss: bestLoss,
        cp: evalCp,
        mate: bestMate,
        pv: moveMeta[bestMove]?.pv || '',
        chessAcc: accValue
    };

    const pvLines = allRankedEntries.slice(0, 10).map(it => ({
        rank: it.rank,
        move: it.move,
        cp: it.cp,
        mate: it.mate,
        pv: it.pv
    }));
    latestStats.time = savedStats ? savedStats.time : (latestStats.time || Math.max(0, Date.now() - searchStartTime));
    latestStats.pvLines = pvLines;

    if (activeDebugMode) {
        console.log('[Solver Debug]', {
            requestId: reqId,
            fen: activeSearchFen,
            mode: activeSearchMode,
            bookHit: false,
            bestMove,
            bestClass,
            verified: verified || null,
            depth: latestStats.depth,
            nps: latestStats.nps
        });
    }

    chrome.runtime.sendMessage({
        type: 'ENGINE_RESPONSE',
        requestId: reqId,
        bestMove,
        bestClass,
        bestLoss,
        bestCp: evalCp,
        bestMate,
        bookHit: false,
        topMoves: attempts,
        moveMeta,
        chessAcc: accValue,
        engineStats: { ...latestStats }
    }).catch(() => {});

    stageCtx = null;
    searchStage = 'idle';
    verifyActive = false;
    ignoreHumanInfo = false;
}

function startVerification(bestEntry, chosenEntry, chosenMove, ctx) {
    const bestEngineMove = bestEntry.move;
    const baseMove = activeMoveTime || 1200;
    // Blitz now runs the SAME two-stage verification as human mode (Maia + verified loss),
    // so accuracy follows the slider instead of being guessed from unverified stage-1 data.
    const minVerify = (baseMove <= 300 ? 110 : (baseMove <= 600 ? 200 : 350));
    const maxVerify = (baseMove <= 300 ? 220 : (baseMove <= 600 ? 420 : 550));
    const verifyTime = Math.max(minVerify, Math.min(maxVerify, Math.round(baseMove * 0.35)));
    ctx.bestEntry = bestEntry;
    ctx.rawTop = (ctx && ctx.rawTop) ? ctx.rawTop : [];
    ctx.allRankedEntries = (ctx && ctx.allRankedEntries) ? ctx.allRankedEntries : [];
    ctx.chosenEntry = chosenEntry;
    ctx.chosenMove = chosenMove;
    ctx.humanInfoCand = lastHumanInfo;
    ctx.stats = { ...latestStats, pvLines: latestStats.pvLines.slice(0, 12) };
    stageCtx = ctx;
    searchStage = 'verify';
    verifyActive = true;
    verifyMaps = { byRank: {} };
    ignoreHumanInfo = true;
    resetSearchCachesKeepVerify();
    isSearching = true;
    searchStartTime = Date.now();
    // Verification uses a clean raw search over exactly the two candidate moves.
    engineWorker.postMessage(`setoption name HumanAuthSearch value true`);
    if (currentMultiPV !== 2) {
        engineWorker.postMessage(`setoption name MultiPV value 2`);
        currentMultiPV = 2;
    }
    engineWorker.postMessage(`position fen ${ctx.fen}`);
    // Verification: pure movetime scheme (never mixed with wtime/btime/winc/binc).
    engineWorker.postMessage(`go movetime ${verifyTime} searchmoves ${bestEngineMove} ${chosenMove}`);
}

function resetSearchCachesKeepVerify() {
    // Clear old PV lines but keep verifyMaps intact.
    topMovesCache = {};
    allMovesCache = {};
    lastHumanInfo = null;
}

function handleCandidateBestmove(bestMove, ctx) {
    isSearching = false;
    const { rawTop, allRankedEntries } = auditEntriesFromCaches();
    if (!ctx || !ctx.calibOn) {
        finalizeEngineResponse(bestMove, { rawTop, allRankedEntries, humanInfo: lastHumanInfo, ctx });
        return;
    }
    const scored = allRankedEntries
        .map(e => ({ ...e, scoreCp: entryScoreCp(e) }))
        .filter(e => e.scoreCp !== null && isFinite(e.scoreCp))
        .sort((a, b) => b.scoreCp - a.scoreCp);
    if (!scored.length) {
        finalizeEngineResponse(bestMove, { rawTop, allRankedEntries, humanInfo: lastHumanInfo, ctx });
        return;
    }
    const bestEntry = scored[0];
    const humanInfo = lastHumanInfo;
    const chosenMove = (humanInfo && humanInfo.move) ? humanInfo.move : bestMove;
    const chosenEntry = scored.find(e => e.move === chosenMove) || null;
    ctx.rawTop = rawTop;
    ctx.allRankedEntries = allRankedEntries;

    // Mate guard: never throw away a forced mate; rank-1 was already forced by HumanLayer.
    if (bestEntry.scoreCp >= 90000) {
        const finalInfo = {
            move: bestEntry.move,
            loss: 0,
            classification: 'best',
            cp: bestEntry.cp,
            chessAcc: 100,
            capRaw: (humanInfo && humanInfo.capRaw) || 10,
            capLoss: (humanInfo && humanInfo.capLoss) || 250
        };
        finalizeEngineResponse(bestEntry.move, {
            rawTop, allRankedEntries,
            humanInfo: finalInfo,
            ctx,
            verified: { cpBest: bestEntry.scoreCp, cpChosen: bestEntry.scoreCp, acc: 100, fallback: false, mate: true }
        });
        return;
    }
    if (chosenMove === bestEntry.move) {
        // Chosen move is already engine-best: no need to verify, accuracy is 100%.
        // Note: a null chosenEntry (Maia-preferred move outside the evaluated MultiPV set)
        // must NOT take this shortcut: it has to go through stage-2 verification below.
        const acc = 100;
        const finalInfo = {
            move: bestEntry.move,
            loss: 0,
            classification: 'best',
            cp: chosenEntry ? chosenEntry.cp : bestEntry.cp,
            chessAcc: acc,
            capRaw: (humanInfo && humanInfo.capRaw) || 10,
            capLoss: (humanInfo && humanInfo.capLoss) || 250
        };
        if (humanInfo && humanInfo.move === chosenMove && humanInfo.chessAcc !== null && humanInfo.chessAcc !== undefined && isFinite(Number(humanInfo.chessAcc))) {
            finalInfo.chessAcc = Math.max(0, Math.min(100, Number(humanInfo.chessAcc)));
        }
        finalizeEngineResponse(chosenMove, {
            rawTop, allRankedEntries,
            humanInfo: finalInfo,
            ctx,
            verified: { cpBest: bestEntry.scoreCp, cpChosen: chosenEntry ? chosenEntry.scoreCp : bestEntry.scoreCp, acc: finalInfo.chessAcc, fallback: false }
        });
        return;
    }
    startVerification(bestEntry, chosenEntry, chosenMove, ctx);
}

function handleVerifyBestmove(bestMove, ctx, msg) {
    isSearching = false;
    verifyActive = false;
    ignoreHumanInfo = false;
    const bestEngineMove = ctx.bestEntry ? ctx.bestEntry.move : (bestMove || null);
    const chosenMove = ctx.chosenMove;
    const humanInfoCand = ctx.humanInfoCand || {};
    const capRaw = (humanInfoCand.capRaw !== null && humanInfoCand.capRaw !== undefined && isFinite(Number(humanInfoCand.capRaw))) ? Number(humanInfoCand.capRaw) : 10;
    const capLoss = (humanInfoCand.capLoss !== null && humanInfoCand.capLoss !== undefined && isFinite(Number(humanInfoCand.capLoss))) ? Number(humanInfoCand.capLoss) : 250;

    const entries = Object.keys(verifyMaps.byRank).map(k => verifyMaps.byRank[k]).filter(Boolean);
    const byMove = {};
    for (const e of entries) {
        const sc = entryScoreCp(e);
        if (sc === null || !isFinite(sc)) continue;
        if (!byMove[e.move] || sc > byMove[e.move].scoreCp) {
            byMove[e.move] = { move: e.move, cp: e.cp, mate: e.mate, scoreCp: sc, pv: e.pv };
        }
    }
    const refBest = byMove[bestEngineMove] || (ctx.bestEntry ? { move: ctx.bestEntry.move, cp: ctx.bestEntry.cp, mate: ctx.bestEntry.mate, scoreCp: ctx.bestEntry.scoreCp } : null);
    const refChosen = byMove[chosenMove] || null;

    restoreCandidateMultiPv(ctx);

    let finalMove = bestEngineMove;
    let cpBest = refBest ? refBest.scoreCp : null;
    let cpChosen = refChosen ? refChosen.scoreCp : null;
    let accFinal = 100;
    let lossFinal = 0;
    let fallback = true;
    let classification = 'best';
    let verifyOk = false;

    if (refBest && refChosen && cpBest !== null && cpChosen !== null) {
        if (cpBest >= 90000) {
            verifyOk = false;
        } else {
            const winBefore = winPercentForCp(cpBest);
            const winAfter = winPercentForCp(cpChosen);
            const drop = winBefore - winAfter;
            const guardFail = (winAfter < Math.min(30, winBefore - 1)) ||
                (drop > capRaw) ||
                ((cpBest - cpChosen) > capLoss) ||
                (cpChosen <= -90000);
            if (!guardFail) {
                verifyOk = true;
            }
        }
    }

    if (verifyOk) {
        finalMove = chosenMove;
        const acc = chessComAccFor(cpBest, cpChosen);
        accFinal = (acc === null) ? 100 : acc;
        lossFinal = Math.max(0, Math.round(cpBest - cpChosen));
        classification = classifyLossClient(lossFinal, activeThresholds);
        fallback = false;
    }

    // Tell HumanLayer the verified accuracy so its closed-loop accumulator uses the real value.
    engineWorker.postMessage(`setoption name HumanVerifyAcc value ${Number(accFinal).toFixed(2)}`);

    const finalHumanInfo = {
        move: finalMove,
        loss: lossFinal,
        classification: classification,
        cp: (finalMove === chosenMove && refChosen) ? refChosen.cp : (refBest ? refBest.cp : null),
        chessAcc: accFinal,
        capRaw,
        capLoss
    };
    finalizeEngineResponse(finalMove, {
        rawTop: ctx.rawTop || [],
        allRankedEntries: ctx.allRankedEntries || [],
        humanInfo: finalHumanInfo,
        ctx,
        verified: {
            cpBest,
            cpChosen: verifyOk ? cpChosen : cpBest,
            acc: accFinal,
            fallback,
            verifiedMove: finalMove
        }
    });
}

function loadPersonalBook(profileName) {
    const profile = normalizeProfileName(profileName);
    const storageKey = personalBookStorageKey(profile);
    try {
        chrome.storage.local.get([storageKey, 'personalBook'], (r) => {
            try {
                if (!globalThis.__personalBooks || typeof globalThis.__personalBooks !== 'object') globalThis.__personalBooks = {};
                let bucket = (r && r[storageKey] && typeof r[storageKey] === 'object' && !Array.isArray(r[storageKey])) ? r[storageKey] : null;
                if (!bucket && profile === 'default' && r && r.personalBook && typeof r.personalBook === 'object' && !Array.isArray(r.personalBook)) {
                    bucket = r.personalBook; // legacy (pre-profile) data: migrate once into the default bucket
                    try { chrome.storage.local.set({ [storageKey]: bucket }); } catch (_) {}
                }
                globalThis.__personalBooks[profile] = bucket || {};
                if (!globalThis.__personalBookLoaded || typeof globalThis.__personalBookLoaded !== 'object') globalThis.__personalBookLoaded = {};
                globalThis.__personalBookLoaded[profile] = true;
            } catch (_) {}
        });
        if (chrome.storage && chrome.storage.onChanged && !globalThis.__personalBookListener) {
            globalThis.__personalBookListener = true;
            chrome.storage.onChanged.addListener((changes, area) => {
                if (area !== 'local') return;
                try {
                    if (!globalThis.__personalBooks || typeof globalThis.__personalBooks !== 'object') globalThis.__personalBooks = {};
                    for (const key of Object.keys(changes)) {
                        if (key === 'personalBook' && changes[key] && changes[key].newValue) {
                            globalThis.__personalBooks['default'] = changes[key].newValue;
                        } else if (key.startsWith('personalBook:') && changes[key] && changes[key].newValue) {
                            globalThis.__personalBooks[key.slice('personalBook:'.length)] = changes[key].newValue;
                        }
                    }
                } catch (_) {}
            });
        }
    } catch (_) {
        try {
            if (!globalThis.__personalBooks || typeof globalThis.__personalBooks !== 'object') globalThis.__personalBooks = {};
            if (!globalThis.__personalBooks[profile]) globalThis.__personalBooks[profile] = {};
        } catch (__){}
    }
}

function initEngine() {
    loadOpeningBook();
    loadPlayerProfiles();
    loadPersonalBook();
    if (engineWorker) return;

    const scriptPath = '../lib/stockfish/stockfish.js';

    try {
        engineWorker = new Worker(scriptPath);

        const handleWorkerFailure = (err) => {
            const msg = (err && err.message) ? err.message : 'Stockfish worker error';
            console.error('Offscreen Worker Failure:', msg);
            if (activeRequestId) {
                chrome.runtime.sendMessage({
                    type: 'ENGINE_RESPONSE',
                    requestId: activeRequestId,
                    error: msg
                }).catch(() => {});
            }
            lastEngineError = msg;
            isSearching = false;
            discardBestmoveCount = 0;
            try { engineWorker && engineWorker.terminate(); } catch (_) {}
            engineWorker = null;
        };

        engineWorker.onerror = handleWorkerFailure;
        engineWorker.onmessageerror = handleWorkerFailure;

        engineWorker.onmessage = (e) => {
            const msg = e.data;
            if (typeof msg !== 'string') return;

            // 0. Perft collection (used to enumerate legal moves for Maia3 policy)
            if (perftCollector) {
                // Stale collector from a superseded request: resolve [] now, never overwrite new state.
                if (perftCollector.seq !== null && perftCollector.seq !== undefined && perftCollector.seq !== analysisSeq) {
                    const stale = perftCollector; perftCollector = null;
                    try { stale.resolve([]); } catch (_) {}
                    return;
                }
                if (msg.startsWith('bestmove')) {
                    // stale bestmove from a stopped search: consume it so it is not discarded later
                    if (discardBestmoveCount > 0) discardBestmoveCount -= 1;
                    return;
                }
                const mm = msg.match(/^([a-h][1-8][a-h][1-8][qrbn]?): (\d+)/);
                if (mm) { perftCollector.moves.push(mm[1]); return; }
                if (msg.startsWith('Nodes searched:')) {
                    const c = perftCollector; perftCollector = null;
                    c.resolve(c.moves); return;
                }
                // drop all other output (stale info lines from a stopped search must not pollute caches)
                return;
            }

            // 1. Parse MultiPV info lines + engine stats
            if (msg.startsWith('info ') && !msg.startsWith('info string')) {
                const depthM = msg.match(/\bdepth (\d+)/);
                const nodesM = msg.match(/\bnodes (\d+)/);
                const npsM = msg.match(/\bnps (\d+)/);
                const hashM = msg.match(/\bhashfull (\d+)/);
                const timeM = msg.match(/\btime (\d+)/);
                if (depthM) latestStats.depth = Math.max(latestStats.depth, parseInt(depthM[1], 10));
                if (nodesM) latestStats.nodes = parseInt(nodesM[1], 10);
                if (npsM) latestStats.nps = parseInt(npsM[1], 10);
                if (hashM) latestStats.hashfull = parseInt(hashM[1], 10);
                if (timeM) latestStats.time = parseInt(timeM[1], 10);

                if (msg.includes('multipv') && msg.includes(' pv ')) {
                    const mpvMatch = msg.match(/\bmultipv (\d+)/);
                    const pvMatch = msg.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?(?: [a-h][1-8][a-h][1-8][qrbn]?){0,5})/);
                    if (mpvMatch && pvMatch) {
                        const rank = parseInt(mpvMatch[1], 10);
                        const pvMoves = pvMatch[1].split(/\s+/);
                        const firstMove = pvMoves[0];
                        let cp = null;
                        let mate = null;
                        const cpMatch = msg.match(/score cp (-?\d+)/);
                        const mateMatch = msg.match(/score mate (-?\d+)/);
                        if (cpMatch) cp = parseInt(cpMatch[1], 10);
                        if (mateMatch) mate = parseInt(mateMatch[1], 10);
                        const entry = {
                            move: firstMove,
                            cp,
                            mate,
                            pv: pvMoves.join(' '),
                            depth: depthM ? parseInt(depthM[1], 10) : 0
                        };
                        if (verifyActive) {
                            if (rank >= 1) verifyMaps.byRank[rank] = entry;
                        } else {
                            if (rank >= 1 && rank <= 20) {
                                allMovesCache[rank] = entry;
                            }
                            if (rank >= 1 && rank <= Math.max(3, currentTopLimit)) {
                                topMovesCache[rank] = entry;
                            }
                        }
                    }
                }
            }

            // 1b. Parse HumanLayer classification summary
            if (msg.startsWith('info string human')) {
                const moveMatch = msg.match(/move=([a-h][1-8][a-h][1-8][qrbn]?)/);
                const lossMatch = msg.match(/loss=(\d+)/);
                const classMatch = msg.match(/class=([a-z-]+)/);
                const evalMatch = msg.match(/sf_eval=(-?\d+)/);
                const accMatch = msg.match(/cc_acc=([\d.]+)/);
                const capRawMatch = msg.match(/capraw=(\d+)/);
                const capLossMatch = msg.match(/caploss=(\d+)/);
                if (moveMatch && !ignoreHumanInfo) {
                    lastHumanInfo = {
                        move: moveMatch[1],
                        loss: lossMatch ? parseInt(lossMatch[1], 10) : 0,
                        classification: classMatch ? classMatch[1] : 'best',
                        cp: evalMatch ? parseInt(evalMatch[1], 10) : null,
                        chessAcc: accMatch ? Number(accMatch[1]) : null,
                        capRaw: capRawMatch ? parseInt(capRawMatch[1], 10) : null,
                        capLoss: capLossMatch ? parseInt(capLossMatch[1], 10) : null
                    };
                }
            }

            // 2. Handle Best Move (guard against stale bestmove from stopped search)
            if (msg.startsWith('bestmove')) {
                if (discardBestmoveCount > 0) {
                    discardBestmoveCount -= 1;
                    return;
                }
                const bestMove = msg.split(' ')[1];
                const ctx = stageCtx;
                const stage = searchStage;
                if (stage === 'verify' && ctx) {
                    handleVerifyBestmove(bestMove, ctx, msg);
                    return;
                }
                isSearching = false;
                if (stage === 'cand' && ctx) {
                    handleCandidateBestmove(bestMove, ctx, msg);
                    return;
                }
                // Fallback (no staged context, e.g. legacy direct search)
                const rawTop = Object.keys(topMovesCache)
                    .map(k => parseInt(k, 10))
                    .sort((a, b) => a - b)
                    .map(k => topMovesCache[k])
                    .filter(Boolean);
                const allRankedEntries = Object.keys(allMovesCache)
                    .map(k => ({ rank: parseInt(k, 10), ...allMovesCache[k] }))
                    .sort((a, b) => a.rank - b.rank);
                finalizeEngineResponse(bestMove, { rawTop, allRankedEntries, humanInfo: lastHumanInfo, ctx: null });
            }
        };

        currentSkillLevel = 20;
        currentMultiPV = 3;
        currentThreads = 1;
        currentHash = 32;
        currentContempt = 0;
        currentHumanMode = 'human';
        lastEngineError = null;
        engineWorker.postMessage('uci');
        engineWorker.postMessage('setoption name UCI_Chess960 value false');
        engineWorker.postMessage('setoption name Skill Level value 20');
        engineWorker.postMessage('setoption name MultiPV value 3');
        engineWorker.postMessage('setoption name Threads value 1');
        engineWorker.postMessage('setoption name Hash value 32');
        engineWorker.postMessage('setoption name UCI_LimitStrength value false');
        engineWorker.postMessage('setoption name Move Overhead value 10');
        engineWorker.postMessage('setoption name Contempt value 0');

    } catch (e) {
        lastEngineError = (e && e.message) ? e.message : String(e);
        console.error("Offscreen Worker Error:", e);
        if (activeRequestId) {
            chrome.runtime.sendMessage({
                type: 'ENGINE_RESPONSE',
                requestId: activeRequestId,
                error: lastEngineError
            }).catch(() => {});
        }
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'INIT_ENGINE') {
        initEngine();
        if (sendResponse) sendResponse({ ready: Boolean(engineWorker) });
        return true;
    } else if (request.type === 'MAIA_POLICY') {
        maiaPolicy(request.fen, request.eloSelf, request.eloOppo, request.legalUci, request.topN || 12)
            .then((moves) => sendResponse({ moves, error: null }))
            .catch((e) => sendResponse({ moves: [], error: String(e && e.message || e) }));
        return true;
    } else if (request.type === 'OTTER_POLICY') {
        otterPolicy(request.fen, request.eloSelf, request.eloOppo, request.legalUci, request.topN || 12, {
            timeControl: request.timeControl,
            clockFraction: request.clockFraction,
            historyUci: request.historyUci
        })
            .then((moves) => sendResponse({ moves, error: null }))
            .catch((e) => sendResponse({ moves: [], error: String(e && e.message || e) }));
        return true;
    } else if (request.type === 'OTTER_PREWARM') {
        try {
            if (otterAvailable() && !isSearching) {
                (async () => {
                    try {
                        await ensureOtter();
                        const legal = Array.isArray(request.legalUci) ? request.legalUci : null;
                        if (legal && legal.length && request.fen) {
                            const elo = Math.round(Number(request.eloSelf || 1500) || 1500);
                            await otterPolicy(request.fen, elo, elo, legal, 16, {
                                timeControl: request.timeControl,
                                clockFraction: request.clockFraction,
                                historyUci: request.historyUci
                            });
                        }
                    } catch (_) {}
                })();
            }
        } catch (_) {}
        if (sendResponse) sendResponse({ ok: true });
        return true;
    } else if (request.type === 'OPP_TURN_PREWARM') {
        // Background pre-warm of Maia session/policy while it is the opponent's turn.
        // Purely best-effort: no engine search, no response needed.
        try {
            if (maiaAvailable() && request.fen && !isSearching) {
                const legal = Array.isArray(request.legalUci) ? request.legalUci : null;
                (async () => {
                    try {
                        await ensureMaia();
                        let moves = legal;
                        if (!moves || !moves.length) moves = await collectLegalMoves(request.fen, analysisSeq);
                        if (moves && moves.length) {
                            const elo = Math.round(Number(request.eloSelf || 1500) || 1500);
                            await maiaPolicy(request.fen, elo, elo, moves, 16);
                        }
                    } catch (_) {}
                })();
            }
        } catch (_) {}
        if (sendResponse) sendResponse({ ok: true });
        return true;
    } else if (request.type === 'GET_ENGINE_STATUS' || request.type === 'GET_ENGINE_STATUS_OFFSCREEN') {
        if (maiaAvailable() && !maiaReady && (!maiaRetryAt || Date.now() >= maiaRetryAt)) { ensureMaia().catch(() => {}); }
        if (sendResponse) sendResponse({
            ready: Boolean(engineWorker),
            searching: Boolean(isSearching),
            error: lastEngineError,
            maia: maiaAvailable(),
            maiaReady: Boolean(maiaReady),
            maiaError: maiaLastError,
            maiaEp: (typeof Maia3Engine !== 'undefined' && Maia3Engine && Maia3Engine.executionProvider) ? Maia3Engine.executionProvider() : null,
            otter: otterAvailable(),
            otterReady: Boolean(otterReady),
            otterError: otterLastError,
            otterEp: (typeof OtterEngine !== 'undefined' && OtterEngine && OtterEngine.executionProvider) ? OtterEngine.executionProvider() : null,
            stats: {
                depth: latestStats.depth,
                nodes: latestStats.nodes,
                nps: latestStats.nps,
                bookHit: lastBookHitFlag,
                clockSelfMs: latestStats.clockSelfMs ?? null,
                clockOppMs: latestStats.clockOppMs ?? null
            }
        });
        return true;
    } else if (request.type === 'ENGINE_IDLE_OFFSCREEN') {
        // Solver disabled: free the heavy stuff (Stockfish worker ~few MB + Maia session ~tens of MB).
        try { if (engineWorker) { if (isSearching) engineWorker.postMessage('stop'); engineWorker.terminate(); } } catch (_) {}
        engineWorker = null;
        isSearching = false;
        discardBestmoveCount = 0;
        cancelPerftCollector();
        resetSearchCaches();
        lastBookHitFlag = false;
        if (maiaAvailable() && typeof Maia3Engine.dispose === 'function') {
            try { Maia3Engine.dispose(); } catch (_) {}
        }
        maiaReady = null;
        maiaRetryAt = 0;
        if (otterAvailable() && typeof OtterEngine.dispose === 'function') {
            try { OtterEngine.dispose(); } catch (_) {}
        }
        otterReady = null;
        otterRetryAt = 0;
        // Stockfish re-inits lazily on the next ANALYSIS (initEngine is called when engineWorker is null).
    } else if (request.type === 'CANCEL_OFFSCREEN') {
        // Bug #6 fix: cancel timed-out search cleanly
        if (engineWorker && isSearching && (!request.requestId || request.requestId === activeRequestId)) {
            if (activeDebugMode) {
                console.log('[Solver Debug] Cancelling timed-out search:', request.requestId);
            }
            discardBestmoveCount += 1;
            isSearching = false;
            try { engineWorker.postMessage('stop'); } catch (_) {}
        }
    } else if (request.type === 'ANALYZE_OFFSCREEN') {
        if (!engineWorker) initEngine();
        if (!engineWorker) {
            if (request.requestId) {
                chrome.runtime.sendMessage({
                    type: 'ENGINE_RESPONSE',
                    requestId: request.requestId,
                    error: lastEngineError || 'Stockfish worker not ready'
                }).catch(() => {});
            }
            return;
        }

        const mode = request.speedMode || 'human';
        const useBook = request.openingBookEnabled !== undefined ? Boolean(request.openingBookEnabled) : true;
        const deterministic = Boolean(request.deterministicMode);
        activeDebugMode = Boolean(request.debugMode);
        activeRequestId = request.requestId || null;
        activeSearchFen = request.fen || '';
        activeSearchMode = mode;
        activeThresholds = request.engineOptions?.thresholds || DEFAULT_THRESHOLDS;
        // New request supersedes any in-flight async work (perft/Maia): bump the sequence
        // token and resolve a stale perft collector immediately instead of hanging it.
        const mySeq = ++analysisSeq;
        if (perftCollector) cancelPerftCollector();
        const profileName = normalizeProfileName(request.profileName);
        try {
            if (!globalThis.__personalBookLoaded || !globalThis.__personalBookLoaded[profileName]) loadPersonalBook(profileName);
        } catch (_) {}

        // If a previous search is still running, discard its upcoming bestmove
        if (isSearching) {
            discardBestmoveCount += 1;
            engineWorker.postMessage('stop');
            isSearching = false;
        }
        resetSearchCaches();
        // A stopped search (play / verify stage) must never leak its bestmove into the new request.
        stageCtx = null;
        verifyActive = false;
        searchStage = 'idle';

        // Accuracy calibration flags must be known before the book lookup (book bypasses the target).
        const calibOn = (mode === 'human' || mode === 'blitz' || mode === 'bullet')
            && request.gameTargetAccuracy !== undefined && request.gameTargetAccuracy !== null && Number(request.gameTargetAccuracy) > 0;
        const bookRespectCalibration = request.bookRespectCalibration !== false;
        const skipBookForCalibration = calibOn && bookRespectCalibration;
        const bookPly = openingPhasePly(request.fen);
        // During calibration, book moves are only allowed in the very first opening plies
        // (<= 16 ply). They bypass the engine and are excluded from the accuracy average.
        const bookAllowedCalibration = !skipBookForCalibration || bookPly <= 16;

        // Per-game reset must happen BEFORE the book early-return, otherwise a game whose
        // first move comes from the book never resets calibration/book memory.
        if (request.calibrationReset) {
            if (engineWorker) {
                engineWorker.postMessage('ucinewgame');
                engineWorker.postMessage('setoption name MaiaPolicy value ');
            }
            lastGameBookLine = currentBookLine.slice();
            currentBookLine = [];
            recentBookByKey = {};
        }

        // Instant JSON Opening Book lookup (0ms, zero CPU) for non-analysis modes.
        if (useBook && mode !== 'analysis' && bookAllowedCalibration) {
            let bookHit = pickOpeningBookMove(request.fen, deterministic);
            // Personal opening: if the player (or this profile) has repeatedly played a move
            // in this opening position, prefer it — keeps the repertoire consistent per account.
            if (bookHit && !deterministic) {
                const pMove = pickPersonalBookMove(request.fen, false, profileName);
                if (pMove && bookHit.moveMeta && bookHit.moveMeta[pMove]) {
                    const shuffled = bookHit;
                    shuffled.bestMove = pMove;
                    if (!Array.isArray(shuffled.topMoves) || !shuffled.topMoves.includes(pMove)) {
                        shuffled.topMoves = [pMove].concat(shuffled.topMoves || []).slice(0, 3);
                    }
                }
            }
            if (bookHit) {
                // Remember the chosen opening move for this profile's personal repertoire.
                // Per-move weights are capped (PERSONAL_BOOK_WEIGHT_CAP) so repeated book
                // suggestions cannot indefinitely amplify themselves (feedback loop).
                try { savePersonalBookProgress(request.fen, bookHit.bestMove, profileName); } catch (_) {}
                if (activeDebugMode) {
                    console.log('[Solver Debug]', {
                        requestId: activeRequestId,
                        fen: activeSearchFen,
                        mode,
                        bookHit: true,
                        bestMove: bookHit.bestMove,
                        depth: 0
                    });
                }
                // Book moves carry no engine evaluation (cp null), so they are NOT
                // credited into the accuracy closed loop and reported chessAcc stays null.
                // Payload built by buildBookEngineResponse so bestClass/bestLoss agree
                // with moveMeta[bestMove] ('book' / null).
                chrome.runtime.sendMessage(buildBookEngineResponse(activeRequestId, bookHit)).catch(() => {});
                lastBookHitFlag = true;
                return;
            }
        }

        const numOr = (val, fallback) => {
            const n = Number(val);
            return (val === null || val === undefined || val === '' || !isFinite(n)) ? fallback : n;
        };
        const opts = request.engineOptions || {};
        let moveTime = 1200;
        let skillLevel = Math.max(0, Math.min(20, Math.round(numOr(opts.skillLevel, 20))));
        let targetAcc = Math.max(75, Math.min(98, numOr(request.humanTargetAccuracy, 87)));
        let humanMode = 'human';
        let multiPv = 8;
        let guardrail = (request.humanGuardrail !== null && request.humanGuardrail !== undefined && request.humanGuardrail !== '' && isFinite(Number(request.humanGuardrail)))
            ? Math.max(5, Math.min(2000, Number(request.humanGuardrail)))
            : null;
        let humanElo = Math.max(600, Math.min(3190, Math.round(numOr(request.humanElo, 3190))));

        if (mode === 'human') {
            moveTime = 1200;
            humanMode = 'human';
            multiPv = 8;
            if (guardrail === null) guardrail = Math.round(Math.max(20, Math.min(90, (98 - targetAcc) * 6)));
        } else if (mode === 'balance') {
            moveTime = 1100;
            targetAcc = 85;
            humanMode = 'balance';
            multiPv = 10;
            if (guardrail === null) guardrail = 140;
        } else if (mode === 'gm') {
            moveTime = 800;
            targetAcc = 95;
            humanMode = 'human';
            multiPv = 3;
            if (guardrail === null) guardrail = 35;
        } else if (mode === 'master') {
            moveTime = 1500;
            targetAcc = 92;
            humanMode = 'human';
            multiPv = 3;
            if (guardrail === null) guardrail = 40;
        } else if (mode === 'blitz') {
            // Blitz (3+0, 3+2): full hybrid pipeline (Maia + HumanLayer + calibration),
            // human-like think budget (~0.9s) and MultiPV 10 so accuracy matches the slider.
            moveTime = 900;
            humanMode = 'human';
            multiPv = 10;
            if (guardrail === null) guardrail = Math.round(Math.max(20, Math.min(90, (98 - targetAcc) * 6)));
        } else if (mode === 'bullet') {
            // Bullet (1+0, 1+1, 2+1): fastest human pipeline; still calibrated so accuracy matches slider.
            moveTime = 220;
            humanMode = 'human';
            multiPv = 6;
            if (guardrail === null) guardrail = Math.round(Math.max(28, Math.min(90, (98 - targetAcc) * 6)));
        } else if (mode === 'analysis') {
            moveTime = 2500;
            targetAcc = 98;
            humanMode = 'strong';
            multiPv = 3;
            if (guardrail === null) guardrail = 20;
        }

        if (opts.multiPv && isFinite(Number(opts.multiPv))) {
            multiPv = Math.max(1, Math.min(20, Number(opts.multiPv)));
        }
        activeCalibMultiPv = (mode === 'bullet') ? CALIB_MULTIPV_FAST : CALIB_MULTIPV;
        if (calibOn) multiPv = Math.max(multiPv, activeCalibMultiPv);
        multiPv = Math.max(1, Math.min(20, multiPv));
        if (opts.moveTime !== null && opts.moveTime !== undefined && opts.moveTime !== '' && isFinite(Number(opts.moveTime))) {
            moveTime = Math.max(100, Math.min(15000, Math.round(Number(opts.moveTime))));
        }
        // Clock-aware budget: never spend more than ~4% of our remaining clock, and go fast in scramble.
        // Ignore absurdly small readings (DOM animation / wrong element) so we never collapse to 120ms.
        const rawSelf = (request.timeSelfMs !== null && request.timeSelfMs !== undefined && isFinite(Number(request.timeSelfMs))) ? Number(request.timeSelfMs) : null;
        const rawOpp = (request.timeOppMs !== null && request.timeOppMs !== undefined && isFinite(Number(request.timeOppMs))) ? Number(request.timeOppMs) : null;
        const clockSelf = (rawSelf !== null && rawSelf >= 500 && rawSelf <= 24 * 3600 * 1000) ? rawSelf : null;
        const clockOpp = (rawOpp !== null && rawOpp >= 500 && rawOpp <= 24 * 3600 * 1000) ? rawOpp : null;
        const incMs = (request.timeIncMs !== null && request.timeIncMs !== undefined && isFinite(Number(request.timeIncMs)) && Number(request.timeIncMs) >= 0) ? Number(request.timeIncMs) : null;
        let clockClause = '';
        if (clockSelf !== null) {
            const budget = Math.max(120, Math.min(moveTime, Math.floor(clockSelf * 0.04)));
            if (clockSelf < 20000) moveTime = Math.max(120, Math.min(moveTime, Math.floor(clockSelf * 0.12)));
            else moveTime = budget;
            if (clockSelf < 10000) moveTime = Math.max(100, Math.min(moveTime, 900));
            if (clockSelf < 6000) moveTime = Math.max(80, Math.min(moveTime, Math.max(80, Math.floor(clockSelf * 0.10))));
            // Map perspective clocks to UCI colors by side to move (from the FEN).
            const fenTurn = String(request.fen || '').trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
            clockClause = uciClockClause(clockSelf, clockOpp, incMs, fenTurn);
        }
        // Blitz-only hard caps: keep thinking within a safe fraction of clock (scaled for
        // the ~0.9s hybrid budget; verification follows the same moveTime automatically).
        if (mode === 'blitz' && clockSelf !== null) {
            if (clockSelf < 25000) moveTime = Math.max(120, Math.min(moveTime, 450));
            if (clockSelf < 10000) moveTime = Math.max(100, Math.min(moveTime, 250));
            if (clockSelf < 5000) moveTime = Math.max(80, Math.min(moveTime, 140));
        }
        engineWorker.postMessage(`setoption name HumanClockSelf value ${Math.round(clockSelf || 0)}`);
        engineWorker.postMessage(`setoption name HumanClockIncMs value ${Math.round(incMs || 0)}`);
        const accStdOpt = (opts.gameAccStd !== null && opts.gameAccStd !== undefined && opts.gameAccStd !== '' && isFinite(Number(opts.gameAccStd)))
            ? Math.max(0, Math.min(12, Number(opts.gameAccStd))) : null;
        if (accStdOpt !== null) engineWorker.postMessage(`setoption name HumanGameAccStd value ${Math.round(accStdOpt * 10)}`);
        if (opts.style) engineWorker.postMessage(`setoption name HumanStyle value ${opts.style}`);
        // Player profile (empirical human-move support data): "player-<slug>" styles
        // carry fitted HumanLayer multipliers; always post them (1000 = neutral reset
        // when no profile/unknown slug) so a previous profile never leaks across requests.
        const playerSlug = (opts.style && String(opts.style).indexOf('player-') === 0) ? String(opts.style).slice(7) : null;
        const playerProfile = playerSlug ? getPlayerProfile(playerSlug) : null;
        const styleDropMilli = playerProfile ? Math.round((Number(playerProfile.drop_mul) || 1) * 1000) : 1000;
        const styleTempMilli = playerProfile ? Math.round((Number(playerProfile.temp_mul) || 1) * 1000) : 1000;
        const stylePolicyMilli = playerProfile ? Math.round((Number(playerProfile.policy_boost) || 1) * 1000) : 1000;
        engineWorker.postMessage(`setoption name HumanStyleDropMul value ${styleDropMilli}`);
        engineWorker.postMessage(`setoption name HumanStyleTempMul value ${styleTempMilli}`);
        engineWorker.postMessage(`setoption name HumanStylePolicyBoost value ${stylePolicyMilli}`);
        const humannessOpt = (opts.humanness !== null && opts.humanness !== undefined && opts.humanness !== '' && isFinite(Number(opts.humanness)))
            ? Math.max(0, Math.min(100, Math.round(Number(opts.humanness)))) : null;
        const rankTauOpt = (opts.rankTau !== null && opts.rankTau !== undefined && opts.rankTau !== '' && isFinite(Number(opts.rankTau)))
            ? Math.max(10, Math.min(500, Math.round(Number(opts.rankTau)))) : null;
        const temperatureOpt = (opts.temperature !== null && opts.temperature !== undefined && opts.temperature !== '' && isFinite(Number(opts.temperature)))
            ? Math.max(5, Math.min(500, Math.round(Number(opts.temperature)))) : null;
        const errorRateOpt = (opts.errorRate !== null && opts.errorRate !== undefined && opts.errorRate !== '' && isFinite(Number(opts.errorRate)))
            ? Math.max(0, Math.min(100, Math.round(Number(opts.errorRate)))) : null;
        const threads = Math.max(1, Math.min(8, Number(opts.threads ?? 1)));
        const hash = Math.max(16, Math.min(512, Number(opts.hash ?? 32)));
        const contempt = Math.max(-100, Math.min(100, Number(opts.contempt ?? 0)));

        if (threads !== currentThreads) {
            engineWorker.postMessage(`setoption name Threads value ${threads}`);
            currentThreads = threads;
        }
        if (hash !== currentHash) {
            engineWorker.postMessage(`setoption name Hash value ${hash}`);
            currentHash = hash;
        }
        if (contempt !== currentContempt) {
            engineWorker.postMessage(`setoption name Contempt value ${contempt}`);
            currentContempt = contempt;
        }
        if (humanMode !== currentHumanMode) {
            engineWorker.postMessage(`setoption name HumanMode value ${humanMode}`);
            currentHumanMode = humanMode;
        }
        if (multiPv !== currentMultiPV) {
            engineWorker.postMessage(`setoption name MultiPV value ${multiPv}`);
            currentMultiPV = multiPv;
        }
        if (skillLevel !== currentSkillLevel) {
            engineWorker.postMessage(`setoption name Skill Level value ${skillLevel}`);
            currentSkillLevel = skillLevel;
        }

        engineWorker.postMessage(`setoption name HumanTargetAccuracy value ${targetAcc}`);
        engineWorker.postMessage(`setoption name HumanElo value ${humanElo}`);
        engineWorker.postMessage(`setoption name HumanGuardrail value ${guardrail}`);
        const gameTarget = ((mode === 'human' || mode === 'blitz' || mode === 'bullet') && request.gameTargetAccuracy !== undefined && request.gameTargetAccuracy !== null && isFinite(Number(request.gameTargetAccuracy)) && Number(request.gameTargetAccuracy) > 0)
            ? Math.max(75, Math.min(98, Math.round(Number(request.gameTargetAccuracy))))
            : 0;
        engineWorker.postMessage(`setoption name HumanGameTargetAccuracy value ${gameTarget}`);
        if (humannessOpt !== null) engineWorker.postMessage(`setoption name Humanness value ${humannessOpt}`);
        if (rankTauOpt !== null) engineWorker.postMessage(`setoption name HumanRankTau value ${rankTauOpt}`);
        if (temperatureOpt !== null) engineWorker.postMessage(`setoption name HumanTemperature value ${temperatureOpt}`);
        if (errorRateOpt !== null) engineWorker.postMessage(`setoption name HumanErrorRate value ${errorRateOpt}`);
        if (opts.antiEngine !== undefined) engineWorker.postMessage(`setoption name HumanAntiEngine value ${opts.antiEngine ? 'true' : 'false'}`);
        if (opts.avoidBest !== undefined) engineWorker.postMessage(`setoption name HumanAvoidBest value ${opts.avoidBest ? 'true' : 'false'}`);
        if (opts.avoidTopN !== undefined && opts.avoidTopN !== null && isFinite(Number(opts.avoidTopN))) {
            engineWorker.postMessage(`setoption name HumanAvoidTopN value ${Math.max(0, Math.min(5, Math.round(Number(opts.avoidTopN))))}`);
        }
        if (opts.bestCapPercent !== undefined && opts.bestCapPercent !== null && isFinite(Number(opts.bestCapPercent))) {
            engineWorker.postMessage(`setoption name HumanBestCapPercent value ${Math.max(0, Math.min(100, Math.round(Number(opts.bestCapPercent))))}`);
        }
        const seed = deterministic ? hashStringToSeed(request.fen) : 0;
        engineWorker.postMessage(`setoption name HumanSeed value ${seed}`);

        const fenParts = String(request.fen || '').trim().split(/\s+/);
        if (fenParts.length < 4 || fenParts[0].split('/').length !== 8) {
            if (request.requestId) {
                chrome.runtime.sendMessage({
                    type: 'ENGINE_RESPONSE',
                    requestId: request.requestId,
                    error: 'Invalid FEN'
                }).catch(() => {});
            }
            return;
        }

        currentTopLimit = multiPv;
        activeMoveTime = moveTime;
        searchStage = 'cand';
        stageCtx = null;
        verifyActive = false;
        ignoreHumanInfo = false;
        searchStartTime = Date.now();

        const useMaia = (request.maiaEnabled !== false) && maiaAvailable() && mode !== 'strong' && mode !== 'analysis' && !deterministic;
        // Optional Maia model switch (5M default; 23M/79M if user dropped the file in src/lib/maia3/)
        if (useMaia && request.maiaModel && request.maiaModel !== 'otter-15m' && maiaAvailable() && typeof Maia3Engine.setModel === 'function') {
            if (appliedMaiaModel !== request.maiaModel) {
                appliedMaiaModel = request.maiaModel;
                maiaReady = null;
                maiaRetryAt = 0;
                maiaLastError = null;
                try { Maia3Engine.setModel(request.maiaModel); } catch (e) { maiaLastError = String(e && e.message || e); }
            }
        }
        // Otter (optional, opt-in via maiaModel === 'otter-15m'): skill-conditioned human policy.
        // Runs alongside Maia when request.otterPolicy is set; independent ORT session (auto-dispose on idle).
        const useOtter = useMaia && request.maiaModel === 'otter-15m' && otterAvailable();
        const otterTimeControl = request.timeControl || '600+0';
        const otterClockFraction = (request.timeControl && request.timeSelfMs) ? Math.max(0, Math.min(1, Number(request.timeSelfMs) / 600000)) : 0.5;
        const otterHistory = Array.isArray(request.historyUci) ? request.historyUci : [];
        const reqId = activeRequestId;
        const fen = request.fen;
        const eloSelf = Math.round(Number(request.maiaEloSelf || humanElo) || 1500);
        const eloOppo = Math.round(Number(request.maiaEloOppo || humanElo) || 1500);

        (async () => {
            let policyMoves = [];
            const useMaiaPolicy = useMaia && request.maiaModel !== 'otter-15m';
            if (useMaiaPolicy) {
                try {
                    let legal = Array.isArray(request.legalUci) && request.legalUci.length ? request.legalUci : null;
                    if (!legal) legal = await collectLegalMoves(fen, mySeq);
                    if (mySeq !== analysisSeq) return; // superseded while collecting legal moves
                    if (legal && legal.length) {
                        if (mode === 'blitz') {
                            // Blitz uses the same Maia prior as human mode. Keep only a generous
                            // safety timeout (1.5s) for a hung WASM inference; normal inference
                            // finishes well inside it, so the prior is not silently dropped.
                            const timeoutMs = 1500;
                            const pm = await Promise.race([
                                maiaPolicy(fen, eloSelf, eloOppo, legal, 16),
                                new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs))
                            ]);
                            if (pm && pm.length) policyMoves = pm;
                        } else {
                            const pm = await maiaPolicy(fen, eloSelf, eloOppo, legal, 16);
                            if (pm && pm.length) policyMoves = pm;
                        }
                    }
                } catch (e) {
                    maiaLastError = String(e && e.message || e);
                }
            }
            // Otter: same-position human policy from the 15.3M-param Lichess policy network.
            let otterMoves = [];
            if (useOtter) {
                try {
                    let legal2 = Array.isArray(request.legalUci) && request.legalUci.length ? request.legalUci : null;
                    if (!legal2) legal2 = await collectLegalMoves(fen, mySeq);
                    if (mySeq !== analysisSeq) return;
                    if (legal2 && legal2.length) {
                        const om = await Promise.race([
                            otterPolicy(fen, eloSelf, eloOppo, legal2, 16, {
                                timeControl: otterTimeControl,
                                clockFraction: otterClockFraction,
                                historyUci: otterHistory
                            }),
                            new Promise((resolve) => setTimeout(() => resolve(null), 1500))
                        ]);
                        if (om && om.length) otterMoves = om;
                    }
                } catch (e) {
                    otterLastError = String(e && e.message || e);
                }
            }
            // stale request guard: only run search if this request is still the active one
            if ((reqId && activeRequestId && reqId !== activeRequestId) || mySeq !== analysisSeq) return;
            if (!engineWorker) {
                if (reqId) {
                    chrome.runtime.sendMessage({
                        type: 'ENGINE_RESPONSE',
                        requestId: reqId,
                        error: lastEngineError || 'Stockfish worker unavailable'
                    }).catch(() => {});
                }
                return;
            }
            // Reset stale verify state from a previous request BEFORE issuing new search
            // (fix race: reset must happen before engineWorker.postMessage below, not after awaits).
            verifyActive = false;
            stageCtx = null;
            ignoreHumanInfo = false;
            verifyMaps = { byRank: {} };
            searchStage = 'cand';
            resetSearchCaches();
            lastBookHitFlag = false;

            // Player-profile empirical prior: blend real human move frequencies for this
            // position into the active policy (fitted beta per player; the profile may carry
            // a separate Otter beta since the two networks have different priors). Also
            // supplies a policy when the network produced none (unavailable/timeout).
            if (playerProfile) {
                const emp = playerProfile.position_priors ? playerProfile.position_priors[profilePosKey(fen)] : null;
                policyMoves = blendMaiaWithEmpirical(policyMoves, emp, playerProfile.beta_empirical_blend);
                if (otterMoves.length) {
                    const otterBeta = playerProfile.beta_empirical_blend_otter != null
                        ? playerProfile.beta_empirical_blend_otter
                        : playerProfile.beta_empirical_blend;
                    const blended = blendMaiaWithEmpirical(otterMoves, emp, otterBeta);
                    if (blended && blended.length) otterMoves = blended;
                }
            }

            // Maia-3 is a human-move PRIOR, not a search filter: Stockfish searches ALL legal
            // moves (restoring full strength); HumanLayer then picks using policy+loss+calibration.
            // When Otter is enabled it is the skill-conditioned prior and takes precedence over Maia.
            const finalPolicy = otterMoves.length ? otterMoves : policyMoves;
            if (finalPolicy.length) {
                const payload = finalPolicy.map(m => `${m.move}:${Number(m.policy).toFixed(4)}`).join(',');
                engineWorker.postMessage(`setoption name MaiaPolicy value ${payload}`);
            } else {
                engineWorker.postMessage('setoption name MaiaPolicy value ');
            }
            // NOTE: do not zero discardBestmoveCount here. A stale bestmove from the stopped search may still arrive
            // after this point; the onmessage handler consumes it (decrement) before our new search's own bestmove.
            isSearching = true;
            searchStartTime = Date.now();
            engineWorker.postMessage(`position fen ${fen}`);
            latestStats.clockSelfMs = clockSelf;
            latestStats.clockOppMs = clockOpp;
            // Main search: single consistent time scheme — pure movetime from the
            // clock-aware budget above (never mixed with wtime/btime/winc/binc).
            engineWorker.postMessage(`go movetime ${moveTime}`);
            stageCtx = {
                requestId: reqId,
                fen,
                calibOn,
                gameTarget,
                targetAcc,
                guardrail,
                clockClause,
                moveTime,
                multiPv,
                candidateMultiPv: multiPv,
                mode,
                clockSelf,
                bestEntry: null
            };
        })();
    }
});

// Auto init
initEngine();

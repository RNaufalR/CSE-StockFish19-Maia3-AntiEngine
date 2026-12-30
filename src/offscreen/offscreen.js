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
let recentBookOpenings = [];
let maiaReady = null;
let maiaLastError = null;
let maiaLastAttemptAt = 0;
let maiaRetryAt = 0;
let perftCollector = null;
let appliedMaiaModel = null;
let lastBookHitFlag = false;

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

function hashStringToSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}

function pickOpeningBookMove(fen, deterministic) {
    if (!openingBook || !fen) return null;
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 3) return null;
    const key = `${parts[0]} ${parts[1]} ${parts[2]}`;
    const entries = openingBook[key];
    if (!entries || !entries.length) return null;

    let totalW = 0;
    for (const e of entries) totalW += (Number(e.w) || 1);
    const roll = deterministic ? ((hashStringToSeed(key) % 10000) / 10000) : Math.random();
    let r = roll * totalW;
    let chosen = entries[0].m;
    for (const e of entries) {
        r -= (Number(e.w) || 1);
        if (r <= 0) {
            chosen = e.m;
            break;
        }
    }
    // human variety: if this exact opening move was played very recently, re-roll once among alternatives
    if (!deterministic && entries.length > 1 && recentBookOpenings.includes(chosen) && Math.random() < 0.65) {
        const others = entries.filter(e => e.m !== chosen);
        let tw = 0;
        for (const e of others) tw += (Number(e.w) || 1);
        let rr = Math.random() * tw;
        for (const e of others) {
            rr -= (Number(e.w) || 1);
            if (rr <= 0) { chosen = e.m; break; }
        }
    }

    const topMoves = entries.slice(0, 3).map(e => e.m);
    if (!topMoves.includes(chosen)) {
        topMoves.unshift(chosen);
        if (topMoves.length > 3) topMoves.pop();
    }
    const moveMeta = {};
    for (const e of entries) {
        moveMeta[e.m] = {
            classification: 'book',
            loss: null,
            cp: null,
            mate: null,
            bookHit: true
        };
    }
    if (!deterministic && key.indexOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') === 0) {
        recentBookOpenings.push(chosen);
        if (recentBookOpenings.length > 12) recentBookOpenings.shift();
    }
    return { bestMove: chosen, topMoves, moveMeta, bookHit: true };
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

function collectLegalMoves(fen) {
    return new Promise((resolve) => {
        if (!engineWorker) { resolve([]); return; }
        // discard any stale bestmove from a previous search
        if (isSearching) {
            discardBestmoveCount += 1;
            try { engineWorker.postMessage('stop'); } catch (_) {}
            isSearching = false;
        }
        let done = false;
        const timer = setTimeout(() => {
            if (!done) { done = true; perftCollector = null; resolve([]); }
        }, 2500);
        perftCollector = {
            moves: [],
            resolve: (moves) => { if (done) return; done = true; clearTimeout(timer); resolve(Array.from(new Set(moves))); }
        };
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
    if (!fen || !uciMove || uciMove.length < 4) return false;
    const parts = fen.split(' ');
    const rows = parts[0].split('/');
    if (rows.length !== 8) return false;
    const turn = parts[1] === 'b' ? 'b' : 'w';
    const board = new Array(64);
    for (let r = 0; r < 8; r += 1) {
        let col = 0;
        for (const ch of rows[r]) {
            if (ch >= '1' && ch <= '8') col += parseInt(ch, 10);
            else { board[r * 8 + col] = ch; col += 1; }
        }
    }
    const f1 = uciMove.charCodeAt(0) - 97;
    const r1 = 8 - parseInt(uciMove[1], 10);
    const f2 = uciMove.charCodeAt(2) - 97;
    const r2 = 8 - parseInt(uciMove[3], 10);
    const mover = board[r1 * 8 + f1];
    if (!mover) return false;
    const vals = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 20000 };
    const mVal = vals[mover.toLowerCase()] || 0;
    if (mVal < 300 || mVal > 900) return false;
    const cap = board[r2 * 8 + f2];
    const cVal = cap ? (vals[cap.toLowerCase()] || 0) : 0;
    if (mVal - cVal < 200) return false;
    board[r2 * 8 + f2] = mover;
    board[r1 * 8 + f1] = undefined;
    const enemyUpper = turn === 'b';
    const isEnemy = (p) => Boolean(p && (enemyUpper ? (p >= 'A' && p <= 'Z') : (p >= 'a' && p <= 'z')));
    const pDir = enemyUpper ? 1 : -1;
    const pr = r2 + pDir;
    if (pr >= 0 && pr < 8) {
        if (f2 - 1 >= 0 && isEnemy(board[pr * 8 + f2 - 1]) && board[pr * 8 + f2 - 1].toLowerCase() === 'p') return true;
        if (f2 + 1 < 8 && isEnemy(board[pr * 8 + f2 + 1]) && board[pr * 8 + f2 + 1].toLowerCase() === 'p') return true;
    }
    return false;
}

function resetSearchCaches() {
    topMovesCache = {};
    allMovesCache = {};
    lastHumanInfo = null;
    latestStats = { depth: 0, nodes: 0, nps: 0, hashfull: 0, time: 0, pvLines: [] };
}

function initEngine() {
    loadOpeningBook();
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
                        if (rank >= 1 && rank <= 20) {
                            allMovesCache[rank] = entry;
                        }
                        if (rank >= 1 && rank <= Math.max(3, currentTopLimit)) {
                            topMovesCache[rank] = entry;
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
                if (moveMatch) {
                    lastHumanInfo = {
                        move: moveMatch[1],
                        loss: lossMatch ? parseInt(lossMatch[1], 10) : 0,
                        classification: classMatch ? classMatch[1] : 'best',
                        cp: evalMatch ? parseInt(evalMatch[1], 10) : null,
                        chessAcc: accMatch ? Number(accMatch[1]) : null
                    };
                }
            }

            // 2. Handle Best Move (guard against stale bestmove from stopped search)
            if (msg.startsWith('bestmove')) {
                if (discardBestmoveCount > 0) {
                    discardBestmoveCount -= 1;
                    return;
                }
                isSearching = false;
                const reqId = activeRequestId;
                const bestMove = msg.split(' ')[1];
                const rawTop = Object.keys(topMovesCache)
                    .map(k => parseInt(k, 10))
                    .sort((a, b) => a - b)
                    .map(k => topMovesCache[k])
                    .filter(Boolean);
                const allRankedEntries = Object.keys(allMovesCache)
                    .map(k => ({ rank: parseInt(k, 10), ...allMovesCache[k] }))
                    .sort((a, b) => a.rank - b.rank);

                const sortedByScore = allRankedEntries.slice().sort((a, b) => -compareScores(a, b));
                const bestEntry = sortedByScore[0] || { cp: null, mate: null };
                const secondEntry = sortedByScore[1] || null;

                const moveMeta = {};
                const attempts = rawTop.map(t => t.move);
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

                const bestClass = (lastHumanInfo && lastHumanInfo.move === bestMove && lastHumanInfo.classification)
                    ? lastHumanInfo.classification
                    : (moveMeta[bestMove]?.classification || 'best');
                const bestLoss = (lastHumanInfo && lastHumanInfo.move === bestMove)
                    ? lastHumanInfo.loss
                    : (moveMeta[bestMove]?.loss ?? 0);
                const bestMate = moveMeta[bestMove]?.mate ?? bestEntry.mate ?? null;
                const evalCp = bestMate !== null
                    ? null
                    : ((lastHumanInfo && lastHumanInfo.move === bestMove && lastHumanInfo.cp !== null)
                        ? lastHumanInfo.cp
                        : (moveMeta[bestMove]?.cp ?? bestEntry.cp));

                moveMeta[bestMove] = {
                    classification: bestClass,
                    loss: bestLoss,
                    cp: evalCp,
                    mate: bestMate,
                    pv: moveMeta[bestMove]?.pv || '',
                    chessAcc: (lastHumanInfo && lastHumanInfo.move === bestMove && lastHumanInfo.chessAcc !== null && lastHumanInfo.chessAcc !== undefined)
                        ? lastHumanInfo.chessAcc : (moveMeta[bestMove]?.chessAcc ?? null)
                };

                const pvLines = allRankedEntries.slice(0, 10).map(it => ({
                    rank: it.rank,
                    move: it.move,
                    cp: it.cp,
                    mate: it.mate,
                    pv: it.pv
                }));
                latestStats.time = latestStats.time || Math.max(0, Date.now() - searchStartTime);
                latestStats.pvLines = pvLines;

                if (activeDebugMode) {
                    console.log('[Solver Debug]', {
                        requestId: reqId,
                        fen: activeSearchFen,
                        mode: activeSearchMode,
                        bookHit: false,
                        bestMove,
                        bestClass,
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
                    engineStats: { ...latestStats }
                });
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
        perftCollector = null;
        resetSearchCaches();
        lastBookHitFlag = false;
        if (maiaAvailable() && typeof Maia3Engine.dispose === 'function') {
            try { Maia3Engine.dispose(); } catch (_) {}
        }
        maiaReady = null;
        maiaRetryAt = 0;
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

        // If a previous search is still running, discard its upcoming bestmove
        if (isSearching) {
            discardBestmoveCount += 1;
            engineWorker.postMessage('stop');
            isSearching = false;
        }
        resetSearchCaches();

        // Accuracy calibration flags must be known before the book lookup (book bypasses the target).
        const earlyTargetAcc = Math.max(75, Math.min(98, Number(request.humanTargetAccuracy ?? 87)));
        const calibOn = mode === 'human' && request.gameTargetAccuracy !== undefined && request.gameTargetAccuracy !== null && Number(request.gameTargetAccuracy) > 0;
        const bookRespectCalibration = request.bookRespectCalibration !== false;
        const skipBookForCalibration = calibOn && bookRespectCalibration;

        // Instant JSON Opening Book lookup (0ms, zero CPU) for non-analysis modes.
        // When accuracy calibration is active (target < 95), the static book would bypass the target entirely,
        // so book is skipped in favor of the calibrated pipeline unless the user opts out.
        if (useBook && mode !== 'analysis' && !skipBookForCalibration) {
            const bookHit = pickOpeningBookMove(request.fen, deterministic);
            if (bookHit) {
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
                chrome.runtime.sendMessage({
                    type: 'ENGINE_RESPONSE',
                    requestId: activeRequestId,
                    bestMove: bookHit.bestMove,
                    bestClass: 'best',
                    bestLoss: 0,
                    bestCp: null,
                    bestMate: null,
                    bookHit: true,
                    topMoves: bookHit.topMoves,
                    moveMeta: bookHit.moveMeta,
                    engineStats: { depth: 0, nodes: 0, nps: 0, hashfull: 0, time: 0, pvLines: [], bookHit: true }
                });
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
        if (calibOn && multiPv < 20) multiPv = 20;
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
            clockClause = ` wtime ${Math.round(clockSelf)}` + (clockOpp !== null ? ` btime ${Math.round(clockOpp)}` : '');
            if (incMs !== null) clockClause += ` winc ${Math.round(incMs)} binc ${Math.round(incMs)}`;
        }
        engineWorker.postMessage(`setoption name HumanClockSelf value ${Math.round(clockSelf || 0)}`);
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
        const gameTarget = (mode === 'human' && request.gameTargetAccuracy !== undefined && request.gameTargetAccuracy !== null && isFinite(Number(request.gameTargetAccuracy)) && Number(request.gameTargetAccuracy) > 0)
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

        if (request.calibrationReset) {
            engineWorker.postMessage('ucinewgame');
            engineWorker.postMessage('setoption name MaiaPolicy value ');
        }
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
        searchStartTime = Date.now();

        const useMaia = (request.maiaEnabled !== false) && maiaAvailable() && mode !== 'strong' && mode !== 'analysis' && !deterministic;
        // Optional Maia model switch (5M default; 23M/79M if user dropped the file in src/lib/maia3/)
        if (useMaia && request.maiaModel && maiaAvailable() && typeof Maia3Engine.setModel === 'function') {
            if (appliedMaiaModel !== request.maiaModel) {
                appliedMaiaModel = request.maiaModel;
                maiaReady = null;
                maiaRetryAt = 0;
                maiaLastError = null;
                try { Maia3Engine.setModel(request.maiaModel); } catch (e) { maiaLastError = String(e && e.message || e); }
            }
        }
        const reqId = activeRequestId;
        const fen = request.fen;
        const eloSelf = Math.round(Number(request.maiaEloSelf || humanElo) || 1500);
        const eloOppo = Math.round(Number(request.maiaEloOppo || humanElo) || 1500);

        (async () => {
            let policyMoves = [];
            if (useMaia) {
                try {
                    let legal = Array.isArray(request.legalUci) && request.legalUci.length ? request.legalUci : null;
                    if (!legal) legal = await collectLegalMoves(fen);
                    if (legal && legal.length) {
                        const pm = await maiaPolicy(fen, eloSelf, eloOppo, legal, 16);
                        if (pm && pm.length) policyMoves = pm;
                    }
                } catch (e) {
                    maiaLastError = String(e && e.message || e);
                }
            }
            // stale request guard: only run search if this request is still the active one
            if (reqId && activeRequestId && reqId !== activeRequestId) return;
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
            let searchMovesClause = '';
            if (policyMoves.length) {
                const payload = policyMoves.map(m => `${m.move}:${Number(m.policy).toFixed(4)}`).join(',');
                engineWorker.postMessage(`setoption name MaiaPolicy value ${payload}`);
                // Anti-engine gating: restrict SF to Maia's candidates (human-plausible set).
                // When accuracy calibration is active we need a wider loss spread to hit the target,
                // so we let SF evaluate the full legal set (MultiPV widened to >=12 above).
                if (!calibOn) {
                    const topN = Math.max(multiPv, Math.min(12, policyMoves.length));
                    const moves = policyMoves.slice(0, topN).map(m => m.move);
                    if (moves.length) searchMovesClause = ' searchmoves ' + moves.join(' ');
                }
            } else {
                engineWorker.postMessage('setoption name MaiaPolicy value ');
            }
            resetSearchCaches();
            lastBookHitFlag = false;
            // NOTE: do not zero discardBestmoveCount here. A stale bestmove from the stopped search may still arrive
            // after this point; the onmessage handler consumes it (decrement) before our new search's own bestmove.
            isSearching = true;
            searchStartTime = Date.now();
            engineWorker.postMessage(`position fen ${fen}`);
            latestStats.clockSelfMs = clockSelf;
            latestStats.clockOppMs = clockOpp;
            engineWorker.postMessage(`go movetime ${moveTime}${searchMovesClause}${clockClause}`);
        })();
    }
});

// Auto init
initEngine();

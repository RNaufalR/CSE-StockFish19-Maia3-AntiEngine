// Background Service Worker (Manifest V3)
const DEFAULT_SPEED_MODE = 'human';
const REQUEST_TIMEOUT_MS = 30000;
const pendingRequests = new Map();
let requestCounter = 0;
let offscreenPromise = null;

// Initialize Offscreen Document (Bug #5 fix: singleton promise prevents duplicate createDocument)
function ensureOffscreenDocument() {
    if (offscreenPromise) return offscreenPromise;
    offscreenPromise = (async () => {
        const existingContexts = await chrome.runtime.getContexts({
            contextTypes: ['OFFSCREEN_DOCUMENT'],
        });
        if (existingContexts.length > 0) return;
        await chrome.offscreen.createDocument({
            url: 'src/offscreen/offscreen.html',
            reasons: ['WORKERS'],
            justification: 'Stockfish Worker for Chess Analysis',
        });
    })().catch((err) => {
        offscreenPromise = null;
        throw err;
    });
    return offscreenPromise;
}

function resolvePending(requestId, payload) {
    const entry = pendingRequests.get(requestId);
    if (!entry) return false;
    clearTimeout(entry.timer);
    pendingRequests.delete(requestId);
    try {
        entry.callback(payload);
    } catch (e) {
        console.warn('ServiceWorker: sendResponse failed', e);
    }
    return true;
}

// Listen for analysis requests
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === "ANALYZE_BOARD") {
        const requestId = request.requestId || `req_${Date.now()}_${++requestCounter}`;
        const timer = setTimeout(() => {
            // Bug #6 fix: notify offscreen to stop the timed-out search
            chrome.runtime.sendMessage({ type: 'CANCEL_OFFSCREEN', requestId }).catch(() => {});
            resolvePending(requestId, { error: 'timeout', requestId });
        }, REQUEST_TIMEOUT_MS);

        pendingRequests.set(requestId, { callback: sendResponse, timer });

        chrome.storage.local.get([
            'speedMode',
            'openingBookEnabled',
            'humanTargetAccuracy',
            'humanElo',
            'humanGuardrail',
            'deterministicMode',
            'debugMode',
            'engineThreads',
            'engineHash',
            'engineMultiPv',
            'engineSkillLevel',
            'engineContempt',
            'classThresholds',
            'humanHumanness',
            'humanRankTau',
            'humanTemperature',
            'humanAntiEngine',
            'humanAvoidBest',
            'humanAvoidTopN',
            'humanBestCapPercent',
            'activeProfile',
            'humanErrorRate',
            'humanMoveTime',
            'maiaModel',
            'bookRespectCalibration',
            'humanStyle',
            'humanGameAccStd'
        ], (result) => {
            const speedMode = request.speedMode || result.speedMode || DEFAULT_SPEED_MODE;
            ensureOffscreenDocument()
                .then(() => {
                    chrome.runtime.sendMessage({
                        type: 'ANALYZE_OFFSCREEN',
                        requestId,
                        fen: request.fen,
                        speedMode,
                        openingBookEnabled: result.openingBookEnabled !== undefined ? Boolean(result.openingBookEnabled) : true,
                        humanTargetAccuracy: result.humanTargetAccuracy ?? 87,
                        gameTargetAccuracy: request.gameTargetAccuracy ?? 0,
                        profileName: result.activeProfile || 'default',
                        calibrationReset: Boolean(request.calibrationReset),
                        maiaEnabled: request.maiaEnabled !== undefined ? Boolean(request.maiaEnabled) : true,
                        maiaModel: result.maiaModel || 'maia3-5m.fp16.onnx',
                        timeControl: request.timeControl || null,
                        historyUci: Array.isArray(request.historyUci) ? request.historyUci : [],
                        bookRespectCalibration: result.bookRespectCalibration !== undefined ? Boolean(result.bookRespectCalibration) : true,
                        maiaEloSelf: request.maiaEloSelf ?? 1500,
                        maiaEloOppo: request.maiaEloOppo ?? 1500,
                        timeSelfMs: request.timeSelfMs ?? null,
                        timeOppMs: request.timeOppMs ?? null,
                        timeIncMs: request.timeIncMs ?? null,
                        humanElo: result.humanElo ?? 3190,
                        humanGuardrail: result.humanGuardrail ?? null,
                        deterministicMode: Boolean(result.deterministicMode),
                        debugMode: Boolean(result.debugMode),
                        engineOptions: {
                            threads: result.engineThreads ?? 1,
                            hash: result.engineHash ?? 32,
                            multiPv: result.engineMultiPv ?? null,
                            skillLevel: result.engineSkillLevel ?? 20,
                            contempt: result.engineContempt ?? 0,
                            thresholds: result.classThresholds || null,
                            humanness: result.humanHumanness ?? null,
                            rankTau: result.humanRankTau ?? null,
                            temperature: result.humanTemperature ?? null,
                            antiEngine: result.humanAntiEngine !== undefined ? Boolean(result.humanAntiEngine) : true,
                            avoidBest: result.humanAvoidBest !== undefined ? Boolean(result.humanAvoidBest) : true,
                            avoidTopN: result.humanAvoidTopN ?? 1,
                            bestCapPercent: result.humanBestCapPercent ?? 0,
                            errorRate: result.humanErrorRate ?? null,
                            moveTime: result.humanMoveTime ?? null,
                            style: result.humanStyle || 'balanced',
                            gameAccStd: result.humanGameAccStd ?? null
                        }
                    });
                })
                .catch((err) => {
                    resolvePending(requestId, { error: String(err), requestId });
                });
        });

        return true; // MESSAGE PORT OPEN
    }

    // Pre-warm Maia during opponent's turn (no response to content needed)
    if (request.type === "OPP_TURN_PREWARM") {
        chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).then((ctx) => {
            if (ctx && ctx.length) {
                chrome.runtime.sendMessage({
                    type: 'OPP_TURN_PREWARM',
                    fen: request.fen,
                    legalUci: request.legalUci || null,
                    eloSelf: request.eloSelf || 1500
                }).catch(() => {});
            }
        }).catch(() => {});
        return true;
    }

    // Engine idle: solver disabled -> release Stockfish worker + Maia session to free RAM
    if (request.type === "ENGINE_IDLE") {
        chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).then((ctx) => {
            if (ctx && ctx.length) chrome.runtime.sendMessage({ type: 'ENGINE_IDLE_OFFSCREEN' }).catch(() => {});
        }).catch(() => {});
        return true;
    }

    // Watchdog reset: stop any hung search in offscreen without cancelling pending requests
    if (request.type === "WATCHDOG_RESET") {
        ensureOffscreenDocument()
            .then(() => chrome.runtime.sendMessage({ type: 'CANCEL_OFFSCREEN', requestId: request.requestId || null }))
            .catch(() => {});
        return true;
    }

    // Relay engine status query to offscreen using a distinct type so the SW does not self-loop
    if (request.type === "GET_ENGINE_STATUS") {
        (async () => {
            try {
                const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
                if (!ctx || ctx.length === 0) {
                    sendResponse({ ready: false, searching: false, error: null, offscreen: false });
                    return;
                }
                const status = await chrome.runtime.sendMessage({ type: 'GET_ENGINE_STATUS_OFFSCREEN' });
                sendResponse(status || { ready: false, searching: false, error: null });
            } catch (err) {
                sendResponse({ ready: false, searching: false, error: String(err) });
            }
        })();
        return true;
    }

    // Listen for response from Offscreen
    if (request.type === "ENGINE_RESPONSE") {
        const requestId = request.requestId;
        if (requestId && pendingRequests.has(requestId)) {
            if (request.error) {
                resolvePending(requestId, { requestId, error: request.error });
            } else {
                resolvePending(requestId, {
                    requestId,
                    bestMove: request.bestMove,
                    bestClass: request.bestClass,
                    bestLoss: request.bestLoss,
                    bestCp: request.bestCp,
                    bestMate: request.bestMate ?? null,
                    bookHit: Boolean(request.bookHit),
                    topMoves: request.topMoves,
                    moveMeta: request.moveMeta,
                    engineStats: request.engineStats || null
                });
            }
        }
    }
});

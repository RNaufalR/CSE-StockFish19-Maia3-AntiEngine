

// --- Configuration & State ---
const DEFAULT_SPEED_MODE = 'human';
let isEnabled = false;
let isAutoMoveEnabled = false;
let isVisualsHidden = false;
let smartTimingEnabled = true;
let deterministicMode = false;
let debugMode = false;
let openingBookEnabled = true;
let observer = null;
let moveListObserver = null;
let moveListRetryTimer = null;
let boardRetryTimer = null;
let modalCloseTimer = null;
let autoMoveTimer = null;
let autoMoveWatchdog = null;
let restartTimer = null;
let halfmoveClock = 0;
let totalPlies = 0;
let urlInterval = null;
let historyHooked = false;
let popstateHandler = null;
let boardElement = null;
let moveListElement = null;
let lastFen = "";
let lastPositionKey = '';
let currentTurn = null; // Detected dynamically via DOM
let lastGrid = null;
let lastEnPassantSquare = '-';
let castlingLost = { K: false, Q: false, k: false, q: false };
let lastBookHit = false;
let lastBestMate = null;
let lastEngineStats = null;
let fenResultCache = new Map();
let clientReqCounter = 0;
let currentPlayerColor = 'w';
let gameTargetAccuracy = 0;
let humanTargetAccuracyForGame = 87;
let humanEloForGame = 1500;
let maiaEnabled = true;
let lastEvalHistory = [];
let lastEngineActivityAt = Date.now();
let lastEngineActivityKey = '';
let lastAnalysisResultKey = '';
let gameMoves = [];
let currentTimeControl = null;
let analysisPending = false;
let lastSentRequestId = '';
let analysisPendingSince = 0;
let engineReadyOnce = false;
let retryNotBefore = 0;
let gameFinalized = false;
let lastPrewarmFen = '';

// Delay Settings
let minDelay = 800;
let maxDelay = 2000;
let speedMode = DEFAULT_SPEED_MODE;

// --- Initialization ---

chrome.storage.local.get([
    'solverEnabled', 'autoMoveEnabled', 'hideVisuals', 'cModeEnabled',
    'minDelay', 'maxDelay', 'speedMode',
    'scoreboardEnabled', 'scoreboardMode', 'scoreboardWidth', 'evalIndicatorEnabled',
    'smartTimingEnabled', 'deterministicMode', 'debugMode', 'openingBookEnabled',
    'sessionStats', 'humanTargetAccuracy', 'humanElo', 'maiaEnabled'
], (result) => {
    cModeEnabled = Boolean(result.cModeEnabled);
    if (result.smartTimingEnabled !== undefined) smartTimingEnabled = Boolean(result.smartTimingEnabled);
    if (result.deterministicMode !== undefined) deterministicMode = Boolean(result.deterministicMode);
    if (result.debugMode !== undefined) debugMode = Boolean(result.debugMode);
    if (result.openingBookEnabled !== undefined) openingBookEnabled = Boolean(result.openingBookEnabled);
    if (result.humanTargetAccuracy !== undefined) humanTargetAccuracyForGame = Math.max(75, Math.min(98, Number(result.humanTargetAccuracy) || 87));
    if (result.humanElo !== undefined) humanEloForGame = Math.max(600, Math.min(3190, Number(result.humanElo) || 1500));
    if (result.maiaEnabled !== undefined) maiaEnabled = Boolean(result.maiaEnabled);
    if (result.sessionStats && typeof result.sessionStats === 'object') {
        sessionStats = { ...createEmptySessionStats(), ...result.sessionStats };
    }
    if (result.scoreboardEnabled !== undefined) {
        scoreboardPrefs.enabled = Boolean(result.scoreboardEnabled);
    }
    if (result.scoreboardMode) {
        scoreboardPrefs.mode = result.scoreboardMode === 'full' ? 'full' : 'minimal';
    }
    if (result.scoreboardWidth) {
        scoreboardPrefs.width = Math.max(115, Math.min(240, Number(result.scoreboardWidth) || 145));
    }
    if (result.evalIndicatorEnabled !== undefined) {
        scoreboardPrefs.evalEnabled = Boolean(result.evalIndicatorEnabled);
    }
    if (result.autoMoveEnabled) {
        isAutoMoveEnabled = true;
    }
    if (result.hideVisuals) {
        isVisualsHidden = true;
        updateScoreboardVisibility();
    }
    if (result.minDelay) minDelay = result.minDelay;
    if (result.maxDelay) maxDelay = result.maxDelay;
    if (result.speedMode) speedMode = result.speedMode;
    if (result.solverEnabled) {
        enableSolver();
    }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === "TOGGLE_SOLVER") {
        request.enabled ? enableSolver() : disableSolver();
    }
    if (request.type === "TOGGLE_AUTO_MOVE") {
        isAutoMoveEnabled = Boolean(request.enabled);
    }
    if (request.type === "TOGGLE_VISUALS") {
        isVisualsHidden = Boolean(request.hidden);
        updateScoreboardVisibility();
        if (isVisualsHidden) {
            removeHighlights();
        } else if (isEnabled) {
            lastFen = "";
            lastPositionKey = '';
            analyzeBoard();
        }
    }
    if (request.type === "TOGGLE_SCOREBOARD") {
        scoreboardPrefs.enabled = Boolean(request.enabled);
        saveScoreboardPrefs();
        if (scoreboardPrefs.enabled && isEnabled) {
            ensureScoreboard();
            updateScoreboardDOM();
        }
        updateScoreboardVisibility();
    }
    if (request.type === "UPDATE_SCOREBOARD_SETTINGS") {
        if (request.scoreboardMode) {
            scoreboardPrefs.mode = request.scoreboardMode === 'full' ? 'full' : 'minimal';
        }
        if (request.scoreboardWidth) {
            scoreboardPrefs.width = Math.max(115, Math.min(240, Number(request.scoreboardWidth) || 145));
        }
        if (request.evalIndicatorEnabled !== undefined) {
            scoreboardPrefs.evalEnabled = Boolean(request.evalIndicatorEnabled);
        }
        saveScoreboardPrefs();
        if (isEnabled && scoreboardPrefs.enabled) {
            ensureScoreboard();
            updateScoreboardDOM();
        }
    }
    if (request.type === "RESET_SCOREBOARD") {
        finalizeSessionGame();
        resetScoreboard();
    }
    if (request.type === "TOGGLE_CMODE") {
        cModeEnabled = Boolean(request.enabled);
        cModeMovesLeft = 0;
        console.log(`Solver: C-Mode ${cModeEnabled ? 'Enabled' : 'Disabled'}`);
    }
    if (request.type === "RESET_SOLVER") {
        console.log("Solver: Reset triggered from popup");
        forceRestart(Boolean(request.resetStats));
    }
    if (request.type === "UPDATE_ADVANCED_SETTINGS") {
        if (request.smartTimingEnabled !== undefined) smartTimingEnabled = Boolean(request.smartTimingEnabled);
        if (request.maiaEnabled !== undefined) { maiaEnabled = Boolean(request.maiaEnabled); fenResultCache.clear(); }
        if (request.deterministicMode !== undefined) {
            deterministicMode = Boolean(request.deterministicMode);
            fenResultCache.clear();
        }
        if (request.debugMode !== undefined) debugMode = Boolean(request.debugMode);
        if (request.openingBookEnabled !== undefined) {
            openingBookEnabled = Boolean(request.openingBookEnabled);
            fenResultCache.clear();
        }
    }
    if (request.type === "UPDATE_DELAY_SETTINGS") {
        minDelay = request.minDelay || 800;
        maxDelay = request.maxDelay || 2000;
        if (request.speedMode) {
            speedMode = request.speedMode;
            fenResultCache.clear();
        }
    }
    if (request.type === "COPY_PGN") {
        const pgn = buildPgnFromHistory();
        sendResponse({ pgn });
    }
});

// Bugs #8 & #9 fix: Live-sync Options changes & sessionStats resets from storage
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    let shouldClearCache = false;
    if (changes.autoMoveEnabled) isAutoMoveEnabled = Boolean(changes.autoMoveEnabled.newValue);
    if (changes.hideVisuals) {
        isVisualsHidden = Boolean(changes.hideVisuals.newValue);
        updateScoreboardVisibility();
        if (isVisualsHidden) removeHighlights();
    }
    if (changes.cModeEnabled) cModeEnabled = Boolean(changes.cModeEnabled.newValue);
    if (changes.solverEnabled) {
        if (changes.solverEnabled.newValue) enableSolver(); else disableSolver();
    }
    if (changes.minDelay && changes.minDelay.newValue !== undefined) minDelay = Number(changes.minDelay.newValue) || 800;
    if (changes.maxDelay && changes.maxDelay.newValue !== undefined) maxDelay = Number(changes.maxDelay.newValue) || 2000;
    if (changes.smartTimingEnabled) smartTimingEnabled = Boolean(changes.smartTimingEnabled.newValue);
    if (changes.deterministicMode) {
        deterministicMode = Boolean(changes.deterministicMode.newValue);
        shouldClearCache = true;
    }
    if (changes.debugMode) debugMode = Boolean(changes.debugMode.newValue);
    if (changes.openingBookEnabled) {
        openingBookEnabled = Boolean(changes.openingBookEnabled.newValue);
        shouldClearCache = true;
    }
    if (changes.speedMode && changes.speedMode.newValue) {
        speedMode = changes.speedMode.newValue;
        shouldClearCache = true;
    }
    if (changes.humanTargetAccuracy) {
        humanTargetAccuracyForGame = Math.max(75, Math.min(98, Number(changes.humanTargetAccuracy.newValue) || 87));
        if (initialHistoryFen) gameTargetAccuracy = humanTargetAccuracyForGame;
        shouldClearCache = true;
    }
    if (changes.humanElo) {
        humanEloForGame = Math.max(600, Math.min(3190, Number(changes.humanElo.newValue) || 1500));
        shouldClearCache = true;
    }
    if (changes.maiaEnabled) {
        maiaEnabled = Boolean(changes.maiaEnabled.newValue);
        shouldClearCache = true;
    }
    if (changes.humanGuardrail || changes.classThresholds) {
        shouldClearCache = true;
    }
    if (changes.sessionStats && changes.sessionStats.newValue) {
        sessionStats = { ...createEmptySessionStats(), ...changes.sessionStats.newValue };
    }
    if (changes.scoreboardEnabled) {
        scoreboardPrefs.enabled = Boolean(changes.scoreboardEnabled.newValue);
        saveScoreboardPrefs();
        if (scoreboardPrefs.enabled && isEnabled) ensureScoreboard();
        updateScoreboardVisibility();
        updateScoreboardDOM();
    }
    if (changes.scoreboardMode) {
        scoreboardPrefs.mode = changes.scoreboardMode.newValue === 'full' ? 'full' : 'minimal';
        saveScoreboardPrefs();
        updateScoreboardDOM();
    }
    if (changes.scoreboardWidth && changes.scoreboardWidth.newValue !== undefined) {
        scoreboardPrefs.width = Math.max(115, Math.min(240, Number(changes.scoreboardWidth.newValue) || 145));
        saveScoreboardPrefs();
        updateScoreboardDOM();
    }
    if (changes.evalIndicatorEnabled) {
        scoreboardPrefs.evalEnabled = Boolean(changes.evalIndicatorEnabled.newValue);
        saveScoreboardPrefs();
        updateScoreboardDOM();
    }
    if (shouldClearCache) {
        fenResultCache.clear();
    }
});

// --- Core Logic ---

function enableSolver() {
    if (isEnabled) return;
    isEnabled = true;

    if (scoreboardPrefs.enabled) {
        ensureScoreboard();
        updateScoreboardDOM();
    }
    startBoardObserver();
    startMoveListObserver();
    startPoller();
    startNewGameDetector();
}

function disableSolver() {
    isEnabled = false;
    // Close the current game record so nothing is lost when the solver is switched off mid-game.
    try {
        if (!gameFinalized && scoreboardTotalMoves > 0) {
            gameFinalized = true;
            finalizeSessionGame();
        }
    } catch (_) {}

    removeScoreboard();
    if (observer) {
        observer.disconnect();
        observer = null;
    }
    if (moveListObserver) {
        moveListObserver.disconnect();
        moveListObserver = null;
    }
    if (autoMoveTimer) {
        clearTimeout(autoMoveTimer);
        autoMoveTimer = null;
    }
    if (autoMoveWatchdog) {
        clearTimeout(autoMoveWatchdog);
        autoMoveWatchdog = null;
    }
    if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
    }
    if (boardRetryTimer) {
        clearTimeout(boardRetryTimer);
        boardRetryTimer = null;
    }
    if (moveListRetryTimer) {
        clearTimeout(moveListRetryTimer);
        moveListRetryTimer = null;
    }
    if (modalCloseTimer) {
        clearTimeout(modalCloseTimer);
        modalCloseTimer = null;
    }
    if (analysisDebounce) {
        clearTimeout(analysisDebounce);
        analysisDebounce = null;
    }
    if (urlInterval) {
        clearInterval(urlInterval);
        urlInterval = null;
    }
    if (newGameObserver) {
        newGameObserver.disconnect();
        newGameObserver = null;
    }
    if (popstateHandler) {
        window.removeEventListener('popstate', popstateHandler);
        popstateHandler = null;
    }
    stopPoller();
    removeHighlights();
    try { chrome.runtime.sendMessage({ type: 'ENGINE_IDLE' }).catch(() => {}); } catch (_) {}
}

// --- Watchers ---

// Pick the largest plausible board element (avoids mini-board previews / wrappers).
function pickLargestBoard(candidates) {
    let best = null;
    let bestArea = 0;
    for (const el of candidates || []) {
        if (!el || typeof el.getBoundingClientRect !== 'function') continue;
        const r = el.getBoundingClientRect();
        if (!r || !(r.width > 100) || !(r.height > 100)) continue;
        const area = r.width * r.height;
        if (area > bestArea) { bestArea = area; best = el; }
    }
    if (best) return best;
    return (candidates || []).find(b => b !== null) || null;
}

function startBoardObserver() {
    if (!isEnabled) return;
    if (boardRetryTimer) {
        clearTimeout(boardRetryTimer);
        boardRetryTimer = null;
    }
    let retryCount = 0;
    const maxRetries = 10;

    const findBoard = () => {
        boardRetryTimer = null;
        if (!isEnabled) return;
        retryCount++;


        // Narrow selectors only: real board custom elements first (largest wins),
        // then the two known layout fallbacks. Broad board-layout substring
        // matching (which also catches wrapper elements) is intentionally avoided.
        const preciseBoards = Array.from(document.querySelectorAll('chess-board, wc-chess-board'));
        boardElement = pickLargestBoard(preciseBoards);
        if (!boardElement) {
            const fallbackBoards = Array.from(document.querySelectorAll('#board-layout-chessboard, .board'));
            boardElement = pickLargestBoard(fallbackBoards);
        }

        if (boardElement) {
            console.log("Solver: ✅ Board Found");

            // Clear any old observer
            if (observer) observer.disconnect();

            observer = new MutationObserver(handleBoardMutation);
            observer.observe(boardElement, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class']
            });

            // Reset extensionContextBroken flag on successful board detection
            extensionContextBroken = false;

            // Remove refresh warning if it exists
            const warning = document.getElementById('solver-refresh-warning');
            if (warning) warning.remove();

            // Wait for game over modal to close with polling retry
            let modalCheckAttempts = 0;
            if (modalCloseTimer) clearTimeout(modalCloseTimer);
            const waitForModalClose = () => {
                modalCloseTimer = null;
                if (!isEnabled) return;
                modalCheckAttempts++;
                if (!isGameOver()) {
                    console.log("Solver: Ready");
                    analyzeBoard();
                } else if (modalCheckAttempts < 10) {
                    modalCloseTimer = setTimeout(waitForModalClose, 500);
                }
            };
            modalCloseTimer = setTimeout(waitForModalClose, 500);
        } else if (retryCount < maxRetries && isEnabled) {
            boardRetryTimer = setTimeout(findBoard, retryCount * 500); // Exponential backoff
        } else if (isEnabled) {
            console.error("Solver: ❌ Board not found after max retries! Try refreshing.");
        }
    };
    findBoard();
}

function startMoveListObserver() {
    if (moveListRetryTimer) {
        clearTimeout(moveListRetryTimer);
        moveListRetryTimer = null;
    }
    let retries = 0;
    const maxRetries = 10;
    const findMoveList = () => {
        moveListRetryTimer = null;
        if (!isEnabled) return;
        const list = document.querySelector('vertical-move-list') || document.querySelector('.move-list') || document.querySelector('div[class*="move-list"]');
        if (list) {
            if (moveListObserver) moveListObserver.disconnect();
            moveListElement = list;
            moveListObserver = new MutationObserver(() => {
                handleBoardMutation();
            });
            moveListObserver.observe(list, {
                childList: true,
                subtree: true,
                attributes: true,
                characterData: true
            });
        } else if (++retries < maxRetries) {
            moveListRetryTimer = setTimeout(findMoveList, 2000);
        }
    };
    findMoveList();
}

let pollerInterval = null;
function startPoller() {
    if (pollerInterval) clearInterval(pollerInterval);
    // Poll every 1s to check if we are stuck (Turn is ours but we haven't acted?)
    pollerInterval = setInterval(() => {
        if (!isEnabled || !boardElement) return;

        // Fast DOM check
        const domTurn = detectTurnFromDOM();
        const playerColor = getPlayerColor();
        if (!playerColor) return;

        const myTurn = (domTurn ? domTurn === playerColor : currentTurn === playerColor);
        if (!myTurn) return;
        // Watchdog: if our turn has been waiting > 12s without any engine activity for this position,
        // clear stale state and re-analyze (self-healing against hung searches / lost responses).
        const stuckFor = Date.now() - lastEngineActivityAt;
        const pendingFor = analysisPending ? (Date.now() - analysisPendingSince) : 0;
        // Grace: first Maia load (10MB ONNX + 11MB WASM + warm-up) can take 20-30s on slow devices.
        const inFlightLimit = engineReadyOnce ? 20000 : 60000;
        const idleLimit = engineReadyOnce ? 15000 : 45000;
        const stuckIdle = !analysisPending && stuckFor > idleLimit;
        const stuckInFlight = analysisPending && pendingFor > inFlightLimit;
        if ((stuckIdle || stuckInFlight) && !autoMoveTimer && !autoMoveWatchdog && lastPositionKey && lastPositionKey === lastEngineActivityKey && lastAnalysisResultKey !== lastPositionKey) {
            console.warn('Solver: Watchdog — no engine activity for ' + Math.round((stuckInFlight ? pendingFor : stuckFor) / 1000) + 's, retrying analysis');
            analysisPending = false;
            lastFen = '';
            lastEngineActivityAt = Date.now();
            lastEngineActivityKey = '';
            retryNotBefore = Date.now() + 1000;
            if (chrome.runtime && chrome.runtime.sendMessage) {
                chrome.runtime.sendMessage({ type: 'WATCHDOG_RESET', requestId: lastSentRequestId }).catch(() => {});
            }
            analyzeBoard();
            return;
        }
        // Stuck without analysis (e.g. engine timeout/failed response): retry when no timer is pending
        // and the retry backoff window has passed (prevents a hot loop while Maia/wasm is still loading).
        if (!lastFen && !autoMoveTimer && Date.now() >= retryNotBefore) {
            analyzeBoard();
            return;
        }
        if (domTurn && domTurn === playerColor && currentTurn !== playerColor) {
            analyzeBoard();
        }
    }, 1000);
}

// Helper to check if Game Over modal is actually visible
function isGameOver() {
    // Only check very specific modals that are actual game-over indicators
    // Avoid broad selectors like div[class*="game-over"] which cause false positives

    // Method 1: Check for Chess.com specific game-over modal
    const gameOverModal = document.querySelector('.game-over-modal, .modal-game-over');
    if (gameOverModal) {
        const style = window.getComputedStyle(gameOverModal);
        if (style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') {
            return true;
        }
    }

    // Method 2: Check for result text on board (e.g., "White wins", "Black wins", "Draw")
    const resultElement = document.querySelector('.game-result, [class*="result-component"]');
    if (resultElement && resultElement.offsetParent !== null) {
        return true;
    }

    return false;
}

function stopPoller() {
    if (pollerInterval) clearInterval(pollerInterval);
    pollerInterval = null;
}

// NEW: Detect new game starts (URL pathname change or board element replaced)
let lastPathname = location.pathname;
let newGameObserver = null;
let newGameObserverTimer = null; // debounce/coalesce body-subtree mutation bursts

function forceRestart(resetStats = false) {
    console.log("Solver: 🔄 Restarting...", resetStats ? "(reset stats)" : "(keep stats)");

    // Clear board/sync state without forcing white turn
    boardElement = null;
    moveListElement = null;
    lastFen = "";
    lastPositionKey = '';
    lastAnalysisResultKey = '';
    analysisPending = false;
    lastGrid = null;
    currentTurn = null;
    extensionContextBroken = false;
    fenResultCache.clear();
    if (resetStats) {
        lastEnPassantSquare = '-';
        castlingLost = { K: false, Q: false, k: false, q: false };
        halfmoveClock = 0;
        totalPlies = 0;
        resetScoreboard();
    }

    // Clear observers & timers
    if (observer) observer.disconnect();
    if (moveListObserver) moveListObserver.disconnect();
    if (autoMoveTimer) {
        clearTimeout(autoMoveTimer);
        autoMoveTimer = null;
    }
    if (boardRetryTimer) {
        clearTimeout(boardRetryTimer);
        boardRetryTimer = null;
    }
    if (moveListRetryTimer) {
        clearTimeout(moveListRetryTimer);
        moveListRetryTimer = null;
    }
    if (modalCloseTimer) {
        clearTimeout(modalCloseTimer);
        modalCloseTimer = null;
    }
    if (autoMoveWatchdog) {
        clearTimeout(autoMoveWatchdog);
        autoMoveWatchdog = null;
    }
    stopPoller();
    removeHighlights();

    const warning = document.getElementById('solver-refresh-warning');
    if (warning) warning.remove();

    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(() => {
        restartTimer = null;
        if (!isEnabled) return;
        const detectedTurn = detectTurnFromDOM();
        currentTurn = detectedTurn || getPlayerColor() || lastKnownPlayerColor || 'w';
        startBoardObserver();
        startMoveListObserver();
        startPoller();
        console.log("Solver: ✅ Active (turn=" + currentTurn + ")");
    }, 600);
}

function handlePotentialRouteChange() {
    if (!isEnabled) return;
    if (location.pathname !== lastPathname) {
        console.log("Solver: Game path changed:", lastPathname, "->", location.pathname);
        lastPathname = location.pathname;
        forceRestart(true);
    }
}

function startNewGameDetector() {
    // 1. Pathname Change Detection (guarded against duplicate intervals)
    if (!urlInterval) {
        urlInterval = setInterval(handlePotentialRouteChange, 1000);
    }

    // 2. History API Hooks (hook once, check pathname only so menu/settings replaceState won't reset)
    if (!historyHooked) {
        historyHooked = true;
        const originalPushState = history.pushState;
        const originalReplaceState = history.replaceState;

        history.pushState = function (...args) {
            originalPushState.apply(this, args);
            setTimeout(handlePotentialRouteChange, 400);
        };

        history.replaceState = function (...args) {
            originalReplaceState.apply(this, args);
            setTimeout(handlePotentialRouteChange, 400);
        };
    }

    if (!popstateHandler) {
        popstateHandler = () => setTimeout(handlePotentialRouteChange, 400);
        window.addEventListener('popstate', popstateHandler);
    }

    // 3. Re-sync if board DOM element gets detached.
    // document.body subtree mutates constantly on chess.com, so coalesce
    // bursts into one throttled check instead of running per mutation batch.
    if (newGameObserver) newGameObserver.disconnect();
    if (newGameObserverTimer) { clearTimeout(newGameObserverTimer); newGameObserverTimer = null; }
    newGameObserver = new MutationObserver(() => {
        if (newGameObserverTimer) return;
        newGameObserverTimer = setTimeout(() => {
            newGameObserverTimer = null;
            if (!isEnabled) return;
            if (boardElement && !boardElement.isConnected) {
                console.log("Solver: Re-syncing detached board...");
                forceRestart(false);
            }
        }, 500);
    });

    newGameObserver.observe(document.body, {
        childList: true,
        subtree: true
    });
}

let analysisDebounce = null;
function handleBoardMutation(mutations) {
    if (!isEnabled) return;
    if (analysisDebounce) clearTimeout(analysisDebounce);
    const debounceMs = speedMode === 'blitz' ? 80 : 160;
    analysisDebounce = setTimeout(() => { analyzeBoard(); }, debounceMs);
}

let extensionContextBroken = false;

function showRefreshWarning() {
    const existingWarning = document.getElementById('solver-refresh-warning');
    if (existingWarning) return;

    const warning = document.createElement('div');
    warning.id = 'solver-refresh-warning';
    warning.textContent = '⚠️ Chess Solver disconnected! ';
    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.textContent = 'Click to Refresh';
    reloadBtn.addEventListener('click', () => location.reload());
    warning.appendChild(reloadBtn);
    warning.style.cssText = `
        position: fixed;
        top: 10px;
        left: 50%;
        transform: translateX(-50%);
        background: #e74c3c;
        color: white;
        padding: 10px 20px;
        border-radius: 8px;
        z-index: 999999;
        font-family: Arial, sans-serif;
        font-size: 14px;
        box-shadow: 0 4px 15px rgba(0,0,0,0.3);
    `;
    reloadBtn.style.cssText = `
        margin-left: 10px;
        background: white;
        color: #e74c3c;
        border: none;
        padding: 5px 10px;
        border-radius: 4px;
        cursor: pointer;
        font-weight: bold;
    `;
    document.body.appendChild(warning);
}

function analyzeBoard() {
    if (!isEnabled) return;
    // 0. Extension Context Check - if broken, nothing we can do
    if (extensionContextBroken) {
        return;
    }

    // Quick check if chrome.runtime is still valid
    try {
        if (!chrome.runtime || !chrome.runtime.id) {
            extensionContextBroken = true;
            showRefreshWarning();
            return;
        }
    } catch (e) {
        extensionContextBroken = true;
        showRefreshWarning();
        return;
    }

    // 0b. Validity Check (Zombie Board Fix)
    if (!boardElement || !boardElement.isConnected) {
        boardElement = null;
        if (observer) observer.disconnect();
        startBoardObserver(); // Force re-detection
        return;
    }

    // 1. Determine Player Color & Turn (Bug #3 fix: fallback if detectTurnFromDOM returns null)
    const detectedColor = getPlayerColor();
    if (!detectedColor) return; // board not laid out yet; poller will retry
    const playerColor = detectedColor;
    currentPlayerColor = playerColor;
    const domTurn = detectTurnFromDOM();
    if (domTurn) {
        currentTurn = domTurn;
    } else if (!currentTurn) {
        currentTurn = playerColor;
    }

    // 4. Game Over Check
    if (isGameOver()) {
        pendingTurnAnalysis = null;
        if (!gameFinalized && scoreboardTotalMoves > 0) {
            gameFinalized = true;
            finalizeSessionGame();
        }
        removeHighlights();
        return;
    }
    if (!gameFinalized) { /* new game detected later via reset */ }

    try {
        // 4. Parse FEN (always, so grid/EP/castling/move counters stay in sync even on opponent's turn)
        const { fen, grid } = parseBoardToFEN(boardElement);
        if (!fen) return; // Exit if FEN invalid or Game Over

        // CRITICAL: Validate piece count (prevent garbage FEN)
        let pieceCount = 0;
        grid.forEach(row => row.forEach(p => { if (p) pieceCount++; }));
        if (pieceCount < 4) {
            console.warn(`Solver: Invalid board state - only ${pieceCount} pieces detected. Skipping.`);
            return;
        }

        const boardPartChanged = !lastGrid || gridToBoardPart(grid) !== gridToBoardPart(lastGrid);

        // Track castling rights lost & en passant target from board diff (BUG #5 fix: every ply)
        if (lastGrid && boardPartChanged) {
            updateCastlingAndEpFromDiff(lastGrid, grid);
        }

        // Handle fast premove case where opponent already replied before turn-off check ran
        if (pendingTurnAnalysis && pendingTurnAnalysis.playerColor === playerColor && boardPartChanged) {
            commitPendingUserMove(grid);
        }

        if (boardPartChanged && lastGrid) {
            totalPlies += 1;
            const movedPawnOrCapture = halfmoveClockIncrementNeeded(lastGrid, grid);
            halfmoveClock = movedPawnOrCapture ? 0 : halfmoveClock + 1;
            // Track every ply (both sides) for full-game PGN. The side that moved is the one NOT to move now.
            const sideThatMoved = currentTurn === 'w' ? 'b' : 'w';
            try {
                const uci = diffGridToUciMove(lastGrid, grid, sideThatMoved);
                if (uci) {
                    gameMoves.push({ uci, side: sideThatMoved, grid: cloneGrid(lastGrid) });
                }
            } catch (_) {}
        }

        lastGrid = grid;

        // Update FEN with correct turn + EP only when side to move could capture en passant
        const fenParts = fen.split(' ');
        fenParts[1] = currentTurn;
        if (fenParts[3] && fenParts[3] !== '-' && !fenHasLegalEpCapture(grid, fenParts[3], currentTurn)) {
            fenParts[3] = '-';
        }
        fenParts[4] = String(halfmoveClock);
        fenParts[5] = String(1 + Math.floor(totalPlies / 2));
        const correctFen = fenParts.join(' ');
        lastPositionKey = correctFen;

        // 3. Early Exit (when turn switched to opponent)
        if (currentTurn !== playerColor) {
            // Pre-warm Maia for our next move while the opponent is thinking:
            // fire-and-forget, throttled per position. No search, no visible effect;
            // it only lets the ONNX session / policy cache be ready when our turn starts.
            if (speedMode === 'blitz' || speedMode === 'human' || speedMode === 'bullet') {
                if (lastPrewarmFen !== correctFen && maiaEnabled) {
                    lastPrewarmFen = correctFen;
                    try {
                        chrome.runtime.sendMessage({
                            type: 'OPP_TURN_PREWARM',
                            fen: correctFen,
                            eloSelf: Math.round(humanEloForGame || 1500) || 1500
                        }).catch(() => {});
                    } catch (_) {}
                }
            }
            removeHighlights();
            return;
        }
        lastPrewarmFen = '';

        if (correctFen === lastFen) return; // No change
        lastFen = correctFen;

        const cacheKey = `${speedMode}|${openingBookEnabled ? 1 : 0}|${correctFen}`;
        if (deterministicMode && fenResultCache.has(cacheKey)) {
            const cached = fenResultCache.get(cacheKey);
            highlightMove(cached.bestMove, cached.topMoves, cached.moveMeta || {}, correctFen, cached.bestCp, cached.bestMate, cached.bookHit, cached.engineStats);
            return;
        }

        const requestId = `c_${Date.now()}_${++clientReqCounter}`;
        lastEngineActivityAt = Date.now();
        lastEngineActivityKey = correctFen;
        lastSentRequestId = requestId;
        analysisPending = true;
        analysisPendingSince = Date.now();

        // Send to background (read clocks once)
        const clockNow = getClockState();
        try {
            chrome.runtime.sendMessage({
                type: "ANALYZE_BOARD",
                requestId,
                fen: correctFen,
                speedMode,
                gameTargetAccuracy: (speedMode === 'human' || speedMode === 'blitz' || speedMode === 'bullet')
                    ? Math.max(75, Math.min(98, Number(gameTargetAccuracy) || Number(humanTargetAccuracyForGame) || 87))
                    : 0,
                calibrationReset: !initialHistoryFen,
                maiaEnabled,
                maiaEloSelf: Math.round(humanEloForGame || 1500),
                maiaEloOppo: Math.round(humanEloForGame || 1500),
                timeControl: currentTimeControl || null,
                historyUci: gameMoves.slice(-20).map(m => m.uci).filter(Boolean),
                timeSelfMs: clockNow.selfMs,
                timeOppMs: clockNow.oppMs,
                timeIncMs: clockNow.incMs
            }, (response) => {
                if (requestId === lastSentRequestId) { analysisPending = false; }
                if (chrome.runtime.lastError) {
                    const errMsg = chrome.runtime.lastError.message || '';
                    if (errMsg.includes('Extension context invalidated') || errMsg.includes('Extension runtime context')) {
                        extensionContextBroken = true;
                        showRefreshWarning();
                    } else {
                        lastFen = "";
                        lastPositionKey = '';
                        retryNotBefore = Date.now() + 3000;
                    }
                    return;
                }
                if (!response || response.error) {
                    if (debugMode) console.warn('[Solver Debug] Response error:', response);
                    lastFen = "";
                    lastPositionKey = '';
                    // Backoff: a timeout usually means the engine/Maia is still loading; retry after a pause.
                    retryNotBefore = Date.now() + (response && response.error === 'timeout' ? 6000 : 3000);
                    return;
                }
                if (response && response.bestMove) { engineReadyOnce = true; }
                if (response.bestMove) {
                    lastEngineActivityAt = Date.now();
                    lastAnalysisResultKey = correctFen;
                    if (response.bestMove === '(none)') {
                        console.log("Solver: Engine detected Game Over (none)");
                        return;
                    }

                    // VALIDATE MOVE: Check source square has a piece
                    const from = response.bestMove.substring(0, 2);
                    const fromFile = from.charCodeAt(0) - 97; // a=0, h=7
                    const fromRank = parseInt(from[1], 10) - 1; // 1=0, 8=7
                    const gridPiece = grid[7 - fromRank]?.[fromFile];

                    if (!gridPiece) {
                        console.warn(`Solver: Engine suggested ${response.bestMove} but source square is EMPTY! Grid may be stale.`);
                        lastFen = "";
                        lastPositionKey = '';
                        return;
                    }

                    // Stale response guard: ignore if board position already moved on
                    if (lastPositionKey && lastPositionKey !== correctFen) {
                        if (debugMode) console.warn('[Solver Debug] Dropping stale response for', correctFen);
                        return;
                    }

                    if (deterministicMode) {
                        fenResultCache.set(cacheKey, response);
                    }

                    if (debugMode) {
                        console.log('[Solver Debug]', {
                            fen: correctFen,
                            mode: speedMode,
                            bookHit: Boolean(response.bookHit),
                            bestMove: response.bestMove,
                            depth: response.engineStats?.depth ?? 0
                        });
                    }

                    highlightMove(
                        response.bestMove,
                        response.topMoves,
                        response.moveMeta || {},
                        correctFen,
                        response.bestCp,
                        response.bestMate ?? null,
                        Boolean(response.bookHit),
                        response.engineStats || null
                    );
                }
            });
        } catch (err) {
            if (err.message && (err.message.includes("Extension context invalidated") || err.message.includes("Extension runtime context"))) {
                extensionContextBroken = true;
                console.error("Solver: Extension context invalidated! Please refresh.");
                showRefreshWarning();
            } else {
                console.error("Solver: SendMessage failed", err);
            }
        }
    }
 catch (e) {
        console.error("Solver: Analysis failed", e);
    }
}


function detectTurnFromDOM() {
    // PRIORITY 1: Clock-based detection (Most Reliable on Chess.com)
    // The player whose turn it is has an "active" or animated clock
    const clocks = document.querySelectorAll('.clock-component, [class*="clock"]');
    for (const clock of clocks) {
        const isActive = clock.classList.contains('clock-player-turn') ||
            clock.classList.contains('active') ||
            clock.querySelector('.clock-running, .clock-active');
        if (isActive) {
            // Determine if this clock is bottom (our clock) or top (opponent)
            const rect = clock.getBoundingClientRect();
            const viewportHeight = window.innerHeight;
            const isBottomClock = rect.top > viewportHeight / 2;

            const playerColor = getPlayerColor();
            if (!playerColor) return null;
            // If bottom clock is active -> it's our turn
            // If top clock is active -> opponent's turn
            if (isBottomClock) {
                // OUR TURN
                return playerColor;
            } else {
                // OPPONENT TURN
                return playerColor === 'w' ? 'b' : 'w';
            }
        }
    }


    // PRIORITY 2: Move list based detection (Fallback)
    const moveList = document.querySelector('vertical-move-list') || document.querySelector('.move-list') || document.querySelector('div[class*="move-list"]');
    if (!moveList) return null;

    // Check for a highlighted last move
    const selected = moveList.querySelector('.selected, .highlight');
    if (selected) {
        if (selected.classList.contains('white') || selected.classList.contains('node-white')) return 'b';
        if (selected.classList.contains('black') || selected.classList.contains('node-black')) return 'w';

        if (selected.parentElement && selected.parentElement.children.length > 0) {
            const siblings = Array.from(selected.parentElement.children).filter(c =>
                c.classList.contains('node') || c.classList.contains('move')
            );
            if (siblings[0] === selected) return 'b';
            if (siblings[1] === selected) return 'w';
        }
    }

    // Count moves
    const moves = moveList.querySelectorAll('.node, .move-node-content, .move, .u-font-extra-small');
    let validMoves = 0;
    moves.forEach(m => {
        const text = m.innerText.trim();
        if (text && !text.match(/^\d+\.?$/) && !m.classList.contains('empty')) {
            validMoves++;
        }
    });

    if (validMoves === 0) return 'w';
    return (validMoves % 2 === 0) ? 'w' : 'b';
}

function getPlayerColor() {
    if (!boardElement) return lastKnownPlayerColor || 'w';

    // 1. High Priority: Attributes (Very reliable on Chess.com)
    const orientation = boardElement.getAttribute('orientation');
    if (orientation) return orientation.startsWith('b') ? 'b' : 'w';
    if (boardElement.classList.contains('flipped')) return 'b';

    // 2. Robust Geometric Detection (Vote System)
    // Scan ALL pieces to determine orientation based on their positions
    // This works even if A1 is empty (user reported bug when A1 rook missing)

    let whiteVotes = 0;
    let blackVotes = 0;
    const boardRect = boardElement.getBoundingClientRect();
    if (!boardRect || boardRect.width === 0 || boardRect.height === 0) {
        return null;
    }
    const pieces = boardElement.querySelectorAll('.piece'); // Or elements with square-xy

    pieces.forEach(p => {
        const cls = p.className || "";
        const match = cls.match(/square-(\d)(\d)/);
        if (match) {
            const f = parseInt(match[1]); // 1-8 (a-h)
            const r = parseInt(match[2]); // 1-8 (rank)

            const rect = p.getBoundingClientRect();
            // Calculate relative Y position (0.0 to 1.0)
            // 0.0 = Top, 1.0 = Bottom
            const relativeY = (rect.top - boardRect.top) / boardRect.height;

            // Expected relative Y for this rank:
            // If White: Rank 8 is Top (0.0), Rank 1 is Bottom (0.875) -> Formula: (8-r)/8
            // If Black: Rank 1 is Top (0.0), Rank 8 is Bottom (0.875) -> Formula: (r-1)/8

            const expectedIfWhite = (8 - r) / 8;
            const expectedIfBlack = (r - 1) / 8;

            // Compare error
            const errWhite = Math.abs(relativeY - expectedIfWhite);
            const errBlack = Math.abs(relativeY - expectedIfBlack);

            if (errBlack < errWhite) blackVotes++;
            else whiteVotes++;
        }
    });

    if (blackVotes > whiteVotes) { lastKnownPlayerColor = 'b'; return 'b'; }
    lastKnownPlayerColor = 'w';
    return 'w';
}
let lastKnownPlayerColor = 'w';


// --- FEN Parsing ---

function gridToBoardPart(grid) {
    if (!grid || grid.length !== 8) return '';
    const rows = [];
    for (let r = 0; r < 8; r += 1) {
        let empty = 0;
        let row = '';
        for (let c = 0; c < 8; c += 1) {
            const p = grid[r][c];
            if (p) {
                if (empty) { row += empty; empty = 0; }
                row += p;
            } else {
                empty += 1;
            }
        }
        if (empty) row += empty;
        rows.push(row);
    }
    return rows.join('/');
}

function halfmoveClockIncrementNeeded(prevGrid, curGrid) {
    if (!prevGrid || !curGrid) return true;
    for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
            const b = prevGrid[r][c];
            const a = curGrid[r][c];
            if (b && a && b !== a) return true; // capture (piece replaced)
            if (!b && a && a.toLowerCase() === 'p') return true; // pawn moved
            if (b && !a && b.toLowerCase() === 'p') return true; // pawn moved (left square)
        }
    }
    return false;
}

function fenHasLegalEpCapture(grid, epSquare, sideToMove) {
    if (!epSquare || epSquare === '-' || epSquare.length < 2) return false;
    const file = epSquare.charCodeAt(0) - 97;
    const rank = parseInt(epSquare[1], 10);
    if (file < 0 || file > 7 || rank < 1 || rank > 8) return false;
    // epSquare is the square BEHIND the pawn that just double-pushed
    const pawnRow = 8 - rank; // row of EP target square (empty)
    // The double-pushed pawn and the potential capturing pawns all sit on captureRow
    const captureRow = sideToMove === 'w' ? pawnRow + 1 : pawnRow - 1;
    if (captureRow < 0 || captureRow > 7) return false;
    // Double-pushed enemy pawn is on the same file as the EP square
    const enemyPawn = grid[captureRow] && grid[captureRow][file];
    if (enemyPawn !== (sideToMove === 'w' ? 'p' : 'P')) return false;
    const myPawn = sideToMove === 'w' ? 'P' : 'p';
    if (file > 0 && grid[captureRow][file - 1] === myPawn) return true;
    if (file < 7 && grid[captureRow][file + 1] === myPawn) return true;
    return false;
}

function parseBoardToFEN(board) {
    // 0. Game Over Check - Stop analyzing if game is done
    if (isGameOver()) {
        return { fen: null, grid: [] }; // Return null to signal stop
    }

    const grid = Array(8).fill(null).map(() => Array(8).fill(null));

    // Strategy: Broadest search
    let elements = board.querySelectorAll('.piece');
    if (elements.length === 0) {
        // Broad search for anything positioned
        elements = board.querySelectorAll('[class*="square-"]');
    }

    elements.forEach(el => {
        const cls = (el.className && typeof el.className === 'string') ? el.className : "";
        if (!cls) return;
        if (cls.includes('highlight') || cls.includes('hint') || cls.includes('hover') || cls.includes('fade')) return;

        // Coordinates
        const squareMatch = cls.match(/square-(\d)(\d)/);
        if (squareMatch) {
            const file = parseInt(squareMatch[1], 10) - 1;
            const rank = parseInt(squareMatch[2], 10) - 1;

            let color = null;
            let type = null;

            // Priority 1: data-piece attribute (e.g. "wP", "bK")
            const dataPiece = el.getAttribute('data-piece');
            if (dataPiece && dataPiece.length === 2) {
                color = dataPiece[0];
                type = dataPiece[1].toLowerCase();
            }

            // Priority 2: Standard Class (wp, bk)
            if (!color) {
                const shortMatch = cls.match(/\b([wb])([prnbqk])\b/);
                if (shortMatch) {
                    color = shortMatch[1];
                    type = shortMatch[2];
                }
            }

            // Priority 3: Long Class (white pawn)
            if (!color) {
                const colorMatch = cls.match(/\b(white|black)\b/);
                const typeMatch = cls.match(/\b(pawn|rook|knight|bishop|queen|king)\b/);
                if (colorMatch && typeMatch) {
                    color = colorMatch[1][0];
                    const map = { pawn: 'p', rook: 'r', knight: 'n', bishop: 'b', queen: 'q', king: 'k' };
                    type = map[typeMatch[1]];
                }
            }

            // Priority 4: Background Image URL (last resort for custom themes)
            if (!color) {
                const style = window.getComputedStyle(el);
                const bg = style.backgroundImage || "";
                if (bg && bg !== 'none') {
                    // url(".../wp.png") or ".../b_k.svg"
                    const bgMatch = bg.match(/([wb])_?([prnbqk])\.(png|svg|jpg|webp)/i);
                    if (bgMatch) {
                        color = bgMatch[1].toLowerCase();
                        type = bgMatch[2].toLowerCase();
                    }
                }
            }

            // Priority 5: IMG tag detection (For specialized sets/Arcade)
            if (!color) {
                const img = el.tagName === 'IMG' ? el : el.querySelector('img');
                if (img && img.src) {
                    const srcMatch = img.src.match(/([wb])_?([prnbqk])\.(png|svg|jpg|webp)/i);
                    if (srcMatch) {
                        color = srcMatch[1].toLowerCase();
                        type = srcMatch[2].toLowerCase();
                    }
                }
            }

            if (color && type) {
                if (color === 'w') type = type.toUpperCase();
                grid[7 - rank][file] = type;
            }
        }
    }
);

    let fenRows = [];
    let whiteKingFound = false;
    let blackKingFound = false;

    for (let row = 0; row < 8; row++) {
        let emptyCount = 0;
        let rowStr = "";
        for (let col = 0; col < 8; col++) {
            const piece = grid[row][col];
            if (piece) {
                if (emptyCount > 0) {
                    rowStr += emptyCount;
                    emptyCount = 0;
                }
                rowStr += piece;
                if (piece === 'K') whiteKingFound = true;
                if (piece === 'k') blackKingFound = true;
            } else {
                emptyCount++;
            }
        }
        if (emptyCount > 0) rowStr += emptyCount;
        fenRows.push(rowStr);
    }

    // Check if board is completely empty (Loading/Transition)
    const hasPieces = grid.some(row => row.some(p => p !== null));
    if (!hasPieces) {
        return { fen: null, grid: [] };
    }

    if (!whiteKingFound || !blackKingFound) {
        console.warn("Solver: KINGS MISSING! Grid dump:", grid);
        return { fen: null, grid: [] }; // Abort if invalid board state
    }

    // Dynamic Castling Rights Detection for Peak Accuracy
    let castling = "";
    if (grid[7] && grid[7][4] === 'K' && !castlingLost.K && grid[7][7] === 'R') castling += 'K';
    if (grid[7] && grid[7][4] === 'K' && !castlingLost.Q && grid[7][0] === 'R') castling += 'Q';
    if (grid[0] && grid[0][4] === 'k' && !castlingLost.k && grid[0][7] === 'r') castling += 'k';
    if (grid[0] && grid[0][4] === 'k' && !castlingLost.q && grid[0][0] === 'q') castling += 'q';
    if (!castling) castling = '-';

    const ep = lastEnPassantSquare || '-';
    return {
        fen: `${fenRows.join('/')} w ${castling} ${ep} 0 1`,
        grid: grid
    };
}

function updateCastlingAndEpFromDiff(prevGrid, curGrid) {
    if (!prevGrid || !curGrid) return;
    // Detect permanent loss of castling rights if king or rook ever leaves its home square
    if (prevGrid[7][4] === 'K' && curGrid[7][4] !== 'K') { castlingLost.K = true; castlingLost.Q = true; }
    if (prevGrid[7][7] === 'R' && curGrid[7][7] !== 'R') castlingLost.K = true;
    if (prevGrid[7][0] === 'R' && curGrid[7][0] !== 'R') castlingLost.Q = true;
    if (prevGrid[0][4] === 'k' && curGrid[0][4] !== 'k') { castlingLost.k = true; castlingLost.q = true; }
    if (prevGrid[0][7] === 'r' && curGrid[0][7] !== 'r') castlingLost.k = true;
    if (prevGrid[0][0] === 'r' && curGrid[0][0] !== 'r') castlingLost.q = true;

    // Detect 2-square pawn push for en passant target square
    let ep = '-';
    for (let c = 0; c < 8; c += 1) {
        // White pawn moved from rank 2 (row 6) to rank 4 (row 4)
        if (prevGrid[6][c] === 'P' && !curGrid[6][c] && !prevGrid[4][c] && curGrid[4][c] === 'P' && !curGrid[5][c]) {
            ep = String.fromCharCode(97 + c) + '3';
            break;
        }
        // Black pawn moved from rank 7 (row 1) to rank 5 (row 3)
        if (prevGrid[1][c] === 'p' && !curGrid[1][c] && !prevGrid[3][c] && curGrid[3][c] === 'p' && !curGrid[2][c]) {
            ep = String.fromCharCode(97 + c) + '6';
            break;
        }
    }
    lastEnPassantSquare = ep;
}

// --- Visuals (Responsive Overlay) ---

const OVERLAY_ID = 'chess-solver-overlay-main';

function getOverlay() {
    if (!boardElement) return null;

    let container = document.getElementById(OVERLAY_ID);

    // Check if existing overlay is orphaned (not in current board)
    if (container && !boardElement.contains(container)) {
        container.remove();
        container = null;
    }

    if (!container) {
        container = document.createElement('div');
        container.id = OVERLAY_ID;
        container.className = 'solver-overlay';
        container.style.position = 'absolute';
        container.style.top = '0';
        container.style.left = '0';
        container.style.width = '100%';
        container.style.height = '100%';
        container.style.pointerEvents = 'none';
        container.style.zIndex = '1000';
        boardElement.appendChild(container);
    }
    return container;
}

function removeHighlights() {
    // 1. Singleton ID Remove
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();

    // 2. Class Cleanup (Legacy/Zombie)
    const orphans = document.querySelectorAll('.solver-overlay');
    orphans.forEach(el => el.remove());

    const arrows = document.querySelectorAll('.solver-arrow');
    arrows.forEach(el => el.remove());
}

const CLASSIFICATION_STYLES = {
    brilliant:  { symbol: '!!', color: '#1baca6', label: 'Brilliant' },
    great:      { symbol: '!',  color: '#5c8bb0', label: 'Great' },
    best:       { symbol: '★',  color: '#96bc4b', label: 'Best' },
    excellent:  { symbol: '✓',  color: '#96af8b', label: 'Excellent' },
    good:       { symbol: '✓',  color: '#81b64c', label: 'Good' },
    inaccuracy: { symbol: '?!', color: '#f0c15c', label: 'Inaccuracy' },
    mistake:    { symbol: '?',  color: '#e6912c', label: 'Mistake' },
    blunder:    { symbol: '??', color: '#ca3431', label: 'Blunder' },
    manual:     { symbol: '•',  color: '#7f8c8d', label: 'Manual' },
    book:       { symbol: '📖', color: '#5c8bb0', label: 'Book' }
};

// --- Classification Scoreboard (Lightweight, Resizable, Minimal/Full Modes) ---
const SCOREBOARD_ID = 'chess-solver-scoreboard';
const SCOREBOARD_PREFS_KEY = 'solver_scoreboard_prefs_v2';
const CLASSIFICATION_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'book'];
let scoreboardCounts = createEmptyScoreCounts();
let scoreboardHistory = []; // Full game history (display shows recentLimit)
let initialHistoryFen = null;
let initialHistoryGrid = null;
let initialHistorySide = 'w';
let scoreboardSeenFens = new Set();
let scoreboardTotalLoss = 0;
let scoreboardTotalMoves = 0;
let scoreboardRankedMoves = 0;
let scoreboardChessAccSum = 0;
let scoreboardChessAccCount = 0;
let currentEvalCp = null;
let pendingTurnAnalysis = null;
let lastAutoMoveInfo = null;
let sbEls = null;

function createEmptySessionStats() {
    return {
        games: 0,
        moves: 0,
        rankedMoves: 0,
        totalLoss: 0,
        counts: createEmptyScoreCounts(),
        history: []
    };
}
let sessionStats = createEmptySessionStats();

function persistSessionStats() {
    try {
        chrome.storage.local.set({ sessionStats });
    } catch (_) {}
}

function computePhaseStats() {
    // opening: first 10 own moves; middlegame: 11-30; endgame: >30 (by own move index in history)
    const total = scoreboardHistory.length;
    const phases = { opening: { moves: 0, loss: 0 }, middlegame: { moves: 0, loss: 0 }, endgame: { moves: 0, loss: 0 } };
    // scoreboardHistory is newest-first; iterate oldest-first
    for (let i = total - 1, idx = 0; i >= 0; i -= 1, idx += 1) {
        const item = scoreboardHistory[i];
        const phase = idx < 10 ? 'opening' : (idx < 30 ? 'middlegame' : 'endgame');
        if (item.loss !== null && item.loss !== undefined && isFinite(Number(item.loss))) {
            phases[phase].moves += 1;   // only ranked (evaluated) moves count toward ACPL
            phases[phase].loss += Number(item.loss);
        }
    }
    const out = {};
    for (const k of Object.keys(phases)) {
        const p = phases[k];
        out[k] = p.moves ? { moves: p.moves, acpl: Math.round((p.loss / p.moves) * 10) / 10 } : null;
    }
    return out;
}

function finalizeSessionGame() {
    if (!scoreboardTotalMoves || !sessionStats) return;
    sessionStats.games = (sessionStats.games || 0) + 1;
    const acpl = scoreboardRankedMoves > 0 ? (scoreboardTotalLoss / scoreboardRankedMoves) : 0;
    const estAcc = currentAccuracyPercent();
    sessionStats.history = Array.isArray(sessionStats.history) ? sessionStats.history : [];
    let pgn = '';
    try { pgn = buildPgnFromHistory(); } catch (_) { pgn = ''; }
    sessionStats.history.push({
        date: new Date().toISOString(),
        moves: scoreboardTotalMoves,
        ranked: scoreboardRankedMoves,
        acpl: Math.round(acpl * 10) / 10,
        acc: estAcc === null ? null : Math.round(estAcc * 10) / 10,
        counts: { ...scoreboardCounts },
        phases: computePhaseStats(),
        pgn
    });
    if (sessionStats.history.length > 50) sessionStats.history.shift();
    persistSessionStats();
}

function buildPgnFromHistory() {
    const moves = gameMoves.slice();
    const sanList = [];
    for (const m of moves) {
        let board = m.grid ? cloneGrid(m.grid) : null;
        if (!board) continue;
        const san = uciToSan(board, m.uci, m.side);
        if (!san) continue;
        sanList.push({ san, side: m.side });
    }
    let movesStr = '';
    let moveNo = 1;
    let i = 0;
    if (sanList.length && sanList[0].side === 'b') {
        movesStr += `${moveNo}... ${sanList[0].san} `;
        i = 1;
        moveNo += 1;
    }
    for (; i < sanList.length; i += 2) {
        const w = sanList[i] ? sanList[i].san : '';
        const b = sanList[i + 1] ? sanList[i + 1].san : '';
        movesStr += `${moveNo}. ${w}${b ? ' ' + b : ''} `;
        moveNo += 1;
    }
    return [
        `[Event "Live Chess"]`,
        `[Site "Chess.com"]`,
        `[Date "${new Date().toISOString().slice(0, 10)}"]`,
        `[Result "*"]`,
        initialHistoryFen ? `[SetUp "1"]` : null,
        initialHistoryFen ? `[FEN "${initialHistoryFen}"]` : null,
        ``,
        `${movesStr.trim()} *`
    ].filter(line => line !== null).join('\n');
}

function uciToSan(board, uci, side) {
    if (!uci || uci.length < 4) return '';
    const fromFile = uci.charCodeAt(0) - 97;
    const fromRank = parseInt(uci[1], 10);
    const toFile = uci.charCodeAt(2) - 97;
    const toRank = parseInt(uci[3], 10);
    if (!isFinite(fromFile) || !isFinite(toFile)) return '';
    const fr = 8 - fromRank;
    const tr = 8 - toRank;
    const piece = board[fr] && board[fr][fromFile];
    if (!piece) return uci;
    const promo = uci.length > 4 ? '=' + uci[4].toUpperCase() : '';
    const isPawn = piece.toLowerCase() === 'p';
    const target = board[tr] && board[tr][toFile];

    // castling
    if (piece.toLowerCase() === 'k' && Math.abs(toFile - fromFile) === 2) {
        return toFile > fromFile ? 'O-O' : 'O-O-O';
    }

    // en passant (pawn moves diagonally to empty square)
    const isEp = isPawn && fromFile !== toFile && !target;

    // disambiguation
    let disambig = '';
    if (!isPawn) {
        const pieceLower = piece.toLowerCase();
        const hits = [];
        for (let r = 0; r < 8; r += 1) {
            for (let c = 0; c < 8; c += 1) {
                if (r === fr && c === fromFile) continue;
                if (board[r][c] !== piece) continue;
                const df = toFile - c;
                const dr = tr - r;
                let canReach = false;
                if (pieceLower === 'n') canReach = (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
                else if (pieceLower === 'b') canReach = Math.abs(df) === Math.abs(dr) && Math.abs(df) > 0 && pathClear(board, r, c, tr, toFile);
                else if (pieceLower === 'r') canReach = ((df === 0 && dr !== 0) || (dr === 0 && df !== 0)) && pathClear(board, r, c, tr, toFile);
                else if (pieceLower === 'q') canReach = ((Math.abs(df) === Math.abs(dr) && Math.abs(df) > 0) || (df === 0 && dr !== 0) || (dr === 0 && df !== 0)) && pathClear(board, r, c, tr, toFile);
                else if (pieceLower === 'k') canReach = Math.abs(df) <= 1 && Math.abs(dr) <= 1;
                if (canReach) hits.push({ r, c });
            }
        }
        if (hits.length) {
            const sameFileHit = hits.find(h => h.c === fromFile);
            const sameRankHit = hits.find(h => h.r === fr);
            if (!sameFileHit) disambig = String.fromCharCode(97 + fromFile);
            else if (!sameRankHit) disambig = String(fromRank);
            else disambig = String.fromCharCode(97 + fromFile) + String(fromRank);
        }
    }

    let san = (isPawn ? '' : piece.toUpperCase()) + disambig + (isPawn && (target || isEp) ? String.fromCharCode(97 + fromFile) + 'x' : (target || isEp ? 'x' : '')) + String.fromCharCode(97 + toFile) + String(toRank) + promo;

    const nextBoard = cloneGrid(board);
    nextBoard[fr][fromFile] = null;
    const promotedPiece = uci.length > 4
        ? (side === 'w' ? uci[4].toUpperCase() : uci[4].toLowerCase())
        : piece;
    nextBoard[tr][toFile] = promotedPiece;
    if (isEp) nextBoard[side === 'w' ? tr + 1 : tr - 1][toFile] = null;

    // check / mate suffix
    const enemySide = side === 'w' ? 'b' : 'w';
    if (isKingInCheck(nextBoard, enemySide)) {
        san += isAnyLegalMove(nextBoard, enemySide) ? '+' : '#';
    }
    return san;
}

function pathClear(board, r1, c1, r2, c2) {
    const dr = Math.sign(r2 - r1);
    const dc = Math.sign(c2 - c1);
    let r = r1 + dr;
    let c = c1 + dc;
    while (r !== r2 || c !== c2) {
        if (board[r] && board[r][c]) return false;
        r += dr;
        c += dc;
    }
    return true;
}

function isKingInCheck(board, side) {
    const king = side === 'w' ? 'K' : 'k';
    let kr = -1, kc = -1;
    for (let r = 0; r < 8 && kr < 0; r += 1) {
        for (let c = 0; c < 8; c += 1) {
            if (board[r][c] === king) { kr = r; kc = c; break; }
        }
    }
    if (kr < 0) return false;
    const enemy = side === 'w' ? 'b' : 'w';
    const enemyPiece = (p) => p && ((enemy === 'w' && p >= 'A' && p <= 'Z') || (enemy === 'b' && p >= 'a' && p <= 'z'));
    // knight
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = kr + dr, nc = kc + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const p = board[nr][nc];
            if (enemyPiece(p) && p.toLowerCase() === 'n') return true;
        }
    }
    // king
    for (const [dr, dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
        const nr = kr + dr, nc = kc + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const p = board[nr][nc];
            if (enemyPiece(p) && p.toLowerCase() === 'k') return true;
        }
    }
    // pawns
    const pawnDr = side === 'w' ? -1 : 1;
    for (const dc of [-1, 1]) {
        const nr = kr + pawnDr, nc = kc + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const p = board[nr][nc];
            if (enemyPiece(p) && p.toLowerCase() === 'p') return true;
        }
    }
    // rays
    const rays = [[-1,0,'r'], [1,0,'r'], [0,-1,'r'], [0,1,'r'], [-1,-1,'b'], [-1,1,'b'], [1,-1,'b'], [1,1,'b']];
    for (const [dr, dc, type] of rays) {
        let r = kr + dr, c = kc + dc;
        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
            const p = board[r][c];
            if (p) {
                if (enemyPiece(p)) {
                    const low = p.toLowerCase();
                    if (low === type || low === 'q') return true;
                }
                break;
            }
            r += dr; c += dc;
        }
    }
    return false;
}

function isAnyLegalMove(board, side) {
    const isFriend = (p) => Boolean(p && (side === 'w' ? (p >= 'A' && p <= 'Z') : (p >= 'a' && p <= 'z')));
    const isEnemy = (p) => Boolean(p && (side === 'w' ? (p >= 'a' && p <= 'z') : (p >= 'A' && p <= 'Z')));
    const tryMove = (r, c, nr, nc, extra) => {
        const test = cloneGrid(board);
        const piece = test[r][c];
        test[r][c] = null;
        test[nr][nc] = piece;
        if (extra) extra(test);
        return !isKingInCheck(test, side);
    };
    for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
            const piece = board[r][c];
            if (!isFriend(piece)) continue;
            const low = piece.toLowerCase();
            if (low === 'p') {
                const dir = side === 'w' ? -1 : 1;
                const startRow = side === 'w' ? 6 : 1;
                const nr = r + dir;
                if (nr >= 0 && nr < 8 && !board[nr][c]) {
                    if (tryMove(r, c, nr, c)) return true;
                    if (r === startRow && !board[r + dir * 2][c] && tryMove(r, c, r + dir * 2, c)) return true;
                }
                for (const dc of [-1, 1]) {
                    const nc = c + dc;
                    if (nr < 0 || nr >= 8 || nc < 0 || nc > 7) continue;
                    if (isEnemy(board[nr][nc])) { if (tryMove(r, c, nr, nc)) return true; }
                    else if (!board[nr][nc]) {
                        const epRow = side === 'w' ? r - 1 : r + 1;
                        const enemyPawn = side === 'w' ? 'p' : 'P';
                        if (epRow === nr && board[r][nc] === enemyPawn) {
                            if (tryMove(r, c, nr, nc, (t) => { t[r][nc] = null; })) return true;
                        }
                    }
                }
                continue;
            }
            if (low === 'n' || low === 'k') {
                const steps = low === 'n'
                    ? [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]
                    : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
                for (const [dr, dc] of steps) {
                    const nr = r + dr, nc = c + dc;
                    if (nr < 0 || nr >= 8 || nc < 0 || nc > 7) continue;
                    if (isFriend(board[nr][nc])) continue;
                    if (tryMove(r, c, nr, nc)) return true;
                }
                continue;
            }
            const dirs = [];
            if (low === 'b' || low === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
            if (low === 'r' || low === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
            for (const [dr, dc] of dirs) {
                let nr = r + dr, nc = c + dc;
                while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                    if (isFriend(board[nr][nc])) break;
                    if (tryMove(r, c, nr, nc)) return true;
                    if (isEnemy(board[nr][nc])) break;
                    nr += dr; nc += dc;
                }
            }
        }
    }
    return false;
}

function applyUciToBoard(board, uci) {
    if (!uci || uci.length < 4) return;
    const ff = uci.charCodeAt(0) - 97, fr = 8 - parseInt(uci[1], 10);
    const tf = uci.charCodeAt(2) - 97, tr = 8 - parseInt(uci[3], 10);
    if (!board[fr] || !board[tr]) return;
    const piece = board[fr][ff];
    const isEnPassant = piece && piece.toLowerCase() === 'p' && ff !== tf && !board[tr][tf];
    if (isEnPassant) board[fr][tf] = null;
    board[fr][ff] = null;
    board[tr][tf] = uci.length > 4 ? (piece === piece.toUpperCase() ? uci[4].toUpperCase() : uci[4].toLowerCase()) : piece;
    if (piece && piece.toLowerCase() === 'k' && Math.abs(tf - ff) === 2) {
        if (tf > ff) { board[tr][5] = board[tr][7]; board[tr][7] = null; }
        else { board[tr][3] = board[tr][0]; board[tr][0] = null; }
    }
}

function loadScoreboardPrefs() {
    const defaultWidth = (typeof window !== 'undefined' && window.innerWidth <= 640) ? 135 : 155;
    const defaults = { enabled: true, mode: 'minimal', width: defaultWidth, evalEnabled: true, collapsed: false, top: 98, left: null };
    try {
        const raw = localStorage.getItem(SCOREBOARD_PREFS_KEY);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        return {
            enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : true,
            mode: parsed.mode === 'full' ? 'full' : 'minimal',
            width: Math.max(115, Math.min(240, Number(parsed.width) || defaultWidth)),
            evalEnabled: parsed.evalEnabled !== undefined ? Boolean(parsed.evalEnabled) : true,
            collapsed: Boolean(parsed.collapsed),
            top: isFinite(Number(parsed.top)) ? Number(parsed.top) : defaults.top,
            left: (parsed.left !== null && isFinite(Number(parsed.left))) ? Number(parsed.left) : null
        };
    } catch (_) {
        return defaults;
    }
}

function saveScoreboardPrefs() {
    try {
        localStorage.setItem(SCOREBOARD_PREFS_KEY, JSON.stringify(scoreboardPrefs));
    } catch (_) {}
}

let scoreboardPrefs = loadScoreboardPrefs();
let scoreboardCollapsed = scoreboardPrefs.collapsed;
let scoreboardGlobalDragBound = false;
let scoreboardDragState = null;
let scoreboardRafId = 0;

function createEmptyScoreCounts() {
    return { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, manual: 0, book: 0 };
}

function cloneGrid(grid) {
    return grid ? grid.map(row => row.slice()) : null;
}

function isFriendlyPiece(piece, color) {
    if (!piece) return false;
    return color === 'w' ? (piece >= 'A' && piece <= 'Z') : (piece >= 'a' && piece <= 'z');
}

function sqName(r, c) {
    return String.fromCharCode(97 + c) + String(8 - r);
}

function diffGridToUciMove(gridBefore, gridAfter, playerColor) {
    if (!gridBefore || !gridAfter) return null;
    const homeRank = playerColor === 'w' ? 7 : 0;
    const kingChar = playerColor === 'w' ? 'K' : 'k';
    // Check castling first
    if (gridBefore[homeRank][4] === kingChar && gridAfter[homeRank][4] !== kingChar) {
        if (gridAfter[homeRank][6] === kingChar) return sqName(homeRank, 4) + sqName(homeRank, 6);
        if (gridAfter[homeRank][2] === kingChar) return sqName(homeRank, 4) + sqName(homeRank, 2);
    }
    const leftFrom = [];
    const arrivedTo = [];
    for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
            const b = gridBefore[r][c];
            const a = gridAfter[r][c];
            const bFriendly = isFriendlyPiece(b, playerColor);
            const aFriendly = isFriendlyPiece(a, playerColor);
            if (bFriendly && !aFriendly) leftFrom.push({ r, c, piece: b });
            else if (!bFriendly && aFriendly) arrivedTo.push({ r, c, piece: a });
            else if (bFriendly && aFriendly && b !== a) arrivedTo.push({ r, c, piece: a });
        }
    }
    // En passant: pawn vanished from a neighboring file on the same rank as destination, dest empty
    if (leftFrom.length === 1 && arrivedTo.length === 0) {
        const fromSq = leftFrom[0];
        if (fromSq.piece.toLowerCase() === 'p') {
            const dir = playerColor === 'w' ? -1 : 1;
            const epRow = fromSq.r + dir;
            for (const dc of [-1, 1]) {
                const c2 = fromSq.c + dc;
                if (c2 < 0 || c2 > 7) continue;
                if (gridAfter[epRow] && gridAfter[epRow][c2]) {
                    return sqName(fromSq.r, fromSq.c) + sqName(epRow, c2);
                }
            }
        }
    }
    if (!leftFrom.length) return null;
    // Exclude the castling rook from candidates
    const movedFrom = leftFrom.length > 1
        ? leftFrom.find(f => f.piece.toLowerCase() === 'k') || leftFrom[0]
        : leftFrom[0];
    const fromSq = movedFrom;
    if (arrivedTo.length) {
        let toSq = arrivedTo[0];
        if (arrivedTo.length > 1) {
            const kingTo = arrivedTo.find(a => a.piece.toLowerCase() === 'k');
            toSq = kingTo || arrivedTo[0];
        }
        let promo = '';
        if (fromSq.piece.toLowerCase() === 'p' && (toSq.r === 0 || toSq.r === 7)) {
            promo = toSq.piece.toLowerCase();
        }
        return sqName(fromSq.r, fromSq.c) + sqName(toSq.r, toSq.c) + promo;
    }
    return null;
}

function commitPendingUserMove(gridAfter) {
    const pending = pendingTurnAnalysis;
    if (!pending) return;
    pendingTurnAnalysis = null;

    let playedMove = null;
    if (lastAutoMoveInfo && lastAutoMoveInfo.fen === pending.fen) {
        playedMove = lastAutoMoveInfo.move;
    } else {
        playedMove = diffGridToUciMove(pending.grid, gridAfter, pending.playerColor);
    }
    lastAutoMoveInfo = null;
    if (!playedMove) return;

    const meta = (pending.moveMeta && pending.moveMeta[playedMove])
        ? pending.moveMeta[playedMove]
        : { classification: 'manual', loss: null };
    recordScoreboardMove(pending.fen, playedMove, meta);
}

function resetScoreboard() {
    gameFinalized = false;
    gameMoves = [];
    currentTimeControl = null;
    scoreboardCounts = createEmptyScoreCounts();
    scoreboardHistory = [];
    scoreboardSeenFens.clear();
    initialHistoryFen = null;
    initialHistoryGrid = null;
    initialHistorySide = 'w';
    gameTargetAccuracy = 0;
    lastEvalHistory = [];
    scoreboardTotalLoss = 0;
    scoreboardTotalMoves = 0;
    scoreboardRankedMoves = 0;
    scoreboardChessAccSum = 0;
    scoreboardChessAccCount = 0;
    currentEvalCp = null;
    lastBookHit = false;
    lastBestMate = null;
    lastEngineStats = null;
    pendingTurnAnalysis = null;
    lastAutoMoveInfo = null;
    updateScoreboardDOM();
}

function updateScoreboardVisibility() {
    const el = document.getElementById(SCOREBOARD_ID);
    if (!el) return;
    const show = scoreboardPrefs.enabled && !isVisualsHidden;
    el.style.display = show ? 'block' : 'none';
}

function removeScoreboard() {
    const el = document.getElementById(SCOREBOARD_ID);
    if (el) el.remove();
    sbEls = null;
}

function applyScoreboardBounds(panel) {
    if (!panel || typeof window === 'undefined') return;
    const w = Math.max(115, Math.min(240, scoreboardPrefs.width));
    panel.style.width = `${w}px`;
    const maxTop = Math.max(8, window.innerHeight - 44);
    const top = Math.max(8, Math.min(maxTop, scoreboardPrefs.top));
    panel.style.top = `${top}px`;
    if (scoreboardPrefs.left !== null) {
        const maxLeft = Math.max(8, window.innerWidth - w - 8);
        const left = Math.max(8, Math.min(maxLeft, scoreboardPrefs.left));
        panel.style.left = `${left}px`;
        panel.style.right = 'auto';
    } else {
        panel.style.left = 'auto';
        panel.style.right = '10px';
    }
}

function buildScoreboardDOM(panel) {
    panel.innerHTML = `
        <div id="solver-sb-header" style="display:flex;align-items:center;justify-content:space-between;padding:5px 7px;background:rgba(255,255,255,0.07);border-bottom:1px solid rgba(255,255,255,0.08);cursor:move;touch-action:none;">
            <span id="solver-sb-title" style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">📊 Scoreboard</span>
            <div style="display:flex;align-items:center;gap:3px;flex-shrink:0;">
                <button id="solver-sb-mode" title="Mode Minimalis / Full" style="background:none;border:none;color:#aeb4be;cursor:pointer;padding:0 3px;">◫</button>
                <button id="solver-sb-clear" title="Reset" style="background:none;border:none;color:#aeb4be;cursor:pointer;padding:0 3px;">↺</button>
                <button id="solver-sb-toggle" title="Minimize/Expand" style="background:none;border:none;color:#aeb4be;cursor:pointer;padding:0 3px;">−</button>
            </div>
        </div>
        <div id="solver-sb-body" style="padding:6px 7px;position:relative;">
            <div id="solver-sb-summary" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.08);color:#d6dae0;gap:4px;">
                <span>M: <b id="solver-sb-moves">0</b></span>
                <span>Est: <b id="solver-sb-acc">-</b></span>
                <span id="solver-sb-eval-wrap" title="Evaluasi perspektif Anda" style="padding:1px 4px;border-radius:4px;background:rgba(255,255,255,0.08);font-weight:700;"><b id="solver-sb-eval">-</b></span>
            </div>
            <div id="solver-sb-evalbar" style="height:4px;width:100%;background:#3a3d42;border-radius:2px;overflow:hidden;margin-bottom:5px;">
                <div id="solver-sb-evalfill" style="height:100%;width:50%;background:#96bc4b;transition:width 0.2s;"></div>
            </div>
            <div id="solver-sb-minimal" style="display:flex;flex-wrap:wrap;gap:4px;"></div>
            <div id="solver-sb-full"></div>
            <div id="solver-sb-stats" style="margin-top:4px;padding-top:3px;border-top:1px solid rgba(255,255,255,0.06);font-size:9px;color:#9aa1ac;display:none;line-height:1.3;"></div>
            <div id="solver-sb-recent-wrap" style="margin-top:5px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08);">
                <div id="solver-sb-recent"></div>
                <button id="solver-sb-pgn" type="button" style="margin-top:4px;width:100%;padding:2px 4px;border-radius:4px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.06);color:#d6dae0;font-size:9px;cursor:pointer;">Copy PGN</button>
            </div>
            <div id="solver-sb-resize" title="Tarik untuk resize" style="position:absolute;left:0;bottom:0;width:22px;height:22px;display:flex;align-items:flex-end;justify-content:flex-start;padding:2px 4px;cursor:nesw-resize;touch-action:none;color:rgba(255,255,255,0.45);font-size:11px;line-height:1;">↙</div>
        </div>
    `;

    const fullContainer = panel.querySelector('#solver-sb-full');
    const minimalContainer = panel.querySelector('#solver-sb-minimal');
    const rowNodes = {};
    const chipNodes = {};

    CLASSIFICATION_ORDER.forEach(key => {
        const st = CLASSIFICATION_STYLES[key];
        // Full row
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:2px 0;';
        row.innerHTML = `<span style="display:flex;align-items:center;gap:5px;min-width:0;">
            <span class="sb-dot" style="display:inline-flex;flex-shrink:0;align-items:center;justify-content:center;border-radius:50%;background:${st.color};color:#fff;font-weight:800;border:1px solid rgba(255,255,255,0.65);">${st.symbol}</span>
            <span class="sb-lbl" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${st.label}</span>
        </span><span class="sb-cnt" style="font-variant-numeric:tabular-nums;margin-left:4px;">0</span>`;
        fullContainer.appendChild(row);
        rowNodes[key] = {
            row,
            dot: row.querySelector('.sb-dot'),
            lbl: row.querySelector('.sb-lbl'),
            cnt: row.querySelector('.sb-cnt')
        };

        // Minimal chip
        const chip = document.createElement('span');
        chip.title = st.label;
        chip.style.cssText = 'display:inline-flex;align-items:center;gap:3px;padding:2px 5px;border-radius:10px;background:rgba(255,255,255,0.06);';
        chip.innerHTML = `<span class="sb-mdot" style="display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:${st.color};color:#fff;font-weight:800;">${st.symbol}</span><span class="sb-mcnt" style="font-variant-numeric:tabular-nums;font-weight:700;">0</span>`;
        minimalContainer.appendChild(chip);
        chipNodes[key] = {
            chip,
            dot: chip.querySelector('.sb-mdot'),
            cnt: chip.querySelector('.sb-mcnt')
        };
    });

    sbEls = {
        panel,
        header: panel.querySelector('#solver-sb-header'),
        title: panel.querySelector('#solver-sb-title'),
        modeBtn: panel.querySelector('#solver-sb-mode'),
        clearBtn: panel.querySelector('#solver-sb-clear'),
        toggleBtn: panel.querySelector('#solver-sb-toggle'),
        body: panel.querySelector('#solver-sb-body'),
        summary: panel.querySelector('#solver-sb-summary'),
        moves: panel.querySelector('#solver-sb-moves'),
        acc: panel.querySelector('#solver-sb-acc'),
        evalWrap: panel.querySelector('#solver-sb-eval-wrap'),
        evalVal: panel.querySelector('#solver-sb-eval'),
        evalBar: panel.querySelector('#solver-sb-evalbar'),
        evalFill: panel.querySelector('#solver-sb-evalfill'),
        statsBox: panel.querySelector('#solver-sb-stats'),
        pgnBtn: panel.querySelector('#solver-sb-pgn'),
        minimalWrap: minimalContainer,
        fullWrap: fullContainer,
        recentWrap: panel.querySelector('#solver-sb-recent-wrap'),
        recent: panel.querySelector('#solver-sb-recent'),
        rowNodes,
        chipNodes
    };

    sbEls.modeBtn.onclick = () => {
        scoreboardPrefs.mode = scoreboardPrefs.mode === 'minimal' ? 'full' : 'minimal';
        saveScoreboardPrefs();
        chrome.storage.local.set({ scoreboardMode: scoreboardPrefs.mode });
        updateScoreboardDOM();
    };
    sbEls.clearBtn.onclick = () => {
        finalizeSessionGame();
        resetScoreboard();
    };
    if (sbEls.pgnBtn) {
        sbEls.pgnBtn.onclick = () => {
            const pgn = buildPgnFromHistory();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(pgn)
                    .then(() => {
                        if (sbEls && sbEls.pgnBtn) sbEls.pgnBtn.textContent = 'Copied!';
                    })
                    .catch(() => {
                        if (sbEls && sbEls.pgnBtn) sbEls.pgnBtn.textContent = 'Gagal menyalin';
                    })
                    .finally(() => {
                        setTimeout(() => { if (sbEls && sbEls.pgnBtn) sbEls.pgnBtn.textContent = 'Copy PGN'; }, 1000);
                    });
            } else {
                sbEls.pgnBtn.textContent = 'Gagal menyalin';
                setTimeout(() => { if (sbEls && sbEls.pgnBtn) sbEls.pgnBtn.textContent = 'Copy PGN'; }, 1000);
            }
        };
    }
    sbEls.toggleBtn.onclick = () => {
        scoreboardCollapsed = !scoreboardCollapsed;
        scoreboardPrefs.collapsed = scoreboardCollapsed;
        saveScoreboardPrefs();
        updateScoreboardDOM();
    };
}

function ensureScoreboard() {
    if (!document.body || !scoreboardPrefs.enabled) return null;
    let panel = document.getElementById(SCOREBOARD_ID);
    if (!panel) {
        panel = document.createElement('div');
        panel.id = SCOREBOARD_ID;
        panel.style.cssText = [
            'position:fixed', 'z-index:999998',
            'background:rgba(26,28,32,0.95)', 'color:#f1f2f4', 'border:1px solid rgba(255,255,255,0.14)',
            'border-radius:10px', 'box-shadow:0 4px 14px rgba(0,0,0,0.45)',
            'font-family:system-ui,-apple-system,sans-serif',
            'overflow:hidden', 'user-select:none', '-webkit-user-select:none',
            'contain:layout style'
        ].join(';');
        document.body.appendChild(panel);
        buildScoreboardDOM(panel);
        applyScoreboardBounds(panel);
        bindScoreboardInteractions(panel);
        updateScoreboardDOM();
    }
    updateScoreboardVisibility();
    return panel;
}

function bindScoreboardInteractions(panel) {
    const getPoint = (e) => (e.touches && e.touches[0]) ? e.touches[0] : e;

    const onStart = (e) => {
        const target = e.target;
        const p = document.getElementById(SCOREBOARD_ID);
        if (!p || !target) return;
        if (target.closest && target.closest('button')) return;

        const pt = getPoint(e);
        const rect = p.getBoundingClientRect();
        if (target.closest && target.closest('#solver-sb-resize')) {
            e.preventDefault();
            scoreboardDragState = {
                mode: 'resize',
                startX: pt.clientX,
                startY: pt.clientY,
                startW: rect.width,
                startLeftVal: scoreboardPrefs.left
            };
        } else if (target.closest && target.closest('#solver-sb-header')) {
            e.preventDefault();
            scoreboardDragState = {
                mode: 'move',
                startX: pt.clientX,
                startY: pt.clientY,
                startRectLeft: rect.left,
                startRectTop: rect.top
            };
        }
    };

    if (!panel.dataset.sbBound) {
        panel.dataset.sbBound = '1';
        panel.addEventListener('mousedown', onStart);
        panel.addEventListener('touchstart', onStart, { passive: false });
    }

    if (scoreboardGlobalDragBound) return;
    scoreboardGlobalDragBound = true;

    const onMove = (e) => {
        if (!scoreboardDragState) return;
        const pt = getPoint(e);
        const dx = pt.clientX - scoreboardDragState.startX;
        const dy = pt.clientY - scoreboardDragState.startY;
        if (scoreboardDragState.mode === 'resize' || scoreboardDragState.mode === 'move') {
            e.preventDefault();
        }
        if (scoreboardRafId) return;
        scoreboardRafId = requestAnimationFrame(() => {
            scoreboardRafId = 0;
            const p = document.getElementById(SCOREBOARD_ID);
            if (!p || !scoreboardDragState) return;
            if (scoreboardDragState.mode === 'resize') {
                const newW = Math.max(115, Math.min(240, Math.round(scoreboardDragState.startW - dx)));
                if (scoreboardDragState.startLeftVal !== null) {
                    const widthChange = newW - scoreboardDragState.startW;
                    scoreboardPrefs.left = Math.max(8, scoreboardDragState.startLeftVal - widthChange);
                }
                scoreboardPrefs.width = newW;
                applyScoreboardBounds(p);
                updateScoreboardDOM();
            } else if (scoreboardDragState.mode === 'move') {
                scoreboardPrefs.left = scoreboardDragState.startRectLeft + dx;
                scoreboardPrefs.top = scoreboardDragState.startRectTop + dy;
                applyScoreboardBounds(p);
            }
        });
    };

    const onEnd = () => {
        if (!scoreboardDragState) return;
        const wasResize = scoreboardDragState.mode === 'resize';
        scoreboardDragState = null;
        saveScoreboardPrefs();
        if (wasResize) {
            chrome.storage.local.set({ scoreboardWidth: scoreboardPrefs.width });
        }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchend', onEnd);
}

function isOpeningBoardState(fen) {
    if (!fen) return false;
    const boardPart = fen.split(' ')[0];
    return boardPart === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR' ||
        /^rnbqkbnr\/pppppppp\/8\/8\/4P3\/8\/PPPP1PPP\/RNBQKBNR$/i.test(boardPart) ||
        /^rnbqkbnr\/pppppppp\/8\/8\/3P4\/8\/PPP1PPPP\/RNBQKBNR$/i.test(boardPart);
}

function currentAccuracyPercent() {
    if (scoreboardChessAccCount > 0) {
        return Math.max(0, Math.min(100, scoreboardChessAccSum / scoreboardChessAccCount));
    }
    if (scoreboardRankedMoves > 0) {
        const acpl = scoreboardTotalLoss / scoreboardRankedMoves;
        return Math.max(0, Math.min(100, 100 * Math.exp(-0.0038 * acpl)));
    }
    return null;
}

function recordScoreboardMove(fenKey, move, meta) {
    if (!move || move.length < 4) return;
    if (scoreboardSeenFens.size > 2 && isOpeningBoardState(fenKey)) {
        finalizeSessionGame();
        resetScoreboard();
    }
    const dedupKey = fenKey || move;
    if (scoreboardSeenFens.has(dedupKey)) return;
    scoreboardSeenFens.add(dedupKey);

    const cls = (meta && CLASSIFICATION_STYLES[meta.classification]) ? meta.classification : 'manual';
    const hasLoss = (meta && meta.loss !== null && meta.loss !== undefined && isFinite(Number(meta.loss)));
    const loss = hasLoss ? Math.max(0, Number(meta.loss)) : null;

    scoreboardCounts[cls] = (scoreboardCounts[cls] || 0) + 1;
    scoreboardTotalMoves += 1;
    sessionStats.moves = (sessionStats.moves || 0) + 1;
    sessionStats.counts = sessionStats.counts || createEmptyScoreCounts();
    sessionStats.counts[cls] = (sessionStats.counts[cls] || 0) + 1;
    if (loss !== null) {
        scoreboardRankedMoves += 1;
        scoreboardTotalLoss += loss;
        sessionStats.rankedMoves = (sessionStats.rankedMoves || 0) + 1;
        sessionStats.totalLoss = (sessionStats.totalLoss || 0) + loss;
    }
    const hasChessAcc = meta && meta.chessAcc !== null && meta.chessAcc !== undefined && isFinite(Number(meta.chessAcc));
    const chessAcc = hasChessAcc ? Math.max(0, Math.min(100, Number(meta.chessAcc))) : null;
    if (chessAcc !== null) {
        scoreboardChessAccSum += chessAcc;
        scoreboardChessAccCount += 1;
    }
    scoreboardHistory.unshift({ move, cls, loss, chessAcc });
    persistSessionStats();

    if (scoreboardPrefs.enabled) {
        ensureScoreboard();
        updateScoreboardDOM();
    }
}

function updateScoreboardDOM() {
    if (!sbEls || !sbEls.panel || !sbEls.panel.isConnected) return;
    applyScoreboardBounds(sbEls.panel);

    const w = scoreboardPrefs.width;
    const isMinimal = scoreboardPrefs.mode === 'minimal';
    const scale = Math.max(0.68, Math.min(1.22, w / 180));
    const compactGrid = !isMinimal && w < 150;
    const fontPx = Math.max(9.5, +(11.5 * scale).toFixed(1));
    const badgePx = Math.max(13, Math.round(16 * scale));
    const badgeFontPx = Math.max(8, Math.round(9 * scale));
    const padPx = Math.max(5, Math.round(7 * scale));

    const accNow = currentAccuracyPercent();
    const estAcc = accNow === null ? 100 : accNow;
    const accText = accNow !== null ? `${estAcc.toFixed(1)}%` : '-';

    sbEls.panel.style.fontSize = `${fontPx}px`;
    sbEls.header.style.padding = `${Math.max(4, padPx - 2)}px ${padPx}px`;
    sbEls.body.style.padding = `${padPx}px`;
    sbEls.body.style.display = scoreboardCollapsed ? 'none' : 'block';
    sbEls.toggleBtn.textContent = scoreboardCollapsed ? '+' : '−';
    sbEls.modeBtn.textContent = isMinimal ? '▤' : '◫';
    sbEls.title.textContent = scoreboardCollapsed
        ? `📊 ${scoreboardTotalMoves} | ${accNow !== null ? estAcc.toFixed(0) + '%' : '-'}`
        : (isMinimal ? '📊 Mini' : '📊 Scoreboard');

    sbEls.moves.textContent = String(scoreboardTotalMoves);
    sbEls.acc.textContent = accText;

    if (sbEls.evalWrap && sbEls.evalVal) {
        if (!scoreboardPrefs.evalEnabled) {
            sbEls.evalWrap.style.display = 'none';
        } else {
            sbEls.evalWrap.style.display = 'inline-block';
            sbEls.evalWrap.title = 'Evaluasi dari perspektif Anda';
            if (lastBookHit) {
                sbEls.evalVal.textContent = 'Book';
                sbEls.evalVal.style.color = '#5c8bb0';
            } else if (lastBestMate !== null && isFinite(lastBestMate)) {
                sbEls.evalVal.textContent = (lastBestMate > 0 ? '+M' : '-M') + Math.abs(lastBestMate);
                sbEls.evalVal.style.color = lastBestMate > 0 ? '#2ecc71' : '#e74c3c';
            } else if (currentEvalCp === null || currentEvalCp === undefined || !isFinite(currentEvalCp)) {
                sbEls.evalVal.textContent = '-';
                sbEls.evalVal.style.color = '#d6dae0';
            } else if (Math.abs(currentEvalCp) >= 90000) {
                const mateMoves = Math.max(1, Math.round((100000 - Math.abs(currentEvalCp)) / 100));
                sbEls.evalVal.textContent = (currentEvalCp > 0 ? '+M' : '-M') + mateMoves;
                sbEls.evalVal.style.color = currentEvalCp > 0 ? '#2ecc71' : '#e74c3c';
            } else {
                const pawns = currentEvalCp / 100;
                sbEls.evalVal.textContent = (pawns > 0 ? '+' : '') + pawns.toFixed(1);
                sbEls.evalVal.style.color = pawns >= 0.5 ? '#2ecc71' : (pawns <= -0.5 ? '#e74c3c' : '#d6dae0');
            }
        }
    }

    if (sbEls.evalBar && sbEls.evalFill) {
        sbEls.evalBar.style.display = scoreboardPrefs.evalEnabled ? 'block' : 'none';
        let pct = 50;
        if (lastBestMate !== null && isFinite(lastBestMate)) {
            pct = lastBestMate > 0 ? 100 : 0;
        } else if (currentEvalCp !== null && isFinite(currentEvalCp)) {
            pct = Math.max(5, Math.min(95, 50 + (currentEvalCp / 12)));
        }
        sbEls.evalFill.style.width = `${pct}%`;
        sbEls.evalFill.style.background = pct >= 55 ? '#2ecc71' : (pct <= 45 ? '#e74c3c' : '#96bc4b');
    }

    if (sbEls.statsBox) {
        if (!isMinimal && lastEngineStats && !lastEngineStats.bookHit && lastEngineStats.depth > 0) {
            const npsK = lastEngineStats.nps ? `${(lastEngineStats.nps / 1000).toFixed(0)}k` : '-';
            const nodesK = lastEngineStats.nodes ? `${(lastEngineStats.nodes / 1000).toFixed(1)}k` : '-';
            const hashPct = lastEngineStats.hashfull ? `${(lastEngineStats.hashfull / 10).toFixed(0)}%` : '0%';
            const topPv = lastEngineStats.pvLines && lastEngineStats.pvLines[0] ? lastEngineStats.pvLines[0].pv.split(' ').slice(0, 4).join(' ') : '';
            sbEls.statsBox.style.display = 'block';
            sbEls.statsBox.textContent = `d${lastEngineStats.depth} | ${nodesK} n | ${npsK} nps | H:${hashPct}${topPv ? `\nPV: ${topPv}` : ''}`;
            sbEls.statsBox.style.whiteSpace = 'pre-line';
        } else {
            sbEls.statsBox.style.display = 'none';
        }
    }
    if (sbEls.pgnBtn) {
        sbEls.pgnBtn.style.display = isMinimal ? 'none' : 'block';
    }

    sbEls.minimalWrap.style.display = isMinimal ? 'flex' : 'none';
    sbEls.fullWrap.style.display = isMinimal ? 'none' : (compactGrid ? 'grid' : 'block');
    if (compactGrid) {
        sbEls.fullWrap.style.gridTemplateColumns = '1fr 1fr';
        sbEls.fullWrap.style.gap = '3px';
    } else {
        sbEls.fullWrap.style.gap = '0';
    }

    CLASSIFICATION_ORDER.forEach(key => {
        const count = scoreboardCounts[key] || 0;
        if (isMinimal) {
            const cNode = sbEls.chipNodes[key];
            const showChip = count > 0 || key === 'best' || key === 'inaccuracy' || key === 'mistake' || key === 'blunder';
            cNode.chip.style.display = showChip ? 'inline-flex' : 'none';
            cNode.chip.style.opacity = count === 0 ? '0.45' : '1';
            cNode.dot.style.width = `${badgePx}px`;
            cNode.dot.style.height = `${badgePx}px`;
            cNode.dot.style.fontSize = `${badgeFontPx}px`;
            cNode.cnt.textContent = String(count);
        } else {
            const rNode = sbEls.rowNodes[key];
            rNode.row.style.opacity = count === 0 ? '0.46' : '1';
            rNode.row.style.fontWeight = count === 0 ? '400' : '600';
            rNode.dot.style.width = `${badgePx}px`;
            rNode.dot.style.height = `${badgePx}px`;
            rNode.dot.style.fontSize = `${badgeFontPx}px`;
            rNode.lbl.style.display = compactGrid ? 'none' : 'inline';
            rNode.cnt.textContent = String(count);
        }
    });

    const recentLimit = isMinimal ? 1 : (compactGrid ? 2 : 4);
    const items = scoreboardHistory.slice(0, recentLimit);
    if (!items.length) {
        sbEls.recent.innerHTML = `<span style="color:#8c939e;font-size:${Math.max(9, fontPx - 1)}px;">Menunggu langkahmu...</span>`;
    } else {
        sbEls.recent.innerHTML = items.map(item => {
            const st = CLASSIFICATION_STYLES[item.cls] || CLASSIFICATION_STYLES.manual;
            const lossTxt = (item.loss !== null && item.loss > 0) ? ` (-${item.loss})` : '';
            return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:${Math.max(9, fontPx - 1)}px;color:#cfd3da;padding:1px 0;">
                <span>${item.move.slice(0,2)}→${item.move.slice(2,4)}</span>
                <span style="color:${st.color};font-weight:700;">${st.symbol}${isMinimal || compactGrid ? '' : ' ' + st.label}${lossTxt}</span>
            </div>`;
        }).join('');
    }
}

function parseClockTextToMs(clock) {
    const text = (clock.textContent || '').trim();
    // Accept "m:ss", "m:ss.d", "h:mm:ss", "h:mm:ss.d" (chess.com shows tenths under 10s)
    const m = /^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:\.(\d))?$/.exec(text);
    if (!m) return null;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = m[3] !== undefined ? Number(m[3]) : null;
    const frac = m[4] !== undefined ? Number(m[4]) / 10 : 0;
    const secs = c === null ? a * 60 + b : a * 3600 + b * 60 + c;
    return isFinite(secs) ? Math.round((secs + frac) * 1000) : null;
}

function getIncrementSeconds() {
    // Try to read the increment from the game clock control (e.g. "180+2", "3+0") when visible.
    try {
        const els = document.querySelectorAll('[class*="time-control"], [data-time-control], .clock-control, [class*="clock-control"]');
        for (const el of els) {
            const text = String(el.getAttribute('data-time-control') || el.textContent || '');
            const m = /(\d+)\s*\+\s*(\d+)/.exec(text);
            if (m) {
                const inc = Number(m[2]);
                if (isFinite(inc) && inc >= 0 && inc <= 180) return inc;
            }
        }
    } catch (_) {}
    return 0;
}

function getClockState() {
    // Returns { selfMs, oppMs, selfActive, oppActive, incMs, found }
    // Chess.com clocks: .clock-component (bottom = player, top = opponent) or .clock-white/.clock-black.
    const empty = { selfMs: null, oppMs: null, selfActive: false, oppActive: false, incMs: getIncrementSeconds() * 1000, found: false };
    try {
        const clocks = Array.from(document.querySelectorAll('.clock-component, [class*="clock"]'));
        if (!clocks.length) { currentTimeControl = null; return empty; }
        const vh = window.innerHeight || 0;
        const playerColor = getPlayerColor();
        const playerIsWhite = playerColor !== 'b';
        const selfClock = [];
        const oppClock = [];
        const ambiguous = [];
        for (const c of clocks) {
            const ms = parseClockTextToMs(c);
            if (ms === null) continue;
            const rect = c.getBoundingClientRect();
            const isBottom = rect.top > vh / 2;
            const isWhiteClock = c.classList.contains('clock-white') ||
                (c.closest && c.closest('.clock-white')) ||
                /white/i.test(String(c.className || ''));
            const isBlackClock = c.classList.contains('clock-black') ||
                (c.closest && c.closest('.clock-black')) ||
                /black/i.test(String(c.className || ''));
            let mine;
            if (isWhiteClock && !isBlackClock) mine = playerIsWhite;
            else if (isBlackClock && !isWhiteClock) mine = !playerIsWhite;
            else mine = isBottom;
            (mine ? selfClock : oppClock).push(c);
            ambiguous.push({ c, mine, isBottom });
        }
        // If both clocks landed in the same bucket (layout changed / both hidden), do not guess wrong:
        // fall back to vertical ordering only if exactly one bottom and one top.
        if ((!selfClock.length || !oppClock.length) && ambiguous.length >= 2) {
            const bottoms = ambiguous.filter(x => x.isBottom);
            const tops = ambiguous.filter(x => !x.isBottom);
            if (bottoms.length === 1 && tops.length === 1) {
                selfClock.length = 0; oppClock.length = 0;
                selfClock.push(bottoms[0].c); oppClock.push(tops[0].c);
            }
        }
        const pick = (arr) => {
            if (!arr.length) return { ms: null, active: false };
            const activeEl = arr.find(c => c.classList.contains('clock-player-turn') || c.classList.contains('active') || c.querySelector('.clock-running, .clock-active'));
            const el = activeEl || arr[0];
            return { ms: parseClockTextToMs(el), active: Boolean(activeEl) };
        };
        const self = pick(selfClock);
        const opp = pick(oppClock);
        if (self.ms === null || opp.ms === null) {
            // One side unreadable: do not send a half clock (would give wrong budget).
            currentTimeControl = null;
            return { selfMs: self.ms, oppMs: opp.ms, selfActive: self.active, oppActive: opp.active, incMs: getIncrementSeconds() * 1000, found: self.ms !== null };
        }
        // Primary time control inferred from the first clock reading (same side to move):
        // e.g. "600+0". Kept once per game for the Otter time-control bucket.
        if (!currentTimeControl) {
            currentTimeControl = `${Math.round(Math.max(self.ms, opp.ms) / 1000)}+${getIncrementSeconds()}`;
        }
        return { selfMs: self.ms, oppMs: opp.ms, selfActive: self.active, oppActive: opp.active, incMs: getIncrementSeconds() * 1000, found: true };
    } catch (_) {
        return empty;
    }
}

function getRemainingTimeMs() {
    return getClockState().selfMs;
}

// Remaining clock + increment, for human-like time management:
// with a +2/+3 increment a player can safely think a bit longer even on a low clock.
function getTimeContext() {
    const st = getClockState();
    return { remaining: st.selfMs, incMs: (st.incMs && isFinite(st.incMs)) ? st.incMs : 0 };
}

function randomGaussian() {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function getEvalVolatility() {
    if (typeof lastEvalHistory === 'undefined' || !lastEvalHistory || lastEvalHistory.length < 2) return 0;
    const n = lastEvalHistory.length;
    let diff = Math.abs(lastEvalHistory[n - 1] - lastEvalHistory[n - 2]);
    if (n >= 3) diff = Math.max(diff, Math.abs(lastEvalHistory[n - 1] - lastEvalHistory[n - 3]) * 0.6);
    return Math.min(400, diff);
}

function getPvGap() {
    const pv = (typeof lastEngineStats !== 'undefined' && lastEngineStats) ? lastEngineStats.pvLines : null;
    if (pv && pv.length >= 2 && pv[0] && pv[1] && pv[0].cp !== null && pv[1].cp !== null && isFinite(pv[0].cp) && isFinite(pv[1].cp)) {
        return Math.max(0, pv[0].cp - pv[1].cp);
    }
    return 0;
}

function computeHumanizedDelay(isCapture, isBook, evalCp, complex) {
    const lo = Math.max(300, Math.min(Number(minDelay) || 800, Number(maxDelay) || 2000));
    const hi = Math.max(lo + 100, Math.max(Number(minDelay) || 800, Number(maxDelay) || 2000));
    if (speedMode === 'gm' || speedMode === 'bullet') {
        const base = speedMode === 'bullet' ? 40 : 60;
        return Math.round(base + Math.pow(Math.random(), 1.6) * (speedMode === 'bullet' ? 110 : 160));
    }
    if (speedMode === 'blitz') {
        // Blitz: fast but still human-jittered; no thinking spikes, clock-aware caps.
        const remainingBlitz = getRemainingTimeMs();
        let d = 60 + Math.pow(Math.random(), 1.7) * 290; // 60-350ms, skewed short
        if (remainingBlitz !== null) {
            if (remainingBlitz < 30000) d = Math.min(d, 250);
            if (remainingBlitz < 15000) d = Math.min(d, 180);
            if (remainingBlitz < 8000) d = Math.min(d, 120);
        }
        return Math.round(Math.max(50, d));
    }
    if (!smartTimingEnabled) {
        return Math.round(Math.max(400, lo + Math.random() * (hi - lo)));
    }

    const tc = getTimeContext();
    const remaining = tc.remaining;
    const incMs = tc.incMs;
    const clockSafe = (remaining === null || remaining > 60000);
    // In scramble, increment matters: 5s left with +3s increment is not the same as 5s with +0.
    const inScramble = remaining !== null && (remaining + incMs * 1.5) < 20000;
    const complexity = complex || {};

    // Opening / book moves: quick but widely dispersed
    if (isBook || scoreboardTotalMoves < 6) {
        const base = 320 + Math.pow(Math.random(), 1.7) * 900;
        return Math.round(Math.max(350, Math.min(clockSafe ? 1600 : 1100, base)));
    }

    const roll = Math.random();
    let delay;

    if (isCapture && roll < 0.55) {
        delay = 280 + Math.pow(Math.random(), 2.0) * 700;
    } else if (inScramble) {
        delay = 150 + Math.pow(Math.random(), 1.5) * 1100;
    } else if (roll < 0.12) {
        delay = 300 + Math.random() * 450;
    } else if (roll < 0.30) {
        delay = 700 + Math.random() * 1300;
    } else if (roll < 0.46) {
        delay = lo + Math.pow(Math.random(), 1.3) * (hi - lo);
    } else if (roll < 0.58) {
        delay = 1800 + Math.random() * 2600;
    } else if (roll < 0.68 && clockSafe) {
        const deep = Math.abs(evalCp || 0) >= 120 || Math.random() < 0.5;
        delay = deep ? 4200 + Math.random() * 5200 : 2600 + Math.random() * 2400;
    } else {
        const mid = lo + Math.random() * (hi - lo);
        delay = mid + randomGaussian() * ((hi - lo) * 0.22);
    }

    // Visible complexity nudge (human-like): volatile eval, narrow PV gap, many pieces, middlegame
    const pvGap = complexity.pvGap !== undefined ? complexity.pvGap : getPvGap();
    const volatility = complexity.volatility !== undefined ? complexity.volatility : getEvalVolatility();
    const pieces = complexity.pieces !== undefined ? complexity.pieces : 32;
    let mult = 1.0;
    if (pvGap > 0 && pvGap <= 25) mult += 0.28; // close alternatives => harder decision
    else if (pvGap > 0 && pvGap <= 60) mult += 0.12;
    if (volatility >= 80) mult += 0.25;
    else if (volatility >= 30) mult += 0.10;
    if (pieces >= 24) mult += 0.10; // middlegame
    if (pieces <= 10) mult -= 0.12; // endgame quicker
    if (Math.abs(evalCp || 0) >= 450) mult -= 0.25; // clearly winning/losing => humans rush
    if (inScramble) mult = Math.min(mult, 0.8);

    // Time management: budget proportional to remaining clock (+ increment allowance)
    if (remaining !== null) {
        const eff = remaining + incMs * 2;
        const budget = Math.min(clockSafe ? 9000 : 3000, Math.max(500, eff * 0.035));
        delay = Math.min(delay, budget);
    }
    // Random jitter per move even after multipliers
    mult *= 0.85 + Math.random() * 0.5;
    delay *= mult;
    if (remaining !== null && remaining + incMs * 2 < 30000) {
        delay = Math.min(delay, Math.max(600, (remaining + incMs * 2) * 0.2));
    }
    return Math.round(Math.max(280, delay));
}

function highlightMove(move, altMoves = [], moveMeta = {}, fenKey = '', bestCp = null, bestMate = null, bookHit = false, engineStats = null) {
    removeHighlights();
    const playerColor = getPlayerColor();
    if (!playerColor) return;
    const isFlipped = playerColor === 'b';
    if (currentTurn !== playerColor) return;

    if (!move || move.length < 4) return;
    if (!boardElement) return;

    // Consistent game-over check (Bug #19 fix)
    if (isGameOver()) {
        return;
    }

    lastBookHit = Boolean(bookHit);
    lastBestMate = (bestMate !== null && bestMate !== undefined && isFinite(Number(bestMate))) ? Number(bestMate) : null;
    lastEngineStats = engineStats || null;
    if (bestCp !== null && bestCp !== undefined && isFinite(Number(bestCp))) {
        currentEvalCp = Number(bestCp);
    } else if (bookHit || lastBestMate !== null) {
        currentEvalCp = null;
    }
    if (scoreboardPrefs.enabled) {
        ensureScoreboard();
        updateScoreboardDOM();
    }

    const primaryMeta = moveMeta[move] || { classification: 'best', loss: 0 };
    const primaryStyle = CLASSIFICATION_STYLES[primaryMeta.classification] || CLASSIFICATION_STYLES.best;

    // Save pending turn analysis so Scoreboard records the ACTUAL move the user takes
    pendingTurnAnalysis = {
        fen: fenKey,
        grid: cloneGrid(lastGrid),
        playerColor: playerColor,
        bestMove: move,
        moveMeta: moveMeta
    };
    if (!initialHistoryFen && fenKey) {
        initialHistoryFen = fenKey;
        initialHistoryGrid = cloneGrid(lastGrid);
        initialHistorySide = fenKey.split(' ')[1] || 'w';
        // Exact slider target: accuracy calibration follows HumanTargetAccuracy directly.
        gameTargetAccuracy = Math.max(75, Math.min(98, Number(humanTargetAccuracyForGame) || 87));
        lastEvalHistory = [];
        if (debugMode) console.log('[Solver Debug] Game target accuracy:', gameTargetAccuracy + '%');
    }
    if (typeof lastEvalHistory !== 'undefined' && currentEvalCp !== null && isFinite(currentEvalCp)) {
        lastEvalHistory.push(Number(currentEvalCp));
        if (lastEvalHistory.length > 8) lastEvalHistory.shift();
    }

    if (!isVisualsHidden) {
        const container = getOverlay(); // Creates new if removed
        if (container) {
            const from = move.substring(0, 2);
            const to = move.substring(2, 4);

            console.log(`Solver: Move ${from}->${to} [${primaryStyle.label} ${primaryStyle.symbol}, loss=${primaryMeta.loss}] (${playerColor === 'w' ? 'White' : 'Black'})`);

            const isTopBest = (cls) => cls === 'brilliant' || cls === 'great' || cls === 'best';
            const arrowsToDraw = [{
                from,
                to,
                color: isTopBest(primaryMeta.classification) ? '#00e600' : '#ffcc00',
                opacity: 0.92,
                style: primaryStyle,
                isPrimary: true
            }];

            if (altMoves && altMoves.length > 0) {
                altMoves.slice(0, 2).forEach(m => {
                    if (m !== move && m.length >= 4) {
                        const altFrom = m.substring(0, 2);
                        const altTo = m.substring(2, 4);
                        if (altTo !== to || altFrom !== from) {
                            const altMeta = moveMeta[m] || { classification: 'good' };
                            const altStyle = CLASSIFICATION_STYLES[altMeta.classification] || CLASSIFICATION_STYLES.good;
                            const altIsBest = isTopBest(altMeta.classification);
                            arrowsToDraw.push({
                                from: altFrom,
                                to: altTo,
                                color: altIsBest ? '#00e600' : '#ffcc00',
                                opacity: altIsBest ? 0.92 : 0.85,
                                style: altStyle,
                                isPrimary: altIsBest
                            });
                        }
                    }
                });
            }

            // Draw yellow alternative arrows first, then green best-move arrow(s) on top
            arrowsToDraw.sort((a, b) => (a.color === '#00e600' ? 1 : 0) - (b.color === '#00e600' ? 1 : 0));
            const badgedSquares = new Set();
            arrowsToDraw.forEach(item => {
                drawArrow(container, item.from, item.to, isFlipped, item.color, item.opacity);
                if (!badgedSquares.has(item.to)) {
                    badgedSquares.add(item.to);
                    drawBadge(container, item.to, isFlipped, item.style, item.isPrimary);
                }
            });
        }
    }

    // Bug #2 fix: cancel any pending auto-move timer before scheduling a new one
    if (autoMoveTimer) {
        clearTimeout(autoMoveTimer);
        autoMoveTimer = null;
    }

    // Bug #6 fix: Analysis mode is strictly Hints Only (never auto-move)
    if (isAutoMoveEnabled && speedMode !== 'analysis') {
        const from = move.substring(0, 2);
        const to = move.substring(2, 4);
        const promotionChar = move.length > 4 ? move[4] : null;
        const toFile = to.charCodeAt(0) - 97;
        const toRank = parseInt(to[1], 10) - 1;
        const isCapture = Boolean(lastGrid && lastGrid[7 - toRank] && lastGrid[7 - toRank][toFile]);
        let pieceCountNow = 0;
        if (lastGrid) lastGrid.forEach(row => row.forEach(p => { if (p) pieceCountNow += 1; }));
        const moveDelay = computeHumanizedDelay(isCapture, lastBookHit, currentEvalCp, {
            pvGap: getPvGap(),
            volatility: getEvalVolatility(),
            pieces: pieceCountNow
        });
        const isFast = speedMode === 'gm' || speedMode === 'bullet';
        const scheduledFen = lastFen;
        const scheduledPositionKey = lastPositionKey;

        console.log(`Solver: Auto-moving ${from}->${to}${promotionChar ? '=' + promotionChar : ''} (${speedMode}, ${moveDelay}ms)`);

        const tryAutoMove = (attempt) => {
            autoMoveTimer = null;
            if (!isEnabled || isGameOver()) return;
            if (scheduledFen && lastFen !== scheduledFen) return;
            if (currentTurn !== playerColor) return;
            if (!boardElement || !boardElement.isConnected) return;
            const squareClass = `square-${from.charCodeAt(0) - 96}${from[1]}`;
            const pieceReady = Boolean(boardElement.querySelector(`.piece.${squareClass}`) || boardElement.querySelector(`.${squareClass}`));
            const turnReady = detectTurnFromDOM();
            if ((!pieceReady || (turnReady && turnReady !== playerColor)) && attempt < 4) {
                autoMoveTimer = setTimeout(() => tryAutoMove(attempt + 1), 150);
                return;
            }
            lastAutoMoveInfo = { fen: fenKey, move: move };
            simulateMove(from, to, isFlipped, null, null, isFast, promotionChar);
            checkCModeUpdate();

            // B2 watchdog: if board did not change after the simulated move, unstick the solver
            if (autoMoveWatchdog) clearTimeout(autoMoveWatchdog);
            autoMoveWatchdog = setTimeout(() => {
                autoMoveWatchdog = null;
                if (!isEnabled || isGameOver()) return;
                if (lastPositionKey !== scheduledPositionKey) return; // move landed
                if (autoMoveTimer) return; // still retrying another scheduled move
                console.warn('Solver: Auto-move did not land, retrying…');
                lastAutoMoveInfo = null;
                lastFen = '';
                lastPositionKey = '';
                analyzeBoard();
            }, 1500);
        };
        autoMoveTimer = setTimeout(() => tryAutoMove(0), moveDelay);
    }
}

function getBoardSvg(container) {
    let svg = container.querySelector('svg');
    const svgNs = "http://www.w3.org/2000/svg";
    if (!svg) {
        svg = document.createElementNS(svgNs, "svg");
        svg.style.position = "absolute";
        svg.style.top = "0";
        svg.style.left = "0";
        svg.style.width = "100%";
        svg.style.height = "100%";
        svg.style.pointerEvents = "none";
        svg.setAttribute('viewBox', '0 0 8 8');
        svg.appendChild(document.createElementNS(svgNs, "defs"));
        container.appendChild(svg);
    }
    return svg;
}

function getSquareCoordsInViewBox(sq, isFlipped) {
    const fileMap = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 };
    const f = fileMap[sq[0]];
    const r = parseInt(sq[1], 10);
    if (!f || !r || isNaN(f) || isNaN(r)) return { x: 0, y: 0 };
    return !isFlipped
        ? { x: (f - 1) + 0.5, y: (8 - r) + 0.5 }
        : { x: (8 - f) + 0.5, y: (r - 1) + 0.5 };
}

function drawArrow(container, from, to, isFlipped, color = '#96bc4b', opacity = 0.92) {
    const svg = getBoardSvg(container);
    const svgNs = "http://www.w3.org/2000/svg";
    const defs = svg.querySelector('defs');
    const markerId = 'arrow-' + color.replace('#', '');

    if (defs && !defs.querySelector(`#${markerId}`)) {
        const marker = document.createElementNS(svgNs, "marker");
        marker.setAttribute("id", markerId);
        marker.setAttribute("markerWidth", "4");
        marker.setAttribute("markerHeight", "4");
        marker.setAttribute("refX", "2");
        marker.setAttribute("refY", "2");
        marker.setAttribute("orient", "auto");
        const path = document.createElementNS(svgNs, "path");
        path.setAttribute("d", "M0,0 L4,2 L0,4");
        path.setAttribute("fill", color);
        marker.appendChild(path);
        defs.appendChild(marker);
    }

    const c1 = getSquareCoordsInViewBox(from, isFlipped);
    const c2 = getSquareCoordsInViewBox(to, isFlipped);

    const line = document.createElementNS(svgNs, "line");
    line.setAttribute("x1", c1.x);
    line.setAttribute("y1", c1.y);
    line.setAttribute("x2", c2.x);
    line.setAttribute("y2", c2.y);
    line.setAttribute("stroke", color);
    line.setAttribute("stroke-width", "0.15");
    line.setAttribute("stroke-opacity", String(opacity));
    line.setAttribute("marker-end", `url(#${markerId})`);

    svg.appendChild(line);
}

function drawBadge(container, sq, isFlipped, style, isPrimary = true) {
    const svg = getBoardSvg(container);
    const svgNs = "http://www.w3.org/2000/svg";
    const center = getSquareCoordsInViewBox(sq, isFlipped);
    const bx = center.x + 0.30;
    const by = center.y - 0.30;
    const radius = isPrimary ? 0.19 : 0.14;

    const g = document.createElementNS(svgNs, "g");
    g.setAttribute("opacity", isPrimary ? "0.97" : "0.78");

    const circle = document.createElementNS(svgNs, "circle");
    circle.setAttribute("cx", String(bx));
    circle.setAttribute("cy", String(by));
    circle.setAttribute("r", String(radius));
    circle.setAttribute("fill", style.color);
    circle.setAttribute("stroke", "#ffffff");
    circle.setAttribute("stroke-width", isPrimary ? "0.03" : "0.02");

    const text = document.createElementNS(svgNs, "text");
    text.setAttribute("x", String(bx));
    text.setAttribute("y", String(by + (isPrimary ? 0.065 : 0.048)));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("fill", "#ffffff");
    text.setAttribute("font-family", "system-ui, -apple-system, sans-serif");
    text.setAttribute("font-weight", "800");
    text.setAttribute("font-size", isPrimary ? "0.19" : "0.14");
    text.textContent = style.symbol;

    g.appendChild(circle);
    g.appendChild(text);
    svg.appendChild(g);
}

// Pure timing plan for simulateMove: drag must start after the hover delay,
// and the drop (mouseup) must fire only after beginDrag + the full drag duration.
function computeSimulateTimings(isFastMode, hoverDelay, dragDuration) {
    const beginDelay = isFastMode ? 0 : Math.max(0, Number(hoverDelay) || 0);
    const drag = Math.max(0, Number(dragDuration) || 0);
    return { beginDelay, dragDuration: drag, dropDelay: beginDelay + drag };
}

function simulateMove(from, to, isFlipped, ignoredRect, ignoredSquareSize, isFastMode = false, promotionChar = null) {
    // REFRESH COORDINATES: Rect passed from outside is likely stale due to debounce/timeouts
    if (!boardElement) return;
    const rect = boardElement.getBoundingClientRect();
    const squareSize = rect.width / 8;



    // Center point adjustment (0.5 is center).
    // Use 0.25 (25%) to grab VERY HIGH on 3D pieces to prevent "slipping down"
    const CENTER_OFFSET = 0.25;
    // NEW: DOM-based coordinate lookup (pixel-perfect) with RANDOM OFFSET for human-like behavior
    const getCoords = (sq) => {
        const fileMap = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 };
        const f = fileMap[sq[0]];
        const r = parseInt(sq[1]);
        if (!f || !r) return { x: NaN, y: NaN };

        // Random offset: ±5% of square size for X only (small variance for anti-detection)
        const randomOffsetX = () => (Math.random() - 0.5) * 0.1; // -0.05 to +0.05

        // Special handling for VISUAL bottom row - pieces often extend below square
        // If NOT flipped (White): bottom row = rank 1
        // If flipped (Black): bottom row = rank 8
        const isVisualBottomRow = isFlipped ? (r === 8) : (r === 1);
        const yOffset = isVisualBottomRow ? 0.15 : CENTER_OFFSET; // Grab higher on bottom row

        // Build the square class name
        const squareClass = `square-${f}${r}`;

        // Try to find the piece on this square first
        let targetEl = boardElement.querySelector(`.piece.${squareClass}`);

        // Fallback to the square itself
        if (!targetEl) {
            targetEl = boardElement.querySelector(`.${squareClass}`);
        }

        if (targetEl) {
            const elRect = targetEl.getBoundingClientRect();
            // Click near center - X has small random, Y is fixed for accuracy
            return {
                x: elRect.left + elRect.width * (0.5 + randomOffsetX()),
                y: elRect.top + elRect.height * yOffset
            };
        }

        // Fallback to calculated (old method)
        let left, top;
        if (!isFlipped) {
            left = (f - 1) * squareSize + squareSize * (0.5 + randomOffsetX());
            top = (8 - r) * squareSize + squareSize * yOffset;
        } else {
            left = (8 - f) * squareSize + squareSize * (0.5 + randomOffsetX());
            top = (r - 1) * squareSize + squareSize * yOffset;
        }
        return {
            x: rect.left + left,
            y: rect.top + top
        };
    };

    const fromCoords = getCoords(from);
    const toCoords = getCoords(to);



    if (!Number.isFinite(fromCoords.x) || !Number.isFinite(fromCoords.y) ||
        !Number.isFinite(toCoords.x) || !Number.isFinite(toCoords.y)) {
        return;
    }

    // ULTRA ROBUST HYBRID EVENT DISPATCHER
    const dispatchAll = (el, type, x, y, buttons = 1) => {
        const opts = {
            bubbles: true, cancelable: true, view: window,
            clientX: x, clientY: y,
            screenX: x + (window.screenX || 0), screenY: y + (window.screenY || 0),
            buttons: buttons, pointerId: 1, isPrimary: true
        };
        // 1. Pointer Events
        try { el.dispatchEvent(new PointerEvent('pointer' + type, opts)); } catch (e) { }
        // 2. Mouse Events
        if (type === 'down') el.dispatchEvent(new MouseEvent('mousedown', opts));
        if (type === 'move') el.dispatchEvent(new MouseEvent('mousemove', opts));
        if (type === 'up') el.dispatchEvent(new MouseEvent('mouseup', opts));
        if (type === 'over') el.dispatchEvent(new MouseEvent('mouseover', opts));
        if (type === 'enter') el.dispatchEvent(new MouseEvent('mouseenter', opts));
    };

    const startX = fromCoords.x;
    const startY = fromCoords.y;

    // Robust Source Finding - Distance Based
    const els = document.elementsFromPoint(startX, startY);

    // Sort by distance to center (Fix for 3D pieces overlapping)
    const sorted = els.map(e => {
        const r = e.getBoundingClientRect();
        // Calculate center of element
        const centerX = r.left + r.width / 2;
        const centerY = r.top + r.height / 2;
        // Distance to click point
        const dist = Math.hypot(centerX - startX, centerY - startY);
        return { el: e, dist: dist };
    }).sort((a, b) => a.dist - b.dist);

    // PRIORITY 1: Find a PIECE that matches the expected square (Best for 3D overlap)
    const fileMap = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 };
    const f = fileMap[from[0]];
    const r = parseInt(from[1]);
    const expectedSquareClass = `square-${f}${r}`;

    let sourceEntry = sorted.find(entry => {
        const c = String(entry.el.className || "");
        // Check for piece AND optionally checking if it belongs to the right square
        // Note: Some sites might not put square class on piece, but Chess.com usually does.
        const isPiece = !c.includes('solver') && !c.includes('highlight') && (c.includes('piece') || c.includes('drag'));
        if (!isPiece) return false;

        // If the piece has a square class, it MUST match. If no square class, accept it (riskier but needed).
        if (c.includes('square-')) {
            return c.includes(expectedSquareClass);
        }
        return true;
    });

    // Fallback: If strict match failed, try any piece (old logic, but lower priority)
    if (!sourceEntry) {
        sourceEntry = sorted.find(entry => {
            const c = String(entry.el.className || "");
            return !c.includes('solver') && !c.includes('highlight') && (c.includes('piece') || c.includes('drag'));
        });
    }

    // PRIORITY 2: Find a SQUARE (fallback)
    if (!sourceEntry) {
        sourceEntry = sorted.find(entry => {
            const c = String(entry.el.className || "");
            return !c.includes('solver') && c.includes('square');
        });
    }

    let sourceEl = sourceEntry ? sourceEntry.el : els[0];

    // PRIORITY 3: Direct DOM lookup if still not found
    if (!sourceEl && boardElement) {
        const fileMap = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 };
        const f = fileMap[from[0]];
        const r = parseInt(from[1]);
        const squareClass = `square-${f}${r}`;

        // Try piece first, then square
        sourceEl = boardElement.querySelector(`.piece.${squareClass}`) ||
            boardElement.querySelector(`.${squareClass}`);
    }

    if (!sourceEl) {

        return;
    }

    // Debug Log for User Feedback


    // Helper to get FRESH coordinates (recalculates each time to handle viewport changes)
    const getFreshCoords = (sq) => {
        const fileMap = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 };
        const f = fileMap[sq[0]];
        const r = parseInt(sq[1]);
        if (!f || !r) return { x: 0, y: 0 };

        const freshRect = boardElement.getBoundingClientRect();
        const sqSize = freshRect.width / 8;

        let left, top;
        // Check for Visual Bottom Row (Rank 1 for White, Rank 8 for Black)
        // const isVisualBottomRow = isFlipped ? (r === 8) : (r === 1);

        // GLOBAL FIX: Always grab HIGH (20% from top) to avoid hitting pieces in the row below
        // This fixes the issue where clicking row 2 hits the head of pieces in row 1.
        const yOffset = 0.2;

        if (!isFlipped) {
            left = (f - 1) * sqSize + sqSize * 0.5;
            top = (8 - r) * sqSize + sqSize * yOffset;
        } else {
            left = (8 - f) * sqSize + sqSize * 0.5;
            top = (r - 1) * sqSize + sqSize * yOffset;
        }
        return {
            x: freshRect.left + left,
            y: freshRect.top + top
        };
    };

    // ACTION SEQUENCE (human-like: hover delay -> grab -> curved drag -> drop)
    // Reuse the coordinates computed above (fromCoords/toCoords) instead of
    // recomputing the same squares a second time via getFreshCoords.
    const start = fromCoords;
    const end0 = toCoords;
    const dragDistancePixels = Math.hypot(end0.x - start.x, end0.y - start.y);
    const freshRect = boardElement.getBoundingClientRect();
    const isShortMove = dragDistancePixels < (freshRect.width / 8) * 1.5;

    const isBlitz = speedMode === 'blitz';
    const hoverDelay = isFastMode ? 0 : (isBlitz ? Math.round(25 + Math.random() * 65) : Math.round(45 + Math.random() * 140));
    let dragDuration;
    if (isFastMode) {
        dragDuration = 30;
    } else if (isBlitz) {
        dragDuration = isShortMove ? 110 + Math.random() * 130 : 90 + Math.random() * 150;
    } else {
        dragDuration = isShortMove ? 180 + Math.random() * 220 : 140 + Math.random() * 280;
    }

    // Quadratic Bezier control point with random perpendicular offset (curved mouse path)
    const midX = (start.x + end0.x) / 2;
    const midY = (start.y + end0.y) / 2;
    const perpX = -(end0.y - start.y);
    const perpY = (end0.x - start.x);
    const perpLen = Math.hypot(perpX, perpY) || 1;
    const curveAmount = (isFastMode ? 0 : (Math.random() - 0.5) * 0.28) * dragDistancePixels;
    const ctrlX = midX + (perpX / perpLen) * curveAmount + (Math.random() - 0.5) * 10;
    const ctrlY = midY + (perpY / perpLen) * curveAmount + (Math.random() - 0.5) * 10;

    const bezier = (t) => {
        const u = 1 - t;
        return {
            x: u * u * start.x + 2 * u * t * ctrlX + t * t * end0.x,
            y: u * u * start.y + 2 * u * t * ctrlY + t * t * end0.y
        };
    };

    const beginDrag = () => {
        dispatchAll(sourceEl, 'over', start.x, start.y, 0);
        dispatchAll(sourceEl, 'enter', start.x, start.y, 0);
        dispatchAll(sourceEl, 'down', start.x, start.y, 1);

        // Drag steps with easing (slow start, fast middle, settle at end)
        const steps = isFastMode ? 1 : (4 + Math.floor(Math.random() * 4));
        const timings = [];
        for (let i = 1; i <= steps; i++) {
            const raw = i / (steps + 1);
            const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2; // easeInOutQuad
            timings.push({ pos: bezier(eased), t: (dragDuration / (steps + 1)) * i });
        }
        timings.forEach(({ pos, t }) => {
            setTimeout(() => {
                const freshFrom = getFreshCoords(from);
                const freshTo = getFreshCoords(to);
                // blend fresh target with curve offset so board movement stays accurate
                const dx = pos.x - start.x;
                const dy = pos.y - start.y;
                dispatchAll(sourceEl, 'move', freshFrom.x + dx, freshFrom.y + dy, 1);
            }, t);
        });
    };

    const simTimings = computeSimulateTimings(isFastMode, hoverDelay, dragDuration);
    if (simTimings.beginDelay > 0) setTimeout(beginDrag, simTimings.beginDelay); else beginDrag();

    // 4. Drop (At Destination) — must fire after beginDrag + the full drag,
    // otherwise mouseup can happen before the drag has even started.
    setTimeout(() => {
        const freshEnd = getFreshCoords(to);
        const endX = freshEnd.x;
        const endY = freshEnd.y;

        const destEls = document.elementsFromPoint(endX, endY);
        const destEl = destEls.find(e => {
            const c = String(e.className || "");
            return !c.includes('solver') && !c.includes('highlight') && (c.includes('piece') || c.includes('square'));
        }) || destEls[0] || sourceEl;

        // Extra move event right before drop
        dispatchAll(destEl, 'move', endX, endY, 1);

        // Small delay then release
        setTimeout(() => {
            dispatchAll(destEl, 'up', endX, endY, 0);

            // 5. Finalize with Click (Fallback for short moves). Skip during promotion:
            // an extra click on the promotion square can dismiss/confuse the promotion chooser.
            if (isShortMove && !promotionChar) {
                setTimeout(() => {
                    destEl.dispatchEvent(new MouseEvent('click', {
                        bubbles: true, cancelable: true, view: window,
                        clientX: endX, clientY: endY, buttons: 0
                    }));
                }, 50);
            }

            // 6. Handle Promotion: robust multi-selector + retry (chess.com DOM varies).
            if (promotionChar) {
                const promoColor = isFlipped ? 'b' : 'w';
                const want = String(promotionChar).toLowerCase();
                const matchesPromo = (el) => {
                    const cls = String(el.className || '');
                    const dp = String(el.getAttribute && el.getAttribute('data-piece') || '');
                    const aria = String(el.getAttribute && el.getAttribute('aria-label') || '').toLowerCase();
                    const pieceChar = /^[wb][qrbn]$/i.test(dp) ? dp.slice(1).toLowerCase() : '';
                    if (pieceChar === want) return true;
                    // class tokens like "wq", "promotion-piece wq", "promotion-piece.q" (avoid matching "queen" wrongly)
                    if (new RegExp(`(^|\\s)${promoColor}${want}(\\s|$)`).test(cls)) return true;
                    if (/\bpromotion-piece\b/.test(cls) && new RegExp(`(^|\\s)${want}(\\s|$)`).test(cls)) return true;
                    if (/\bpromotion-piece\b/.test(cls) && new RegExp(`\\b${want}\\b`).test(cls)) return true;
                    if (aria && new RegExp(`\\b${want === 'q' ? 'queen' : want === 'r' ? 'rook' : want === 'b' ? 'bishop' : 'knight'}\\b`).test(aria) && (/promotion|choose/i.test(cls) || /promotion/i.test(aria))) return true;
                    return false;
                };
                const findPromo = () => {
                    const candidates = Array.from(document.querySelectorAll('.promotion-piece, [class*="promotion-piece"], [class*="promotion-window"] [class*="piece"], [class*="promotion"] [data-piece]'));
                    return candidates.find(matchesPromo) || null;
                };
                let promoAttempts = 0;
                const tryPromo = () => {
                    promoAttempts++;
                    const elem = findPromo();
                    if (elem) {
                        console.log(`Solver: Auto-promoting to ${promoColor}${want} (attempt ${promoAttempts})`);
                        // Fire pointer + mouse sequence; chess.com listens to pointer/mousedown on the chooser.
                        try { elem.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, view: window })); } catch (_) {}
                        try { elem.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, view: window })); } catch (_) {}
                        elem.click();
                        elem.dispatchEvent(new MouseEvent('click', { bubbles: true, view: window }));
                        return;
                    }
                    if (promoAttempts < 12) {
                        setTimeout(tryPromo, 120);
                    } else {
                        console.warn("Solver: Promotion window not found after retries!");
                    }
                };
                setTimeout(tryPromo, 180);
            }
        }, 20);
    }, simTimings.dropDelay);
}

// --- C-Mode (Combine Mode) ---
let cModeEnabled = false;
let cModeMovesLeft = 0;

// Function called AFTER every auto-move
function checkCModeUpdate() {
    if (!cModeEnabled) return;

    cModeMovesLeft--;

    if (cModeMovesLeft <= 0) {
        // Bug #14 fix: exclude 'analysis' (Hints Only) when auto-move is enabled
        const modes = isAutoMoveEnabled
            ? ['human', 'balance', 'gm', 'master', 'blitz', 'bullet']
            : ['human', 'balance', 'gm', 'master', 'blitz', 'bullet', 'analysis'];
        const randomMode = modes[Math.floor(Math.random() * modes.length)];
        const delayPresets = {
            human:    { min: 800,  max: 2000 },
            balance:  { min: 900,  max: 2400 },
            gm:       { min: 300,  max: 800 },
            master:   { min: 1000, max: 2500 },
            blitz:    { min: 350,  max: 900 },
            bullet:   { min: 120,  max: 380 },
            analysis: { min: 3500, max: 5000 }
        };
        const preset = delayPresets[randomMode] || delayPresets.human;

        speedMode = randomMode;
        minDelay = preset.min;
        maxDelay = preset.max;
        console.log(`Solver: C-Mode switched to ${speedMode}`);

        chrome.storage.local.set({
            speedMode: randomMode,
            minDelay: preset.min,
            maxDelay: preset.max
        });

        cModeMovesLeft = 1 + Math.floor(Math.random() * 2); // 1 or 2 moves
        console.log(`Solver: C-Mode next switch in ${cModeMovesLeft} moves`);
    }
}

// Cleanup any legacy floating buttons if injected by an older version
const _oldResetBtn = document.getElementById('solver-reset-btn');
if (_oldResetBtn) _oldResetBtn.remove();
const _oldCModeBtn = document.getElementById('solver-cmode-btn');
if (_oldCModeBtn) _oldCModeBtn.remove();

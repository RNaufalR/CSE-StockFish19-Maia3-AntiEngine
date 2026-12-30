document.addEventListener('DOMContentLoaded', () => {
    function t(key, fallback) {
        try {
            if (chrome.i18n && chrome.i18n.getMessage) {
                const msg = chrome.i18n.getMessage(key);
                if (msg) return msg;
            }
        } catch (_) {}
        return fallback;
    }
    function applyI18n() {
        const map = [
            ['health-panel .status-row:nth-child(1) .status-label', t('healthMaia', 'Maia-3')],
            ['health-panel .status-row:nth-child(2) .status-label', t('healthEngine', 'Engine')],
            ['health-panel .status-row:nth-child(3) .status-label', t('healthClock', 'Jam')]
        ];
        for (const [sel, text] of map) {
            const el = document.querySelector(sel);
            if (el) el.textContent = text;
        }
        const maiaLabel = document.querySelector('#maia-check') && document.querySelector('#maia-check').closest('.switch-container') && document.querySelector('#maia-check').closest('.switch-container').querySelector('.switch-label');
        if (maiaLabel) maiaLabel.textContent = t('maiaToggle', maiaLabel.textContent);
    }
    applyI18n();

    const toggleBtn = document.getElementById('toggle-btn');
    const autoMoveCheck = document.getElementById('auto-move-check');
    const hideVisualsCheck = document.getElementById('hide-visuals-check');
    const cmodeCheck = document.getElementById('cmode-check');
    const openingBookCheck = document.getElementById('opening-book-check');
    const smartTimingCheck = document.getElementById('smart-timing-check');
    const maiaCheck = document.getElementById('maia-check');
    const resetStatsWithBoard = document.getElementById('reset-stats-with-board');
    const resetSolverBtn = document.getElementById('reset-solver-btn');
    const scoreboardCheck = document.getElementById('scoreboard-check');
    const scoreboardSettings = document.getElementById('scoreboard-settings');
    const scoreboardModeSelect = document.getElementById('scoreboard-mode-select');
    const scoreboardSizeRange = document.getElementById('scoreboard-size-range');
    const scoreboardSizeVal = document.getElementById('scoreboard-size-val');
    const evalIndicatorCheck = document.getElementById('eval-indicator-check');
    const scoreboardResetBtn = document.getElementById('scoreboard-reset-btn');
    const copyPgnBtn = document.getElementById('copy-pgn-btn');
    const statusText = document.getElementById('status-text');
    const engineStatus = document.getElementById('engine-status');
    const healthPanel = document.getElementById('health-panel');
    const healthMaia = document.getElementById('health-maia');
    const healthEngine = document.getElementById('health-engine');
    const healthClock = document.getElementById('health-clock');
    const versionBadge = document.getElementById('version-badge');
    const openOptionsBtn = document.getElementById('open-options-btn');
    const profileSelect = document.getElementById('profile-select');

    // Speed & Human Calibration Elements
    const speedModeSelect = document.getElementById('speed-mode-select');
    const humanAccRange = document.getElementById('human-acc-range');
    const humanAccVal = document.getElementById('human-acc-val');
    const humanEloRange = document.getElementById('human-elo-range');
    const humanEloVal = document.getElementById('human-elo-val');
    const minDelayInput = document.getElementById('min-delay');
    const maxDelayInput = document.getElementById('max-delay');

    // Default delay presets for each mode (in ms)
    const DELAY_PRESETS = {
        human:    { min: 800,  max: 2000 },
        balance:  { min: 900,  max: 2400 },
        gm:       { min: 300,  max: 800 },
        master:   { min: 1000, max: 2500 },
        blitz:    { min: 350,  max: 900 },
        bullet:   { min: 120,  max: 380 },
        analysis: { min: 3500, max: 5000 }
    };

    function getPresetForMode(mode) {
        return DELAY_PRESETS[mode] || DELAY_PRESETS.human;
    }

    // Dynamic version from manifest (Bug #9 fix)
    try {
        const manifest = chrome.runtime.getManifest();
        if (versionBadge && manifest && manifest.version) {
            versionBadge.textContent = `Version ${manifest.version} • WASM Powered`;
        }
    } catch (_) {}

    // Load saved state
    chrome.storage.local.get([
        'solverEnabled', 'autoMoveEnabled', 'hideVisuals', 'cModeEnabled',
        'openingBookEnabled', 'smartTimingEnabled', 'maiaEnabled',
        'speedMode', 'minDelay', 'maxDelay',
        'humanTargetAccuracy', 'humanElo',
        'scoreboardEnabled', 'scoreboardMode', 'scoreboardWidth', 'evalIndicatorEnabled'
    ], (result) => {
        if (result.solverEnabled) updateUI(true);
        if (result.autoMoveEnabled) autoMoveCheck.checked = true;
        if (result.hideVisuals) hideVisualsCheck.checked = true;
        if (result.cModeEnabled) cmodeCheck.checked = true;

        openingBookCheck.checked = result.openingBookEnabled !== undefined ? Boolean(result.openingBookEnabled) : true;
        smartTimingCheck.checked = result.smartTimingEnabled !== undefined ? Boolean(result.smartTimingEnabled) : true;
        if (maiaCheck) maiaCheck.checked = result.maiaEnabled !== undefined ? Boolean(result.maiaEnabled) : true;

        const sbEnabled = result.scoreboardEnabled !== undefined ? Boolean(result.scoreboardEnabled) : true;
        const sbMode = result.scoreboardMode || 'minimal';
        const sbWidth = Math.max(115, Math.min(240, Number(result.scoreboardWidth) || 145));
        const evalEnabled = result.evalIndicatorEnabled !== undefined ? Boolean(result.evalIndicatorEnabled) : true;
        scoreboardCheck.checked = sbEnabled;
        scoreboardModeSelect.value = sbMode;
        scoreboardSizeRange.value = String(sbWidth);
        scoreboardSizeVal.textContent = `${sbWidth}px`;
        evalIndicatorCheck.checked = evalEnabled;
        scoreboardSettings.style.display = sbEnabled ? 'block' : 'none';

        const savedAcc = Math.max(75, Math.min(98, Number(result.humanTargetAccuracy) || 87));
        const savedElo = Math.max(600, Math.min(3190, Number(result.humanElo) || 3190));
        humanAccRange.value = String(savedAcc);
        humanAccVal.textContent = `${savedAcc}%`;
        humanEloRange.value = String(savedElo);
        humanEloVal.textContent = String(savedElo);

        const savedMode = result.speedMode && DELAY_PRESETS[result.speedMode] ? result.speedMode : 'human';
        speedModeSelect.value = savedMode;

        const presets = getPresetForMode(savedMode);
        minDelayInput.value = result.minDelay ?? presets.min;
        maxDelayInput.value = result.maxDelay ?? presets.max;
    });

    // Live sync when C-Mode or options page updates storage (Bug #14 fix)
    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (changes.speedMode && changes.speedMode.newValue) {
            const m = changes.speedMode.newValue;
            if (DELAY_PRESETS[m]) speedModeSelect.value = m;
        }
        if (changes.minDelay && changes.minDelay.newValue !== undefined) {
            minDelayInput.value = changes.minDelay.newValue;
        }
        if (changes.maxDelay && changes.maxDelay.newValue !== undefined) {
            maxDelayInput.value = changes.maxDelay.newValue;
        }
        if (changes.cModeEnabled && changes.cModeEnabled.newValue !== undefined) {
            cmodeCheck.checked = Boolean(changes.cModeEnabled.newValue);
        }
        if (changes.humanTargetAccuracy && changes.humanTargetAccuracy.newValue !== undefined) {
            const acc = Math.max(75, Math.min(98, Number(changes.humanTargetAccuracy.newValue) || 87));
            humanAccRange.value = String(acc);
            humanAccVal.textContent = `${acc}%`;
        }
        if (changes.humanElo && changes.humanElo.newValue !== undefined) {
            const elo = Math.max(600, Math.min(3190, Number(changes.humanElo.newValue) || 3190));
            humanEloRange.value = String(elo);
            humanEloVal.textContent = String(elo);
        }
    });

    function applyHealth(res) {
        if (!healthPanel) return;
        healthPanel.style.display = 'flex';
        if (!res) {
            healthMaia.textContent = '-'; healthEngine.textContent = '-'; healthClock.textContent = '-';
            return;
        }
        // Maia status
        if (res.maiaError) {
            healthMaia.textContent = 'Error';
            healthMaia.style.color = '#e74c3c';
            healthMaia.title = res.maiaError;
        } else if (!res.maia) {
            healthMaia.textContent = 'Off';
            healthMaia.style.color = '#9aa1ac';
            healthMaia.title = '';
        } else if (res.maiaReady) {
            healthMaia.textContent = 'Ready' + (res.maiaEp ? ' (' + res.maiaEp + ')' : '');
            healthMaia.style.color = 'green';
            healthMaia.title = '';
        } else {
            healthMaia.textContent = 'Loading...';
            healthMaia.style.color = '#f39c12';
        }
        // Engine status detail
        const st = res.stats || null;
        if (st && st.depth) {
            healthEngine.textContent = 'd' + st.depth + (st.nps ? ' ' + Math.round(st.nps / 1000) + 'k nps' : '');
            healthEngine.style.color = '#d6dae0';
        } else if (res.searching) {
            healthEngine.textContent = 'Searching';
            healthEngine.style.color = '#f39c12';
        } else {
            healthEngine.textContent = res.ready ? 'Idle' : 'Init';
            healthEngine.style.color = res.ready ? '#9aa1ac' : '#f39c12';
        }
        // Clock status
        if (st && (st.clockSelfMs || st.clockOppMs)) {
            const fmt = (ms) => {
                if (ms === null || ms === undefined) return '-';
                const s = Math.max(0, Math.round(ms / 1000));
                return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
            };
            healthClock.textContent = 'me ' + fmt(st.clockSelfMs) + ' / opp ' + fmt(st.clockOppMs);
            healthClock.style.color = '#d6dae0';
        } else {
            healthClock.textContent = 'not detected';
            healthClock.style.color = '#9aa1ac';
        }
    }

    function refreshEngineStatus() {
        chrome.runtime.sendMessage({ type: "GET_ENGINE_STATUS" }, (res) => {
            if (chrome.runtime.lastError || !res) {
                engineStatus.textContent = "Unavailable";
                engineStatus.style.color = "#e74c3c";
                applyHealth(null);
                return;
            }
            if (res.offscreen === false) {
                engineStatus.textContent = "Not started";
                engineStatus.style.color = "#9aa1ac";
                engineStatus.title = "Open a chess.com game and activate the solver";
            } else if (res.error) {
                engineStatus.textContent = "Error";
                engineStatus.style.color = "#e74c3c";
                engineStatus.title = res.error;
            } else if (res.ready) {
                engineStatus.textContent = res.searching ? "Ready (thinking)" : "Ready (WASM)";
                engineStatus.style.color = "green";
                engineStatus.title = "";
            } else {
                engineStatus.textContent = "Initializing...";
                engineStatus.style.color = "#f39c12";
            }
            applyHealth(res);
        });
    }
    refreshEngineStatus();
    setInterval(refreshEngineStatus, 1500);

    toggleBtn.addEventListener('click', () => {
        chrome.storage.local.get(['solverEnabled'], (result) => {
            const newState = !result.solverEnabled;
            chrome.storage.local.set({ solverEnabled: newState }, () => {
                updateUI(newState);
                notifyContentScript({ type: "TOGGLE_SOLVER", enabled: newState });
            });
        });
    });

    autoMoveCheck.addEventListener('change', (e) => {
        const isAuto = e.target.checked;
        chrome.storage.local.set({ autoMoveEnabled: isAuto }, () => {
            notifyContentScript({ type: "TOGGLE_AUTO_MOVE", enabled: isAuto });
        });
    });

    hideVisualsCheck.addEventListener('change', (e) => {
        const isHidden = e.target.checked;
        chrome.storage.local.set({ hideVisuals: isHidden }, () => {
            notifyContentScript({ type: "TOGGLE_VISUALS", hidden: isHidden });
        });
    });

    cmodeCheck.addEventListener('change', (e) => {
        const enabled = e.target.checked;
        chrome.storage.local.set({ cModeEnabled: enabled }, () => {
            notifyContentScript({ type: "TOGGLE_CMODE", enabled });
        });
    });

    openingBookCheck.addEventListener('change', (e) => {
        const openingBookEnabled = e.target.checked;
        chrome.storage.local.set({ openingBookEnabled }, () => {
            notifyContentScript({ type: "UPDATE_ADVANCED_SETTINGS", openingBookEnabled });
        });
    });

    if (maiaCheck) {
        maiaCheck.addEventListener('change', (e) => {
            const maiaEnabled = e.target.checked;
            chrome.storage.local.set({ maiaEnabled }, () => {
                notifyContentScript({ type: "UPDATE_ADVANCED_SETTINGS", maiaEnabled });
            });
        });
    }

    smartTimingCheck.addEventListener('change', (e) => {
        const smartTimingEnabled = e.target.checked;
        chrome.storage.local.set({ smartTimingEnabled }, () => {
            notifyContentScript({ type: "UPDATE_ADVANCED_SETTINGS", smartTimingEnabled });
        });
    });

    resetSolverBtn.addEventListener('click', () => {
        const origText = resetSolverBtn.textContent;
        resetSolverBtn.textContent = '♻️ Rebooting...';
        notifyContentScript({ type: "RESET_SOLVER", resetStats: Boolean(resetStatsWithBoard.checked) });
        setTimeout(() => { resetSolverBtn.textContent = origText; }, 900);
    });

    // Scoreboard Controls
    scoreboardCheck.addEventListener('change', (e) => {
        const enabled = e.target.checked;
        scoreboardSettings.style.display = enabled ? 'block' : 'none';
        chrome.storage.local.set({ scoreboardEnabled: enabled }, () => {
            notifyContentScript({ type: "TOGGLE_SCOREBOARD", enabled });
        });
    });

    const saveScoreboardSettings = () => {
        const scoreboardMode = scoreboardModeSelect.value;
        const scoreboardWidth = Math.max(115, Math.min(240, parseInt(scoreboardSizeRange.value, 10) || 145));
        const evalIndicatorEnabled = evalIndicatorCheck.checked;
        scoreboardSizeVal.textContent = `${scoreboardWidth}px`;
        chrome.storage.local.set({ scoreboardMode, scoreboardWidth, evalIndicatorEnabled }, () => {
            notifyContentScript({
                type: "UPDATE_SCOREBOARD_SETTINGS",
                scoreboardMode,
                scoreboardWidth,
                evalIndicatorEnabled
            });
        });
    };

    scoreboardModeSelect.addEventListener('change', saveScoreboardSettings);
    scoreboardSizeRange.addEventListener('input', saveScoreboardSettings);
    evalIndicatorCheck.addEventListener('change', saveScoreboardSettings);

    scoreboardResetBtn.addEventListener('click', () => {
        if (confirm('Reset skor scoreboard game saat ini?')) {
            notifyContentScript({ type: "RESET_SCOREBOARD" });
        }
    });

    copyPgnBtn.addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (!tabs[0]?.id) return;
            chrome.tabs.sendMessage(tabs[0].id, { type: "COPY_PGN" }, (res) => {
                if (chrome.runtime.lastError || !res || !res.pgn) return;
                const old = copyPgnBtn.textContent;
                const restore = () => setTimeout(() => { copyPgnBtn.textContent = old; }, 900);
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(res.pgn)
                        .then(() => { copyPgnBtn.textContent = 'Copied!'; restore(); })
                        .catch(() => { copyPgnBtn.textContent = 'Gagal menyalin'; restore(); });
                } else {
                    copyPgnBtn.textContent = 'Gagal menyalin';
                    restore();
                }
            });
        });
    });

    // Human calibration sliders
    humanAccRange.addEventListener('input', () => {
        const humanTargetAccuracy = parseInt(humanAccRange.value, 10) || 87;
        humanAccVal.textContent = `${humanTargetAccuracy}%`;
        chrome.storage.local.set({ humanTargetAccuracy });
    });

    humanEloRange.addEventListener('input', () => {
        const humanElo = parseInt(humanEloRange.value, 10) || 3190;
        humanEloVal.textContent = String(humanElo);
        chrome.storage.local.set({ humanElo });
    });

    // Speed Mode Change (with DELAY_PRESETS guard)
    speedModeSelect.addEventListener('change', (e) => {
        const mode = e.target.value;
        const presets = getPresetForMode(mode);
        minDelayInput.value = presets.min;
        maxDelayInput.value = presets.max;
        chrome.storage.local.set({
            speedMode: mode,
            minDelay: presets.min,
            maxDelay: presets.max
        }, () => {
            notifyContentScript({
                type: "UPDATE_DELAY_SETTINGS",
                speedMode: mode,
                minDelay: presets.min,
                maxDelay: presets.max
            });
        });
    });

    const saveDelaySettings = () => {
        const minDelay = parseInt(minDelayInput.value, 10) || 500;
        const maxDelay = parseInt(maxDelayInput.value, 10) || 1500;
        chrome.storage.local.set({ minDelay, maxDelay }, () => {
            notifyContentScript({ type: "UPDATE_DELAY_SETTINGS", minDelay, maxDelay });
        });
    };
    minDelayInput.addEventListener('change', saveDelaySettings);
    maxDelayInput.addEventListener('change', saveDelaySettings);

    const STRONG_PROFILE = {
        humanTargetAccuracy: 94,
        humanGuardrail: 40,
        humanHumanness: 45,
        humanTemperature: 115,
        humanAvoidBest: true,
        humanAvoidTopN: 0,
        humanBestCapPercent: 25,
        engineMultiPv: 10,
        humanMoveTime: 3500,
        openingBookEnabled: false,
        speedMode: 'human',
        minDelay: 800,
        maxDelay: 2000,
        smartTimingEnabled: true
    };

    function renderProfileOptions(profiles) {
        if (!profileSelect) return;
        const current = profileSelect.value;
        const names = Object.keys(profiles || {});
        // DOM API only: profile names come from storage/imports and must never
        // be interpolated into innerHTML (XSS via names like <img src=x ...>).
        profileSelect.innerHTML = '';
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '— pilih —';
        profileSelect.appendChild(placeholder);
        for (const name of names) {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            profileSelect.appendChild(opt);
        }
        if (current && names.includes(current)) profileSelect.value = current;
    }

    if (profileSelect) {
        chrome.storage.local.get(['profiles', 'activeProfile'], (r) => {
            let profiles = r.profiles || {};
            if (!profiles['Strong Human']) {
                profiles = { ...profiles, 'Strong Human': STRONG_PROFILE };
                chrome.storage.local.set({ profiles });
            }
            renderProfileOptions(profiles);
            if (r.activeProfile && profiles[r.activeProfile]) {
                profileSelect.value = r.activeProfile;
            }
        });
        profileSelect.addEventListener('change', (e) => {
            const name = e.target.value;
            if (!name) return;
            chrome.storage.local.get(['profiles'], (r) => {
                const snap = (r.profiles || {})[name];
                if (!snap) return;
                chrome.storage.local.set({ ...snap, activeProfile: name }, () => {
                    if (snap.speedMode && DELAY_PRESETS[snap.speedMode]) speedModeSelect.value = snap.speedMode;
                    if (snap.humanTargetAccuracy !== undefined) {
                        humanAccRange.value = String(snap.humanTargetAccuracy);
                        humanAccVal.textContent = `${snap.humanTargetAccuracy}%`;
                    }
                    if (snap.humanElo !== undefined) {
                        humanEloRange.value = String(snap.humanElo);
                        humanEloVal.textContent = String(snap.humanElo);
                    }
                    if (snap.openingBookEnabled !== undefined) openingBookCheck.checked = Boolean(snap.openingBookEnabled);
                    if (snap.smartTimingEnabled !== undefined) smartTimingCheck.checked = Boolean(snap.smartTimingEnabled);
                    if (snap.minDelay !== undefined) minDelayInput.value = snap.minDelay;
                    if (snap.maxDelay !== undefined) maxDelayInput.value = snap.maxDelay;
                    if (snap.scoreboardEnabled !== undefined) {
                        scoreboardCheck.checked = Boolean(snap.scoreboardEnabled);
                        scoreboardSettings.style.display = scoreboardCheck.checked ? 'block' : 'none';
                    }
                });
            });
        });
        chrome.storage.onChanged.addListener((changes, areaName) => {
            if (areaName !== 'local') return;
            if (changes.profiles) renderProfileOptions(changes.profiles.newValue);
        });
    }

    openOptionsBtn.addEventListener('click', () => {
        if (chrome.runtime.openOptionsPage) {
            chrome.runtime.openOptionsPage();
        }
    });

    function updateUI(enabled) {
        if (enabled) {
            statusText.textContent = "Active";
            statusText.classList.remove('inactive');
            statusText.classList.add('active');
            toggleBtn.textContent = "Deactivate Solver";
            toggleBtn.classList.add('active-state');
        } else {
            statusText.textContent = "Inactive";
            statusText.classList.remove('active');
            statusText.classList.add('inactive');
            toggleBtn.textContent = "Activate Solver";
            toggleBtn.classList.remove('active-state');
        }
    }

    function notifyContentScript(message) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]?.id) {
                chrome.tabs.sendMessage(tabs[0].id, message, () => {
                    if (chrome.runtime.lastError) {
                        console.log("Solver: Message failed (Content Script not ready?)", chrome.runtime.lastError.message);
                    }
                });
            }
        });
    }
});

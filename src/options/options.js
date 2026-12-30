document.addEventListener('DOMContentLoaded', () => {
    const $ = (id) => document.getElementById(id);
    function t(key, fallback) {
        try {
            if (chrome.i18n && chrome.i18n.getMessage) {
                const msg = chrome.i18n.getMessage(key);
                if (msg) return msg;
            }
        } catch (_) {}
        return fallback;
    }
    const exportPgnLabel = $('exportPgnBtn');
    if (exportPgnLabel) exportPgnLabel.textContent = t('btnExportPgn', exportPgnLabel.textContent);
    const status = $('status');
    try {
        $('ver').textContent = chrome.runtime.getManifest().version;
    } catch (_) {}

    const KEYS = [
        'engineThreads', 'engineHash', 'engineMultiPv', 'engineSkillLevel', 'engineContempt',
        'humanGuardrail', 'humanHumanness', 'humanRankTau', 'humanTemperature', 'humanAntiEngine',
        'humanAvoidBest', 'humanAvoidTopN', 'humanBestCapPercent',
        'humanErrorRate', 'humanMoveTime',
        'deterministicMode', 'debugMode', 'classThresholds', 'sessionStats', 'profiles', 'maiaEnabled',
        'maiaModel', 'bookRespectCalibration', 'humanStyle', 'humanGameAccStd'
    ];

    const PROFILE_KEYS = [
        'engineThreads', 'engineHash', 'engineMultiPv', 'engineSkillLevel', 'engineContempt',
        'humanGuardrail', 'humanHumanness', 'humanRankTau', 'humanTemperature', 'humanAntiEngine',
        'humanAvoidBest', 'humanAvoidTopN', 'humanBestCapPercent',
        'humanErrorRate', 'humanMoveTime', 'humanTargetAccuracy', 'humanElo', 'maiaEnabled',
        'maiaModel', 'bookRespectCalibration', 'humanStyle', 'humanGameAccStd',
        'speedMode', 'minDelay', 'maxDelay', 'openingBookEnabled', 'smartTimingEnabled',
        'deterministicMode', 'debugMode', 'classThresholds'
    ];

    // --- Import sanitization (pure, testable) ---
    // Only allow known profile keys with primitive values; cap profile count,
    // name length, and string sizes so a crafted import cannot bloat storage.
    function validateImportedProfiles(v) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
        const ALLOWED_PROFILE_KEYS = new Set([
            'engineThreads', 'engineHash', 'engineMultiPv', 'engineSkillLevel', 'engineContempt',
            'humanGuardrail', 'humanHumanness', 'humanRankTau', 'humanTemperature', 'humanAntiEngine',
            'humanAvoidBest', 'humanAvoidTopN', 'humanBestCapPercent', 'humanErrorRate', 'humanMoveTime',
            'humanTargetAccuracy', 'humanElo', 'maiaEnabled', 'maiaModel', 'bookRespectCalibration',
            'humanStyle', 'humanGameAccStd', 'speedMode', 'minDelay', 'maxDelay', 'openingBookEnabled',
            'smartTimingEnabled', 'deterministicMode', 'debugMode', 'classThresholds'
        ]);
        const clean = {};
        let count = 0;
        for (const [rawName, rawProfile] of Object.entries(v)) {
            if (count >= 50) break;
            const name = String(rawName || '').trim().slice(0, 64);
            if (!name) continue;
            if (!rawProfile || typeof rawProfile !== 'object' || Array.isArray(rawProfile)) continue;
            const prof = {};
            for (const [k, val] of Object.entries(rawProfile)) {
                if (!ALLOWED_PROFILE_KEYS.has(k)) continue;
                if (val === null || typeof val === 'number' || typeof val === 'boolean') prof[k] = val;
                else if (typeof val === 'string') prof[k] = val.slice(0, 200);
            }
            clean[name] = prof;
            count += 1;
        }
        return Object.keys(clean).length ? clean : undefined;
    }

    function validateImportedSessionStats(v) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
        const numOr = (x, d) => { const n = Number(x); return isFinite(n) ? n : d; };
        const nonNeg = (x, d) => Math.max(0, numOr(x, d));
        const nonNegInt = (x, d) => Math.floor(nonNeg(x, d));
        const COUNT_KEYS = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'manual', 'book'];
        const sanitizeCounts = (raw) => {
            const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
            const out = {};
            for (const k of COUNT_KEYS) out[k] = nonNegInt(src[k], 0);
            return out;
        };
        const sanitizePhase = (raw) => {
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
            return { moves: nonNegInt(raw.moves, 0), acpl: nonNeg(raw.acpl, 0) };
        };
        const sanitizePhases = (raw) => {
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
            return {
                opening: sanitizePhase(raw.opening),
                middlegame: sanitizePhase(raw.middlegame),
                endgame: sanitizePhase(raw.endgame)
            };
        };
        const rawHistory = Array.isArray(v.history) ? v.history.slice(-50) : [];
        const history = [];
        for (const g of rawHistory) {
            if (!g || typeof g !== 'object' || Array.isArray(g)) continue;
            const acc = (g.acc === null || g.acc === undefined) ? null : Math.min(100, Math.max(0, numOr(g.acc, NaN)));
            history.push({
                date: typeof g.date === 'string' ? g.date.slice(0, 40) : null,
                moves: nonNegInt(g.moves, 0),
                ranked: nonNegInt(g.ranked, 0),
                acpl: isFinite(numOr(g.acpl, NaN)) ? numOr(g.acpl, 0) : 0,
                acc: isFinite(acc) ? acc : null,
                counts: sanitizeCounts(g.counts),
                phases: sanitizePhases(g.phases),
                pgn: typeof g.pgn === 'string' ? g.pgn.slice(0, 50000) : ''
            });
        }
        return {
            games: nonNegInt(v.games, 0),
            moves: nonNegInt(v.moves, 0),
            rankedMoves: nonNegInt(v.rankedMoves, 0),
            totalLoss: nonNeg(v.totalLoss, 0),
            counts: sanitizeCounts(v.counts),
            history
        };
    }

    function sanitizeImportValue(key, v) {
        const intRange = (val, min, max, dflt) => {
            const n = parseInt(val, 10);
            return isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt;
        };
        // Strict boolean parsing: the string "false" must NOT become truthy.
        const boolOf = (val, dflt) => {
            if (val === undefined || val === null) return dflt;
            if (typeof val === 'string') {
                const s = val.trim().toLowerCase();
                if (s === 'true' || s === '1') return true;
                if (s === 'false' || s === '0' || s === '') return false;
                return dflt;
            }
            return Boolean(val);
        };
        switch (key) {
            case 'engineThreads': return intRange(v, 1, 8, 1);
            case 'engineHash': return intRange(v, 16, 512, 32);
            case 'engineMultiPv': return (v === null || v === '' || v === undefined) ? null : intRange(v, 1, 20, null);
            case 'engineSkillLevel': return intRange(v, 0, 20, 20);
            case 'engineContempt': return intRange(v, -100, 100, 0);
            case 'humanGuardrail': return (v === null || v === '' || v === undefined) ? null : intRange(v, 5, 2000, 55);
            case 'humanHumanness': return (v === null || v === '' || v === undefined) ? null : intRange(v, 0, 100, 70);
            case 'humanRankTau': return (v === null || v === '' || v === undefined) ? null : intRange(v, 10, 500, 100);
            case 'humanTemperature': return (v === null || v === '' || v === undefined) ? null : intRange(v, 5, 500, 65);
            case 'humanErrorRate': return (v === null || v === '' || v === undefined) ? null : intRange(v, 0, 100, 0);
            case 'humanMoveTime': return (v === null || v === '' || v === undefined) ? null : intRange(v, 100, 15000, null);
            case 'humanAvoidTopN': return intRange(v, 0, 5, 1);
            case 'humanBestCapPercent': return intRange(v, 0, 100, 0);
            case 'humanTargetAccuracy': return intRange(v, 75, 98, 87);
            case 'humanElo': return intRange(v, 600, 3190, 3190);
            case 'humanStyle': return ['balanced', 'solid', 'tactical', 'aggressive', 'endgame', 'player-witty_alien', 'player-gothamchess', 'player-seanwinshand', 'player-masruri'].includes(v) ? v : 'balanced';
            case 'humanGameAccStd': {
                const n = Number(v);
                return isFinite(n) ? Math.max(0, Math.min(12, n)) : 3.5;
            }
            case 'minDelay': return intRange(v, 100, 10000, 800);
            case 'maxDelay': return intRange(v, 200, 15000, 2000);
            case 'scoreboardWidth': return intRange(v, 115, 240, 145);
            case 'classThresholds': {
                if (!v || typeof v !== 'object') return undefined;
                const vals = [v.excellent, v.good, v.inaccuracy, v.mistake].map((x, i) => intRange(x, 1, 500, [15, 35, 60, 150][i])).sort((a, b) => a - b);
                return { excellent: vals[0], good: vals[1], inaccuracy: vals[2], mistake: vals[3] };
            }
            case 'autoMoveEnabled': case 'openingBookEnabled': case 'smartTimingEnabled': case 'deterministicMode':
            case 'debugMode': case 'scoreboardEnabled': case 'evalIndicatorEnabled': case 'solverEnabled':
            case 'hideVisuals': case 'cModeEnabled': case 'humanAntiEngine': case 'humanAvoidBest':
                return boolOf(v, undefined);
            case 'maiaEnabled': return boolOf(v, true);
            case 'speedMode': return ['human', 'balance', 'gm', 'master', 'blitz', 'bullet', 'analysis'].includes(v) ? v : 'human';
            case 'scoreboardMode': return v === 'full' ? 'full' : 'minimal';
            case 'maiaModel': return ['maia3-5m.fp16.onnx', 'maia3-23m.fp16.onnx', 'maia3-79m.fp16.onnx'].includes(v) ? v : 'maia3-5m.fp16.onnx';
            case 'bookRespectCalibration': return boolOf(v, true);
            case 'profiles': return validateImportedProfiles(v);
            case 'sessionStats': return validateImportedSessionStats(v);
            default: return undefined;
        }
    }

    function renderStats(stats) {
        const s = stats || { games: 0, moves: 0, rankedMoves: 0, totalLoss: 0, counts: {} };
        const acpl = s.rankedMoves > 0 ? (s.totalLoss / s.rankedMoves) : 0;
        // Session accuracy = mean of the per-game chess.com-style accuracy already stored in
        // history (`acc`), matching the scoreboard. Only fall back to the ACPL estimate when
        // no game history exists (e.g. legacy stats from older versions).
        const histAcc = Array.isArray(s.history)
            ? s.history.map(g => Number(g.acc)).filter(v => isFinite(v) && v >= 0 && v <= 100)
            : [];
        const estAcc = histAcc.length
            ? histAcc.reduce((a, b) => a + b, 0) / histAcc.length
            : (s.rankedMoves > 0 ? Math.max(0, Math.min(100, 100 * Math.exp(-0.0038 * acpl))) : 100);
        const accLabel = histAcc.length ? 'Acc' : 'Est Acc';
        const c = s.counts || {};
        $('statsSummary').textContent =
            `Games: ${s.games || 0} | Moves: ${s.moves || 0} | ACPL: ${acpl.toFixed(1)} | ${accLabel}: ${s.rankedMoves || histAcc.length ? estAcc.toFixed(1) + '%' : '-'} | ` +
            `!!:${c.brilliant || 0} !:${c.great || 0} ★:${c.best || 0} ✓:${(c.excellent || 0) + (c.good || 0)} ?:${(c.inaccuracy || 0) + (c.mistake || 0)} ??:${c.blunder || 0}`;

        renderSatpam(s);
        const chart = $('statsChart');
        const hist = $('statsHistory');
        const list = Array.isArray(s.history) ? s.history.slice(-30) : [];
        chart.innerHTML = '';
        hist.innerHTML = '';
        if (!list.length) {
            hist.textContent = 'Belum ada riwayat game. Riwayat terisi otomatis saat game baru dimulai.';
            return;
        }
        const maxAcc = 100;
        list.forEach((g, i) => {
            const bar = document.createElement('div');
            const acc = g.acc === null || g.acc === undefined ? 0 : g.acc;
            bar.title = `Game ${i + 1} — ${g.date ? g.date.slice(0, 10) : ''} | Acc ${acc}% | ACPL ${g.acpl} | ${g.moves} langkah`;
            bar.style.cssText = `flex:0 0 12px;height:${Math.max(4, Math.round(acc / maxAcc * 68))}px;background:${acc >= 88 ? '#2ecc71' : acc >= 78 ? '#f1c40f' : '#e74c3c'};border-radius:2px 2px 0 0;`;
            chart.appendChild(bar);
        });
        hist.textContent = list.slice().reverse().map((g) => {
            const d = g.date ? g.date.slice(0, 16).replace('T', ' ') : '-';
            const ph = g.phases ? ` | O:${g.phases.opening ? g.phases.opening.acpl : '-'} M:${g.phases.middlegame ? g.phases.middlegame.acpl : '-'} E:${g.phases.endgame ? g.phases.endgame.acpl : '-'}` : '';
            return `${d} | Acc ${g.acc ?? '-'}% | ACPL ${g.acpl ?? '-'} | ${g.moves} moves${ph}`;
        }).join('\n');
        hist.style.whiteSpace = 'pre-line';
    }

    // Satpam Mini: local fair-play / "terlalu bersih" self-audit of the session.
    // Two simple checks inspired by real anti-cheat heuristics:
    //  1) accuracy distribution: humans rarely string many near-perfect games;
    //     a high share of games >= 90% or a tiny spread is suspicious.
    //  2) PGN engine-match: share of our moves that were the engine's best move is
    //     not stored, so we use the ranked/best classification ratio as a proxy.
    // Output is advisory only (never blocks play).
    function renderSatpam(stats) {
        const box = $('satpamReport');
        if (!box) return;
        const s = stats || {};
        const hist = Array.isArray(s.history) ? s.history : [];
        const accs = hist.map(g => Number(g.acc)).filter(v => isFinite(v) && v > 0);
        if (accs.length < 3) {
            box.textContent = 'Satpam Mini: butuh minimal 3 game untuk analisis (sekarang ' + accs.length + ').';
            box.style.borderColor = 'rgba(255,255,255,0.1)';
            return;
        }
        const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
        const varr = accs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / accs.length;
        const sd = Math.sqrt(varr);
        let streak = 0, maxStreak = 0;
        for (const a of accs) { if (a >= 90) { streak += 1; if (streak > maxStreak) maxStreak = streak; } else streak = 0; }
        const highShare = accs.filter(a => a >= 90).length / accs.length;
        const c = s.counts || {};
        const bestish = (c.best || 0) + (c.brilliant || 0) + (c.great || 0);
        const totalCls = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder']
            .reduce((a, k) => a + (c[k] || 0), 0);
        const bestRatio = totalCls ? bestish / totalCls : 0;
        let score = 0;
        if (sd < 2.5) score += 2;
        if (maxStreak >= 5) score += 3;
        else if (maxStreak >= 3) score += 1;
        if (highShare > 0.45) score += 2;
        if (bestRatio > 0.65) score += 2;
        let label, color;
        if (score >= 5) { label = 'WASPADA (terlalu bersih/teratur)'; color = '#e74c3c'; }
        else if (score >= 3) { label = 'PERHATIAN (pola agak kaku)'; color = '#f39c12'; }
        else { label = 'AMAN (variasi mirip manusia)'; color = '#2ecc71'; }
        box.style.borderColor = color;
        box.innerHTML = '<b style="color:' + color + '">Satpam Mini: ' + label + '</b><br>' +
            'Akurasi: mean ' + mean.toFixed(1) + '% | std ' + sd.toFixed(1) + ' | game &ge;90%: ' + Math.round(highShare * 100) + '% | streak &ge;90% terpanjang: ' + maxStreak + '<br>' +
            'Best/Great/Brilliant: ' + Math.round(bestRatio * 100) + '% langkah | saran: ' + (score >= 3 ? 'turunkan target slider atau biarkan variasi alami (off-day) aktif' : 'kalibrasi tampak wajar');
    }

    function renderProfiles(profiles) {
        const sel = $('profileSelect');
        if (!sel) return;
        const current = sel.value;
        const names = Object.keys(profiles || {});
        // DOM API only: never interpolate profile names into innerHTML (XSS).
        sel.innerHTML = '';
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '— pilih —';
        sel.appendChild(placeholder);
        for (const name of names) {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            sel.appendChild(opt);
        }
        if (current && names.includes(current)) sel.value = current;
    }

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

    function ensureStrongProfile(cb) {
        chrome.storage.local.get(['profiles'], (r) => {
            let profiles = r.profiles || {};
            if (!profiles['Strong Human']) {
                profiles = { ...profiles, 'Strong Human': STRONG_PROFILE };
                chrome.storage.local.set({ profiles }, () => cb && cb(profiles));
            } else if (cb) cb(profiles);
        });
    }

    function loadAll() {
        chrome.storage.local.get(KEYS, (r) => {
            $('engineThreads').value = r.engineThreads ?? 1;
            $('engineHash').value = r.engineHash ?? 32;
            $('engineMultiPv').value = r.engineMultiPv ?? '';
            $('engineSkillLevel').value = r.engineSkillLevel ?? 20;
            $('engineContempt').value = r.engineContempt ?? 0;
            $('humanGuardrail').value = r.humanGuardrail ?? '';
            $('humanHumanness').value = r.humanHumanness ?? '';
            $('humanRankTau').value = r.humanRankTau ?? '';
            $('humanTemperature').value = r.humanTemperature ?? '';
            $('humanErrorRate').value = r.humanErrorRate ?? '';
            $('humanAntiEngine').checked = r.humanAntiEngine !== undefined ? Boolean(r.humanAntiEngine) : true;
            $('maiaEnabled').checked = r.maiaEnabled !== undefined ? Boolean(r.maiaEnabled) : true;
            if ($('maiaModel')) $('maiaModel').value = r.maiaModel || 'maia3-5m.fp16.onnx';
            if ($('bookRespectCalibration')) $('bookRespectCalibration').checked = r.bookRespectCalibration !== undefined ? Boolean(r.bookRespectCalibration) : true;
            if ($('humanStyle')) $('humanStyle').value = (['balanced', 'solid', 'tactical', 'aggressive', 'endgame', 'player-witty_alien', 'player-gothamchess', 'player-seanwinshand', 'player-masruri'].includes(r.humanStyle) ? r.humanStyle : 'balanced');
            if ($('humanGameAccStd')) $('humanGameAccStd').value = (r.humanGameAccStd !== undefined && r.humanGameAccStd !== null && isFinite(Number(r.humanGameAccStd))) ? Number(r.humanGameAccStd) : 3.5;
            $('humanAvoidBest').checked = r.humanAvoidBest !== undefined ? Boolean(r.humanAvoidBest) : true;
            $('humanAvoidTopN').value = r.humanAvoidTopN ?? 1;
            $('humanBestCapPercent').value = r.humanBestCapPercent ?? 0;
            $('humanMoveTime').value = r.humanMoveTime ?? '';
            renderProfiles(r.profiles);
            ensureStrongProfile();
            $('deterministicMode').checked = Boolean(r.deterministicMode);
            $('debugMode').checked = Boolean(r.debugMode);
            const t = r.classThresholds || { excellent: 15, good: 35, inaccuracy: 60, mistake: 150 };
            $('thrExcellent').value = t.excellent;
            $('thrGood').value = t.good;
            $('thrInaccuracy').value = t.inaccuracy;
            $('thrMistake').value = t.mistake;
            renderStats(r.sessionStats);
        });
    }

    const numOrNull = (id, min, max) => {
        const raw = $(id).value.trim();
        if (!raw) return null;
        const n = parseInt(raw, 10);
        if (!isFinite(n)) return null;
        return Math.max(min, Math.min(max, n));
    };

    $('saveBtn').onclick = () => {
        const multiPvRaw = $('engineMultiPv').value.trim();
        const guardRaw = $('humanGuardrail').value.trim();
        const payload = {
            engineThreads: Math.max(1, Math.min(8, parseInt($('engineThreads').value, 10) || 1)),
            engineHash: Math.max(16, Math.min(512, parseInt($('engineHash').value, 10) || 32)),
            engineMultiPv: multiPvRaw ? Math.max(1, Math.min(20, parseInt(multiPvRaw, 10) || 0)) || null : null,
            engineSkillLevel: Math.max(0, Math.min(20, parseInt($('engineSkillLevel').value, 10) || 20)),
            engineContempt: Math.max(-100, Math.min(100, parseInt($('engineContempt').value, 10) || 0)),
            humanGuardrail: guardRaw ? Math.max(5, Math.min(2000, parseInt(guardRaw, 10) || 55)) : null,
            humanHumanness: numOrNull('humanHumanness', 0, 100),
            humanRankTau: numOrNull('humanRankTau', 10, 500),
            humanTemperature: numOrNull('humanTemperature', 5, 500),
            humanErrorRate: numOrNull('humanErrorRate', 0, 100),
            humanAntiEngine: $('humanAntiEngine').checked,
            maiaEnabled: $('maiaEnabled').checked,
            maiaModel: $('maiaModel') ? $('maiaModel').value : 'maia3-5m.fp16.onnx',
            bookRespectCalibration: $('bookRespectCalibration') ? $('bookRespectCalibration').checked : true,
            humanStyle: $('humanStyle') ? $('humanStyle').value : 'balanced',
            humanGameAccStd: Math.max(0, Math.min(12, Number($('humanGameAccStd') ? $('humanGameAccStd').value : 3.5) || 0)),
            humanAvoidBest: $('humanAvoidBest').checked,
            humanAvoidTopN: numOrNull('humanAvoidTopN', 0, 5) ?? 1,
            humanBestCapPercent: numOrNull('humanBestCapPercent', 0, 100) ?? 0,
            humanMoveTime: numOrNull('humanMoveTime', 100, 15000),
            deterministicMode: $('deterministicMode').checked,
            debugMode: $('debugMode').checked,
            classThresholds: (() => {
                const vals = [
                    Math.max(1, parseInt($('thrExcellent').value, 10) || 15),
                    Math.max(2, parseInt($('thrGood').value, 10) || 35),
                    Math.max(3, parseInt($('thrInaccuracy').value, 10) || 60),
                    Math.max(4, parseInt($('thrMistake').value, 10) || 150)
                ].sort((a, b) => a - b);
                return { excellent: vals[0], good: vals[1], inaccuracy: vals[2], mistake: vals[3] };
            })()
        };
        chrome.storage.local.set(payload, () => {
            status.textContent = 'Pengaturan tersimpan!';
            setTimeout(() => { status.textContent = ''; }, 2000);
        });
    };

    $('resetStatsBtn').onclick = () => {
        if (!confirm('Hapus seluruh statistik sesi persisten?')) return;
        const empty = { games: 0, moves: 0, rankedMoves: 0, totalLoss: 0, counts: {} };
        chrome.storage.local.set({ sessionStats: empty }, () => {
            renderStats(empty);
            status.textContent = 'Statistik sesi direset.';
        });
    };

    const exportPgnBtn = $('exportPgnBtn');
    if (exportPgnBtn) exportPgnBtn.onclick = () => {
        chrome.storage.local.get(['sessionStats'], (r) => {
            const hist = (r.sessionStats && Array.isArray(r.sessionStats.history)) ? r.sessionStats.history : [];
            const last = hist[hist.length - 1];
            $('jsonArea').value = (last && last.pgn) ? last.pgn : '';
            status.textContent = last && last.pgn ? 'PGN game terakhir diekspor ke kotak teks.' : 'Belum ada PGN tersimpan.';
        });
    };

    $('exportBtn').onclick = () => {
        chrome.storage.local.get(null, (all) => {
            $('jsonArea').value = JSON.stringify(all, null, 2);
            status.textContent = 'Settings diekspor ke kotak teks.';
        });
    };

    $('importBtn').onclick = () => {
        try {
            const parsed = JSON.parse($('jsonArea').value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Format JSON tidak valid');
            const ALLOWED_KEYS = new Set(KEYS.concat(['profiles',
                'humanTargetAccuracy', 'humanElo', 'speedMode', 'minDelay', 'maxDelay',
                'autoMoveEnabled', 'openingBookEnabled', 'smartTimingEnabled', 'debugMode',
                'scoreboardEnabled', 'scoreboardMode', 'scoreboardWidth', 'evalIndicatorEnabled',
                'solverEnabled', 'hideVisuals', 'cModeEnabled'
            ]));
            const clean = {};
            for (const key of Object.keys(parsed)) {
                if (!ALLOWED_KEYS.has(key)) continue;
                const val = sanitizeImportValue(key, parsed[key]);
                if (val !== undefined) clean[key] = val;
            }
            if (!Object.keys(clean).length) throw new Error('Tidak ada key yang dikenali');
            chrome.storage.local.set(clean, () => {
                loadAll();
                status.textContent = 'Settings berhasil diimpor!';
            });
        } catch (e) {
            status.textContent = 'Error JSON: ' + e.message;
        }
    };

    $('saveProfileBtn').onclick = () => {
        const name = $('profileName').value.trim();
        if (!name) { status.textContent = 'Isi nama profil dulu.'; return; }
        chrome.storage.local.get(PROFILE_KEYS.concat(['profiles']), (r) => {
            const profiles = r.profiles || {};
            const snap = {};
            PROFILE_KEYS.forEach(k => { if (r[k] !== undefined) snap[k] = r[k]; });
            profiles[name] = snap;
            chrome.storage.local.set({ profiles }, () => {
                renderProfiles(profiles);
                $('profileSelect').value = name;
                status.textContent = `Profil "${name}" disimpan.`;
            });
        });
    };

    $('applyProfileBtn').onclick = () => {
        const name = $('profileSelect').value;
        if (!name) { status.textContent = 'Pilih profil dulu.'; return; }
        chrome.storage.local.get(['profiles'], (r) => {
            const snap = (r.profiles || {})[name];
            if (!snap) { status.textContent = 'Profil tidak ditemukan.'; return; }
            chrome.storage.local.set(snap, () => {
                loadAll();
                status.textContent = `Profil "${name}" diterapkan.`;
            });
        });
    };

    $('deleteProfileBtn').onclick = () => {
        const name = $('profileSelect').value;
        if (!name) { status.textContent = 'Pilih profil dulu.'; return; }
        chrome.storage.local.get(['profiles'], (r) => {
            const profiles = r.profiles || {};
            delete profiles[name];
            chrome.storage.local.set({ profiles }, () => {
                renderProfiles(profiles);
                status.textContent = `Profil "${name}" dihapus.`;
            });
        });
    };

    loadAll();
});

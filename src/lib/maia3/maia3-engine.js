/*
 * Maia3-5M inference adapter for the CSE StockFish-19 Maia-3 Anti-Engine extension.
 *
 * Model:  Maia3-5M (Chessformer, 5.2M params, fp16 ONNX) — AGPL-3.0
 *         https://huggingface.co/bqrio/maia3-onnx (conversion of UofTCSSLab/Maia3-5M)
 *         Paper: "Chessformer: A Unified Architecture for Chess Modeling" (ICLR 2026)
 * Runtime: onnxruntime-web 1.20.1 (MIT), WASM CPU backend
 *
 * Files next to this script:
 *   ort.wasm.min.js               - ONNX Runtime Web loader
 *   ort-wasm-simd-threaded.wasm   - ONNX Runtime WASM binary
 *   maia3-5m.fp16.onnx            - model weights
 *
 * Runs inside the extension offscreen document (extension CSP allows 'wasm-unsafe-eval').
 */
(function (global) {
    'use strict';

    var ORT_SCRIPT = '../lib/maia3/ort.wasm.min.js';
    var WASM_URL = '../lib/maia3/ort-wasm-simd-threaded.wasm';
    var MJS_URL = '../lib/maia3/ort-wasm-simd-threaded.mjs';
    // Default model: Maia3-5M fp16. A bigger model can be dropped next to this file and selected via
    // global.MAIA3_MODEL ('maia3-23m.fp16.onnx' etc.) — checked at load time, falls back to 5M on failure.
    var DEFAULT_MODEL_URL = '../lib/maia3/maia3-5m.fp16.onnx';
    function modelUrlFor(name) {
        return '../lib/maia3/' + name;
    }

    var GLYPH = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
    var FILES = 'abcdefgh';

    // Move vocabulary (4352): 64*64 from-to pairs + 256 promotions (exact order of CSSLab/maia3 utils.get_all_possible_moves)
    var VOCAB = (function () {
        var moves = [];
        for (var r = 1; r <= 8; r++) for (var f = 0; f < 8; f++)
            for (var r2 = 1; r2 <= 8; r2++) for (var f2 = 0; f2 < 8; f2++)
                moves.push(FILES[f] + r + FILES[f2] + r2);
        for (var fi = 0; fi < 8; fi++) for (var fj = 0; fj < 8; fj++)
            for (var pi = 0; pi < 4; pi++) moves.push(FILES[fi] + '7' + FILES[fj] + '8' + ['q', 'r', 'b', 'n'][pi]);
        return moves;
    })();
    var VOCAB_MAP = Object.create(null);
    VOCAB.forEach(function (m, i) { VOCAB_MAP[m] = i; });

    function mirrorSquare(sq) { return sq[0] + (9 - parseInt(sq[1], 10)); }
    function mirrorMove(m) { return mirrorSquare(m.slice(0, 2)) + mirrorSquare(m.slice(2, 4)) + (m.length > 4 ? m[4] : ''); }

    // Exact match to CSSLab/maia3 dataset.tokenize_board (64 squares x 12 piece channels, mirrored vertically when black to move)
    function fenToTokens(fen) {
        var parts = String(fen || '').trim().split(/\s+/);
        var rows = parts[0].split('/');
        var turn = parts[1] === 'b' ? 'b' : 'w';
        var tokens = new Float32Array(64 * 12);
        for (var row = 0; row < 8; row++) {
            var file = 0;
            var rowStr = rows[row] || '';
            for (var k = 0; k < rowStr.length; k++) {
                var ch = rowStr[k];
                if (ch >= '1' && ch <= '8') { file += parseInt(ch, 10); continue; }
                var rankFromWhite = 7 - row;
                var rank = turn === 'b' ? 7 - rankFromWhite : rankFromWhite;
                var sq = rank * 8 + file;
                var isWhite = ch === ch.toUpperCase();
                var idx = GLYPH[ch.toLowerCase()] + (isWhite ? 0 : 6);
                if (idx >= 0 && idx < 12) tokens[sq * 12 + idx] = 1;
                file++;
            }
        }
        return tokens;
    }

    var ortPromise = null;
    var sessionPromise = null;

    var scriptLoaded = null;
    function loadScript(src) {
        if (scriptLoaded) return scriptLoaded;
        scriptLoaded = new Promise(function (resolve, reject) {
            if (global.ort && global.ort.InferenceSession) { resolve(); return; }
            var s = document.createElement('script');
            s.src = src;
            s.onload = function () {
                // ort.wasm.min.js declares `var ort = ...` at top level (classic script => window.ort)
                if (!global.ort && typeof ort !== 'undefined') global.ort = ort;
                resolve();
            };
            s.onerror = function () { scriptLoaded = null; reject(new Error('Failed to load ' + src)); };
            (document.head || document.documentElement).appendChild(s);
        });
        return scriptLoaded;
    }

    function getOrt() {
        if (ortPromise) return ortPromise;
        ortPromise = (async function () {
            await loadScript(ORT_SCRIPT);
            var O = global.ort;
            if (!O || !O.InferenceSession) throw new Error('onnxruntime-web not available');
            // Do NOT preload the 11MB wasm into JS memory: ORT fetches it itself (less RAM retained).
            // The ESM glue (.mjs) must be present next to the wasm; ort.wasm.min.js dynamic-imports it.
            var wasmUrl = new URL(WASM_URL, document.baseURI).href;
            var mjsUrl = new URL(MJS_URL, document.baseURI).href;
            var mjsHead = await fetch(mjsUrl, { method: 'HEAD' });
            if (!mjsHead.ok) throw new Error('Failed to fetch ORT mjs: ' + mjsHead.status);
            O.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
            O.env.wasm.numThreads = 1;
            O.env.wasm.simd = true;
            return O;
        })().catch(function (e) { ortPromise = null; throw e; });
        return ortPromise;
    }

    function getSession() {
        if (sessionPromise) return sessionPromise;
        sessionPromise = (async function () {
            var O = await getOrt();
            var wanted = (global.MAIA3_MODEL && String(global.MAIA3_MODEL).trim()) || 'maia3-5m.fp16.onnx';
            var wantedUrl = new URL(modelUrlFor(wanted), document.baseURI).href;
            var defaultUrl = new URL(DEFAULT_MODEL_URL, document.baseURI).href;
            // Pass a URL string to ORT (it fetches the file itself); never pre-fetch the
            // whole ~11MB model just to check existence — that would download it twice.
            var session = null;
            var ep = 'wasm';
            async function createWith(url) {
                // WebGPU only when the loaded bundle actually exposes that backend
                // (ort.wasm.min.js is WASM-only and has no O.env.webgpu; asking it for
                // 'webgpu' would silently fall back while misreporting the provider).
                var webgpuAvailable = (typeof navigator !== 'undefined' && navigator.gpu) && !!(O.env && O.env.webgpu);
                if (webgpuAvailable) {
                    try {
                        var sGpu = await O.InferenceSession.create(url, {
                            executionProviders: ['webgpu'],
                            graphOptimizationLevel: 'basic'
                        });
                        return { session: sGpu, ep: 'webgpu' };
                    } catch (_) {}
                }
                var sWasm = await O.InferenceSession.create(url, {
                    executionProviders: ['wasm'],
                    graphOptimizationLevel: 'basic'
                });
                return { session: sWasm, ep: 'wasm' };
            }
            try {
                var created = await createWith(wantedUrl);
                session = created.session;
                ep = created.ep;
            } catch (firstErr) {
                if (wantedUrl === defaultUrl) throw firstErr;
                // Optional model missing/failed -> fall back to the bundled 5M from the create error.
                var fallback = await createWith(defaultUrl);
                session = fallback.session;
                ep = fallback.ep;
            }
            activeEP = ep;
            global.__maiaLastSession = session;
            return { session: session, ort: O, ep: ep };
        })().catch(function (e) { sessionPromise = null; throw e; });
        return sessionPromise;
    }

    var policyCache = new Map();
    var POLICY_CACHE_MAX = 24;   // small LRU: a few recent positions only
    var activeEP = 'wasm';
    function cacheGet(key) {
        if (!policyCache.has(key)) return null;
        var hit = policyCache.get(key);
        policyCache.delete(key);
        policyCache.set(key, hit);
        return hit;
    }
    function cachePut(key, entry) {
        if (policyCache.size >= POLICY_CACHE_MAX) {
            var oldest = policyCache.keys().next().value;
            policyCache.delete(oldest);
        }
        policyCache.set(key, entry);
    }
    // Cache key uses the first 4 FEN fields (board, turn, castling, en-passant):
    // positions differing only in halfmove/fullmove counters are the same position.
    function cacheKeyFor(fen, eloSelf, eloOppo) {
        var parts = String(fen || '').trim().split(/\s+/);
        var posKey = parts.slice(0, 4).join(' ');
        return posKey + '|' + (Number(eloSelf) || 1500) + '|' + (Number(eloOppo) || 1500);
    }
    function predictCached(fen, eloSelf, eloOppo, legalUciList) {
        var list = Array.isArray(legalUciList) ? legalUciList : [];
        if (!list.length) {
            // No legal-move list: never poison the cache with an empty entry for this position.
            return predict(fen, eloSelf, eloOppo).then(function (r) {
                return { moves: [], value: Array.from(r.value || [0, 0, 0]) };
            });
        }
        var key = cacheKeyFor(fen, eloSelf, eloOppo);
        var hit = cacheGet(key);
        if (hit) return Promise.resolve(hit);
        return predict(fen, eloSelf, eloOppo).then(function (r) {
            // Reduce the full 4352-float logits to a compact top-N list so the cache stays tiny.
            var turn = r.turn;
            var idxs = [];
            for (var i = 0; i < list.length; i++) {
                var k = turn === 'b' ? mirrorMove(list[i]) : list[i];
                var ix = VOCAB_MAP[k];
                if (ix !== undefined) idxs.push({ idx: ix, uci: list[i] });
            }
            var maxV = -Infinity;
            for (var a = 0; a < idxs.length; a++) { var v = r.logits[idxs[a].idx]; if (v > maxV) maxV = v; }
            var sum = 0;
            for (var b = 0; b < idxs.length; b++) sum += Math.exp(r.logits[idxs[b].idx] - maxV);
            var moves = idxs.map(function (it) {
                return { move: it.uci, policy: Math.exp(r.logits[it.idx] - maxV) / (sum || 1) };
            });
            moves.sort(function (x, y) { return y.policy - x.policy; });
            // Store the full sorted list; callers slice by their own topN so a small cached topN
            // can never truncate a later request that needs more candidates.
            var entry = { moves: moves, value: Array.from(r.value || [0, 0, 0]) };
            if (moves.length) cachePut(key, entry);
            return entry;
        });
    }

    var runQueue = Promise.resolve();
    function predict(fen, eloSelf, eloOppo) {
        // Serialize inference: ORT wasm sessions are not noticeably parallel and concurrent runs
        // can overlap with a stopped request; one at a time keeps latency predictable.
        var task = runQueue.then(async function () {
            var s = await getSession();
            var tokens = fenToTokens(fen);
            var feeds = {};
            feeds.tokens = new s.ort.Tensor('float32', tokens, [1, 64, 12]);
            feeds.elo_self = new s.ort.Tensor('float32', [Number(eloSelf) || 1500], [1]);
            feeds.elo_oppo = new s.ort.Tensor('float32', [Number(eloOppo) || 1500], [1]);
            var out = await s.session.run(feeds);
            return {
                logits: out.logits_move.data,
                value: out.logits_value ? Array.from(out.logits_value.data) : [0, 0, 0],
                turn: String(fen || '').split(/\s+/)[1] === 'b' ? 'b' : 'w'
            };
        });
        runQueue = task.catch(function () {});
        return task;
    }

    async function topMoves(fen, eloSelf, eloOppo, legalUciList, topN) {
        var r = await predictCached(fen, eloSelf, eloOppo, legalUciList);
        var n = topN || 16;
        return { moves: r.moves.slice(0, n), value: r.value };
    }

    global.Maia3Engine = {
        predict: predict,
        setModel: function (name) {
            var prev = global.MAIA3_MODEL;
            global.MAIA3_MODEL = name;
            if (prev !== name) {
                sessionPromise = null;
                policyCache.clear();
                // drop reference to allow the old session (and its weights) to be garbage-collected
                if (global.__maiaLastSession) { try { global.__maiaLastSession.release && global.__maiaLastSession.release(); } catch (_) {} }
                global.__maiaLastSession = null;
            }
        },
        clearCache: function () { policyCache.clear(); },
        dispose: function () {
            policyCache.clear();
            if (global.__maiaLastSession) { try { global.__maiaLastSession.release && global.__maiaLastSession.release(); } catch (_) {} }
            global.__maiaLastSession = null;
            sessionPromise = null;
            // keep ort loaded (cheap relative to session); session will be rebuilt on next use
        },
        topMoves: topMoves,
        cacheKeyFor: cacheKeyFor,
        isLoaded: function () { return Boolean(global.ort); },
        executionProvider: function () { return activeEP; },
        cacheSize: function () { return policyCache.size; }
    };
})(typeof self !== 'undefined' ? self : globalThis);

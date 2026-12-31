/*
 * Otter chess move-prediction adapter for the CSE StockFish-19 Maia-3 Anti-Engine extension.
 *
 * Model:  Otter (Peargent Labs) — 15.3M params, skill-conditioned human move policy
 *         https://huggingface.co/peargentlabs/otter-chess (MIT)
 *         Paper: https://arxiv.org/abs/2608.05206
 * Runtime: onnxruntime-web 1.20.1 (MIT), already bundled in ../maia3/ (WASM CPU backend)
 *
 * Files next to this script:
 *   otter-model-fp16.onnx   - fp16 weights, opset 15 (board/clock/policy_logits are FLOAT16)
 *   otter-vocab.json        - {"history": {uci:id, PAD:0}, "policy": {uci:id}}
 *
 * Contract (must match the model card / docs/public/otter-worker.js):
 *   board        float16 [1,18,8,8]  planes 0-5 white P,N,B,R,Q,K / 6-11 black / 12-15 castling
 *                                    / 16 en-passant / 17 "white to move" fill
 *   history_ids  int64   [1,20]      last 20 plies, canonical (black moves mirrored), 0 = PAD
 *   history_mask bool    [1,20]      true where history_ids holds a real move
 *   active_elo   int64   [1]         0..10 bucket of the side to move
 *   opponent_elo int64   [1]         0..10 bucket of the other side
 *   tc           int64   [1]         0..4 bucket of time control
 *   clock        float16 [1,2]       [fraction of base clock remaining, 0]
 * Outputs: policy_logits float16 [1,4208], aux_logits float16 [1,141], value_pred float16 [1]
 *
 * Runs inside the extension offscreen document (CSP allows 'wasm-unsafe-eval').
 */
(function (global) {
    'use strict';

    var ORT_SCRIPT = '../lib/maia3/ort.wasm.min.js';
    var WASM_URL = '../lib/maia3/ort-wasm-simd-threaded.wasm';
    var MJS_URL = '../lib/maia3/ort-wasm-simd-threaded.mjs';
    var MODEL_URL = '../lib/otter/otter-model-fp16.onnx';
    var VOCAB_URL = '../lib/otter/otter-vocab.json';

    var HISTORY_K = 20;
    var POLICY_DIM = 4208;
    var GLYPH = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
    var HAS_F16 = (typeof Float16Array !== 'undefined');

    // --- fp16 helpers -------------------------------------------------------
    // ORT 1.20.1 wants a real Float16Array when the platform has one, and a
    // Uint16Array of raw IEEE-754 half bit patterns otherwise.
    var f32Scratch = new Float32Array(1);
    var u32Scratch = new Uint32Array(f32Scratch.buffer);

    function f32ToF16Bits(value) {
        f32Scratch[0] = value;
        var x = u32Scratch[0];
        var sign = (x >>> 16) & 0x8000;
        var exp = (x >>> 23) & 0xff;
        var mant = x & 0x7fffff;
        if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
        var newExp = exp - 127 + 15;
        if (newExp >= 0x1f) return sign | 0x7c00;
        if (newExp <= 0) {
            if (newExp < -10) return sign;
            mant |= 0x800000;
            var shift = 14 - newExp;
            var bitsSub = mant >>> shift;
            if ((mant >>> (shift - 1)) & 1) bitsSub += 1;
            return sign | bitsSub;
        }
        var bits = (newExp << 10) | (mant >>> 13);
        if (mant & 0x1000) bits += 1;
        return sign | bits;
    }

    function encodeF16(f32) {
        if (HAS_F16) {
            var out = new Float16Array(f32.length);
            for (var i = 0; i < f32.length; i++) out[i] = f32[i];
            return out;
        }
        var bits = new Uint16Array(f32.length);
        for (var j = 0; j < f32.length; j++) bits[j] = f32ToF16Bits(f32[j]);
        return bits;
    }

    function f16BitsToF32(h) {
        var sign = (h & 0x8000) ? -1 : 1;
        var exp = (h & 0x7c00) >>> 10;
        var mant = h & 0x03ff;
        if (exp === 0) return sign * mant * Math.pow(2, -24);
        if (exp === 0x1f) return mant ? NaN : sign * Infinity;
        return sign * (1 + mant / 1024) * Math.pow(2, exp - 15);
    }

    function decodeF16(data) {
        if (HAS_F16 && data instanceof Float16Array) return Float32Array.from(data);
        var out = new Float32Array(data.length);
        for (var i = 0; i < data.length; i++) out[i] = f16BitsToF32(data[i]);
        return out;
    }

    // --- chess helpers ------------------------------------------------------
    function mirrorSquare(sq) {
        return sq[0] + (9 - parseInt(sq[1], 10));
    }
    function mirrorMove(m) {
        m = String(m || '');
        return mirrorSquare(m.slice(0, 2)) + mirrorSquare(m.slice(2, 4)) + (m.length > 4 ? m.slice(4) : '');
    }
    function turnOf(fen) {
        return String(fen || '').trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
    }
    function posKey(fen) {
        return String(fen || '').trim().split(/\s+/).slice(0, 4).join(' ');
    }

    // 18-plane canonical encoding, identical to the reference implementation
    // (docs/lib/play/chess-utils.ts boardToTensor) and to fastchess to_tensor(canonical=True).
    function boardToTensor(fen) {
        var p = String(fen || '').trim().split(/\s+/);
        var rows = String(p[0] || '').split('/');
        if (rows.length !== 8) throw new Error('Invalid FEN board');
        var isWhite = (p[1] || 'w') !== 'b';
        var t = new Float32Array(18 * 8 * 8);
        var r, c, k, ch;

        for (r = 0; r < 8; r++) {
            c = 0;
            var rowStr = rows[r] || '';
            for (k = 0; k < rowStr.length; k++) {
                ch = rowStr[k];
                if (ch >= '1' && ch <= '8') { c += parseInt(ch, 10); continue; }
                var glyph = GLYPH[ch.toLowerCase()];
                if (glyph === undefined) { c++; continue; }
                var isWhitePiece = ch === ch.toUpperCase();
                var colorIsWhite = isWhite ? isWhitePiece : !isWhitePiece;
                var plane = glyph + (colorIsWhite ? 0 : 6);
                var row = isWhite ? r : (7 - r);
                t[plane * 64 + row * 8 + c] = 1;
                c++;
            }
        }

        var castling = String(p[2] || '-');
        var has = function (x) { return castling.indexOf(x) >= 0; };
        var fill = function (plane) { for (var i = 0; i < 64; i++) t[plane * 64 + i] = 1; };
        if (isWhite) {
            if (has('K')) fill(12);
            if (has('Q')) fill(13);
            if (has('k')) fill(14);
            if (has('q')) fill(15);
        } else {
            if (has('k')) fill(12);
            if (has('q')) fill(13);
            if (has('K')) fill(14);
            if (has('Q')) fill(15);
        }

        var ep = p[3];
        if (ep && ep !== '-') {
            var file = ep.charCodeAt(0) - 97;
            var rank = parseInt(ep[1], 10);
            if (file >= 0 && file < 8 && rank >= 1 && rank <= 8) {
                var epRow = isWhite ? (8 - rank) : (rank - 1);
                t[16 * 64 + epRow * 8 + file] = 1;
            }
        }

        if (isWhite) fill(17);
        return t;
    }

    function eloToBucket(elo) {
        var e = Math.round(Number(elo));
        if (!isFinite(e)) e = 1500;
        if (e < 1100) return 0;
        if (e >= 2000) return 10;
        return 1 + Math.floor((e - 1100) / 100);
    }

    // Time control string "base+inc" (seconds) -> 0..4, per the model card.
    function timeControlToBucket(tc) {
        var s = String(tc || '');
        if (s.indexOf('+') < 0) return 4;
        var parts = s.split('+');
        var base = parseInt(parts[0], 10);
        var inc = parseInt(parts[1], 10);
        if (!isFinite(base) || !isFinite(inc)) return 4;
        var eff = base + 40 * inc;
        if (eff < 60) return 0;
        if (eff < 180) return 1;
        if (eff < 600) return 2;
        if (eff < 1800) return 3;
        return 4;
    }

    // Canonical history + mask. Plies alternate starting with White, so a move
    // made by Black is mirrored into White's frame before tokenisation.
    function encodeHistory(historyUci, historyVocab) {
        var ids = new BigInt64Array(HISTORY_K);
        var mask = new Uint8Array(HISTORY_K);
        var list = Array.isArray(historyUci) ? historyUci : [];
        var canon = [];
        var turn = 'w';
        for (var i = 0; i < list.length; i++) {
            var m = String(list[i] || '');
            if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) continue;
            canon.push(turn === 'b' ? mirrorMove(m) : m);
            turn = turn === 'w' ? 'b' : 'w';
        }
        var window = canon.slice(-HISTORY_K);
        var start = HISTORY_K - window.length;
        for (var j = 0; j < window.length; j++) {
            var id = historyVocab[window[j]];
            ids[start + j] = BigInt(typeof id === 'number' ? id : 0);
            mask[start + j] = 1;
        }
        return { ids: ids, mask: mask };
    }

    // --- runtime ------------------------------------------------------------
    var ortPromise = null;
    var sessionPromise = null;
    var activeEP = 'wasm';
    var lastError = null;
    var vocab = null;

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            if (global.ort && global.ort.InferenceSession) { resolve(); return; }
            var s = document.createElement('script');
            s.src = src;
            s.onload = function () {
                if (!global.ort && typeof ort !== 'undefined') global.ort = ort;
                resolve();
            };
            s.onerror = function () { reject(new Error('Failed to load ' + src)); };
            (document.head || document.documentElement).appendChild(s);
        });
    }

    function getOrt() {
        if (ortPromise) return ortPromise;
        ortPromise = (async function () {
            await loadScript(ORT_SCRIPT);
            var O = global.ort;
            if (!O || !O.InferenceSession) throw new Error('onnxruntime-web not available');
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

    function getVocab() {
        if (vocab) return Promise.resolve(vocab);
        return fetch(VOCAB_URL)
            .then(function (r) {
                if (!r.ok) throw new Error('Otter vocab fetch failed: ' + r.status);
                return r.json();
            })
            .then(function (data) {
                if (!data || !data.policy || !data.history) throw new Error('Otter vocab malformed');
                vocab = data;
                return vocab;
            });
    }

    function getSession() {
        if (sessionPromise) return sessionPromise;
        sessionPromise = (async function () {
            var O = await getOrt();
            var url = new URL(MODEL_URL, document.baseURI).href;
            var session = null;
            var webgpuAvailable = (typeof navigator !== 'undefined' && navigator.gpu) && !!(O.env && O.env.webgpu);
            if (webgpuAvailable) {
                try {
                    session = await O.InferenceSession.create(url, {
                        executionProviders: ['webgpu'],
                        // 'extended' inserts fp16 casts that crash this model's SimplifiedLayerNorm fusion.
                        graphOptimizationLevel: 'basic'
                    });
                    activeEP = 'webgpu';
                } catch (_) { session = null; }
            }
            if (!session) {
                session = await O.InferenceSession.create(url, {
                    executionProviders: ['wasm'],
                    graphOptimizationLevel: 'basic'
                });
                activeEP = 'wasm';
            }
            global.__otterLastSession = session;
            return { session: session, ort: O };
        })().catch(function (e) {
            sessionPromise = null;
            lastError = String(e && e.message || e);
            throw e;
        });
        return sessionPromise;
    }

    // --- inference ----------------------------------------------------------
    var runQueue = Promise.resolve();

    function rawPredict(fen, historyUci, eloSelf, eloOppo, timeControl, clockFraction) {
        var task = runQueue.then(async function () {
            var s = await getSession();
            var v = await getVocab();
            var board = boardToTensor(fen);
            var hist = encodeHistory(historyUci, v.history);
            var frac = Number(clockFraction);
            if (!isFinite(frac)) frac = 0.5;
            frac = Math.max(0, Math.min(1, frac));

            var feeds = {};
            feeds.board = new s.ort.Tensor('float16', encodeF16(board), [1, 18, 8, 8]);
            feeds.history_ids = new s.ort.Tensor('int64', hist.ids, [1, HISTORY_K]);
            feeds.history_mask = new s.ort.Tensor('bool', hist.mask, [1, HISTORY_K]);
            feeds.active_elo = new s.ort.Tensor('int64', BigInt64Array.from([BigInt(eloToBucket(eloSelf))]), [1]);
            feeds.opponent_elo = new s.ort.Tensor('int64', BigInt64Array.from([BigInt(eloToBucket(eloOppo))]), [1]);
            feeds.tc = new s.ort.Tensor('int64', BigInt64Array.from([BigInt(timeControlToBucket(timeControl))]), [1]);
            feeds.clock = new s.ort.Tensor('float16', encodeF16(Float32Array.from([frac, 0])), [1, 2]);

            var out = await s.session.run(feeds);
            return {
                logits: decodeF16(out.policy_logits.data),
                value: out.value_pred ? decodeF16(out.value_pred.data) : new Float32Array([0]),
                turn: turnOf(fen)
            };
        });
        runQueue = task.catch(function () {});
        return task;
    }

    // Softmax restricted to legal moves, then un-canonicalised to real UCI.
    function rankLegal(logits, turn, legalUci, policyVocab) {
        var seen = Object.create(null);
        var entries = [];
        for (var i = 0; i < legalUci.length; i++) {
            var uci = String(legalUci[i] || '');
            if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) || seen[uci]) continue;
            seen[uci] = 1;
            var canon = turn === 'b' ? mirrorMove(uci) : uci;
            var idx = policyVocab[canon];
            if (typeof idx !== 'number' || idx < 0 || idx >= POLICY_DIM) continue;
            entries.push({ move: uci, idx: idx });
        }
        if (!entries.length) return [];
        var max = -Infinity;
        for (var a = 0; a < entries.length; a++) {
            var lv = logits[entries[a].idx];
            if (lv > max) max = lv;
        }
        var sum = 0;
        for (var b = 0; b < entries.length; b++) sum += Math.exp(logits[entries[b].idx] - max);
        var moves = entries.map(function (e) {
            return { move: e.move, policy: Math.exp(logits[e.idx] - max) / (sum || 1) };
        });
        moves.sort(function (x, y) { return y.policy - x.policy; });
        return moves;
    }

    var cache = new Map();
    var CACHE_MAX = 16;

    function cacheKey(fen, eloSelf, eloOppo, tc, frac, historyUci) {
        var hist = Array.isArray(historyUci) ? historyUci.slice(-HISTORY_K).join(',') : '';
        return posKey(fen) + '|' + eloToBucket(eloSelf) + '|' + eloToBucket(eloOppo) +
            '|' + timeControlToBucket(tc) + '|' + Math.round((Number(frac) || 0) * 20) + '|' + hist;
    }

    function cacheGet(key) {
        if (!cache.has(key)) return null;
        var hit = cache.get(key);
        cache.delete(key);
        cache.set(key, hit);
        return hit;
    }

    function cachePut(key, entry) {
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
        cache.set(key, entry);
    }

    async function topMoves(fen, eloSelf, eloOppo, legalUci, topN, opts) {
        var o = opts || {};
        var legal = Array.isArray(legalUci) ? legalUci : [];
        if (!legal.length) return { moves: [], value: 0, turn: turnOf(fen), cached: false };
        var tc = o.timeControl || '600+0';
        var frac = (o.clockFraction === null || o.clockFraction === undefined) ? 0.5 : Number(o.clockFraction);
        var hist = Array.isArray(o.historyUci) ? o.historyUci : [];
        var key = cacheKey(fen, eloSelf, eloOppo, tc, frac, hist);
        var hit = cacheGet(key);
        var entry = hit;
        if (!entry) {
            var v = await getVocab();
            var res = await rawPredict(fen, hist, eloSelf, eloOppo, tc, frac);
            entry = {
                moves: rankLegal(res.logits, res.turn, legal, v.policy),
                value: res.value && res.value.length ? Number(res.value[0]) : 0,
                turn: res.turn
            };
            lastError = null;
            if (entry.moves.length) cachePut(key, entry);
        }
        var n = Math.max(1, Number(topN) || 3);
        return {
            moves: entry.moves.slice(0, n),
            value: entry.value,
            turn: entry.turn,
            cached: Boolean(hit)
        };
    }

    global.OtterEngine = {
        topMoves: topMoves,
        boardToTensor: boardToTensor,
        encodeHistory: encodeHistory,
        eloToBucket: eloToBucket,
        timeControlToBucket: timeControlToBucket,
        mirrorMove: mirrorMove,
        cacheKeyFor: function (fen, eloSelf, eloOppo, tc, frac, historyUci) {
            return cacheKey(fen, eloSelf, eloOppo, tc, frac, historyUci);
        },
        clearCache: function () { cache.clear(); },
        isLoaded: function () { return Boolean(global.ort); },
        executionProvider: function () { return activeEP; },
        lastError: function () { return lastError; },
        cacheSize: function () { return cache.size; },
        dispose: function () {
            cache.clear();
            if (global.__otterLastSession) {
                try { global.__otterLastSession.release && global.__otterLastSession.release(); } catch (_) {}
            }
            global.__otterLastSession = null;
            sessionPromise = null;
        }
    };
})(typeof self !== 'undefined' ? self : globalThis);

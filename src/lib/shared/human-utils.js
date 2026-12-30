/*
 * Shared human-layer utilities — canonical definitions.
 *
 * Single source of truth for:
 *   - ACC_DROP_SCALE (win% drop scaling for chess.com-style accuracy)
 *   - winPercentForCp / chessComAccuracy (formula must match the chess.com
 *     approximation used by both the offscreen verifier and HumanLayer)
 *   - isPieceSacrifice (simple SEE-like sacrifice detector used for
 *     brilliant/great classification)
 *
 * Loaded by the offscreen document (offscreen.html) before offscreen.js.
 * The Stockfish worker bundle (src/lib/stockfish/stockfish.js) keeps local
 * fallback copies of the same formulas because it must remain a single
 * self-contained bundle; tests/run_tests.js verifies the stockfish copies
 * and these canonical definitions produce identical results.
 */
(function (global) {
    'use strict';

    var ACC_DROP_SCALE = 2.7;

    function clampNum(v, min, max) {
        return Math.min(max, Math.max(min, Number(v) || 0));
    }

    function isUciMove(move) {
        return typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move);
    }

    function winPercentForCp(cp) {
        cp = clampNum(cp, -100000, 100000);
        return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
    }

    function chessComAccuracy(bestCp, cp) {
        if (bestCp === null || bestCp === undefined || cp === null || cp === undefined) return null;
        if (!isFinite(bestCp) || !isFinite(cp)) return null;
        var wb = winPercentForCp(bestCp);
        var wa = winPercentForCp(cp);
        var drop = Math.max(0, wb - wa) * ACC_DROP_SCALE;
        return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
    }

    function isPieceSacrifice(fen, uciMove) {
        if (!fen || fen === 'startpos' || !isUciMove(uciMove)) return false;
        var parts = fen.split(' ');
        var rows = parts[0].split('/');
        if (rows.length !== 8) return false;
        var turn = parts[1] === 'b' ? 'b' : 'w';
        var board = new Array(64);
        for (var r = 0; r < 8; r += 1) {
            var col = 0;
            var rowStr = rows[r];
            for (var k = 0; k < rowStr.length; k += 1) {
                var ch = rowStr[k];
                if (ch >= '1' && ch <= '8') col += parseInt(ch, 10);
                else { board[r * 8 + col] = ch; col += 1; }
            }
        }
        var f1 = uciMove.charCodeAt(0) - 97;
        var r1 = 8 - parseInt(uciMove[1], 10);
        var f2 = uciMove.charCodeAt(2) - 97;
        var r2 = 8 - parseInt(uciMove[3], 10);
        var mover = board[r1 * 8 + f1];
        if (!mover) return false;
        var vals = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 20000 };
        var mVal = vals[mover.toLowerCase()] || 0;
        if (mVal < 300 || mVal > 900) return false;
        var cap = board[r2 * 8 + f2];
        var cVal = cap ? (vals[cap.toLowerCase()] || 0) : 0;
        if (mVal - cVal < 200) return false;
        board[r2 * 8 + f2] = mover;
        board[r1 * 8 + f1] = undefined;
        var enemyUpper = turn === 'b';
        function isEnemy(p) { return Boolean(p && (enemyUpper ? (p >= 'A' && p <= 'Z') : (p >= 'a' && p <= 'z'))); }
        var minAttacker = 99999;
        var pDir = enemyUpper ? 1 : -1;
        var pr = r2 + pDir;
        if (pr >= 0 && pr < 8) {
            if (f2 - 1 >= 0 && isEnemy(board[pr * 8 + f2 - 1]) && board[pr * 8 + f2 - 1].toLowerCase() === 'p') minAttacker = Math.min(minAttacker, 100);
            if (f2 + 1 < 8 && isEnemy(board[pr * 8 + f2 + 1]) && board[pr * 8 + f2 + 1].toLowerCase() === 'p') minAttacker = Math.min(minAttacker, 100);
        }
        var kn = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (var i = 0; i < kn.length; i += 1) {
            var nr = r2 + kn[i][0], nf = f2 + kn[i][1];
            if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
                var np = board[nr * 8 + nf];
                if (isEnemy(np) && np.toLowerCase() === 'n') minAttacker = Math.min(minAttacker, 300);
            }
        }
        var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
        for (var d = 0; d < 8; d += 1) {
            var dr = dirs[d][0], df = dirs[d][1], isDiag = d >= 4;
            for (var step = 1; step < 8; step += 1) {
                var sr = r2 + dr * step, sf = f2 + df * step;
                if (sr < 0 || sr >= 8 || sf < 0 || sf >= 8) break;
                var sp = board[sr * 8 + sf];
                if (!sp) continue;
                if (isEnemy(sp)) {
                    var low = sp.toLowerCase();
                    if ((!isDiag && (low === 'r' || low === 'q')) || (isDiag && (low === 'b' || low === 'q'))) {
                        minAttacker = Math.min(minAttacker, vals[low]);
                    }
                }
                break;
            }
        }
        return minAttacker < mVal;
    }

    global.ChessHumanUtils = {
        ACC_DROP_SCALE: ACC_DROP_SCALE,
        clampNum: clampNum,
        isUciMove: isUciMove,
        winPercentForCp: winPercentForCp,
        chessComAccuracy: chessComAccuracy,
        isPieceSacrifice: isPieceSacrifice
    };
})(typeof self !== 'undefined' ? self : globalThis);

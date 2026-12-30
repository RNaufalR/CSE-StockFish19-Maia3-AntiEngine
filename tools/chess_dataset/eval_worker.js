#!/usr/bin/env node
// Stockfish evaluation worker for tools/chess_dataset (scrap.md path B).
// Reads eval_jobs.jsonl ({game_url, ply, fen, played_uci}), evaluates each
// position at a fixed depth (best move line + played-move-only line with
// searchmoves), and writes eval_results.jsonl.
//
// Usage: node eval_worker.js <jobs.jsonl> <out.jsonl> [depth=12]
'use strict';
const fs = require('fs');
const path = require('path');

const jobsPath = process.argv[2];
const outPath = process.argv[3];
const DEPTH = Math.max(6, Math.min(20, parseInt(process.argv[4] || '12', 10) || 12));
if (!jobsPath || !outPath) {
    console.error('usage: node eval_worker.js <jobs.jsonl> <out.jsonl> [depth=12]');
    process.exit(2);
}
const SF_PATH = path.join(__dirname, '..', '..', 'src', 'lib', 'stockfish', 'stockfish.js');
const SF = require(SF_PATH);

const lines = [];
const origWrite = process.stdout.write.bind(process.stdout);
process.stdout.write = (c) => {
    for (const l of String(c).split('\n')) if (l.trim()) lines.push(l.trim());
    return true;
};
const log = (t) => origWrite(t + '\n');

function mateToCp(mate) {
    if (mate === 0) return 0;
    return mate > 0 ? (100000 - mate * 100) : (-100000 - mate * 100);
}

async function search(eng, fen, depth, searchMoves, timeoutMs) {
    const idx = lines.length;
    eng.processCommand('position fen ' + fen);
    eng.processCommand('go depth ' + depth + (searchMoves && searchMoves.length ? ' searchmoves ' + searchMoves.join(' ') : ''));
    const t0 = Date.now();
    let bestmove = null;
    let lastInfo = null;
    while (Date.now() - t0 < timeoutMs) {
        await new Promise(r => setTimeout(r, 10));
        for (let i = idx; i < lines.length; i++) {
            const l = lines[i];
            if (l.startsWith('info depth')) lastInfo = l;
            if (l.startsWith('bestmove')) { bestmove = l.split(/\s+/)[1]; break; }
        }
        if (bestmove) break;
    }
    if (!bestmove) {
        try { eng.processCommand('stop'); } catch (_) {}
        return null;
    }
    let cp = null, mate = null;
    if (lastInfo) {
        const cm = /score cp (-?\d+)/.exec(lastInfo);
        const mm = /score mate (-?\d+)/.exec(lastInfo);
        if (cm) cp = parseInt(cm[1], 10);
        if (mm) mate = parseInt(mm[1], 10);
    }
    return { bestmove, cp, mate, nodes: lastInfo ? (/nodes (\d+)/.exec(lastInfo) || [])[1] : null };
}

(async () => {
    const jobs = fs.readFileSync(jobsPath, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
    const out = fs.createWriteStream(outPath, { flags: 'w' });
    let eng = await SF();
    eng.processCommand('uci');
    await new Promise(r => setTimeout(r, 500));
    eng.processCommand('setoption name Hash value 32');
    eng.processCommand('setoption name MultiPV value 1');
    eng.processCommand('setoption name HumanMode value strong');
    let ok = 0, err = 0;
    for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        try {
            const best = await search(eng, job.fen, DEPTH, null, 10000);
            const played = await search(eng, job.fen, Math.max(8, DEPTH - 2), [job.played_uci], 10000);
            if (!best || !played) { err++; continue; }
            const bestScore = best.mate !== null ? mateToCp(best.mate) : best.cp;
            const playedScore = played.mate !== null ? mateToCp(played.mate) : played.cp;
            const cpl = (bestScore !== null && bestScore !== undefined && playedScore !== null && playedScore !== undefined)
                ? Math.max(0, Math.round(bestScore - playedScore)) : null;
            out.write(JSON.stringify({
                game_url: job.game_url, ply: job.ply, fen: job.fen,
                best_move: best.bestmove, best_cp: best.cp, best_mate: best.mate,
                played_uci: job.played_uci, played_cp: played.cp, played_mate: played.mate,
                cpl, depth: DEPTH, engine: `stockfish19-depth${DEPTH}`, nodes: best.nodes
            }) + '\n');
            ok++;
        } catch (e) {
            err++;
            log(`job ${i} error: ${e && e.message || e}`);
        }
        if ((i + 1) % 25 === 0) log(`evaluated ${i + 1}/${jobs.length} (ok=${ok} err=${err})`);
    }
    out.end();
    log(`done: ok=${ok} err=${err} -> ${outPath}`);
    process.exit(0);
})().catch(e => { log('FATAL ' + (e && e.stack || e)); process.exit(1); });

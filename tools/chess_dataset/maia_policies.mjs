#!/usr/bin/env node
// Batch Maia3 policy inference for profile fitting (build_profiles.py).
// Reads validation_jobs.jsonl ({slug, game_url, ply, fen, legal, played_uci, clk_ms})
// and writes maia_policies.jsonl ({game_url, ply, slug, policy:{uci:p}}).
//
// Requires the onnxruntime-web npm package resolvable from this script's
// directory (local fitting tool only; NOT part of the extension bundle):
//   npm install onnxruntime-web@1.20.1   (in tools/chess_dataset/ or via NODE_PATH parent)
//
// Usage: node maia_policies.mjs <jobs.jsonl> <out.jsonl> <model.onnx>
'use strict';
import fs from 'node:fs';
import * as ort from 'onnxruntime-web';

const jobsPath = process.argv[2];
const outPath = process.argv[3];
const modelPath = process.argv[4];
if (!jobsPath || !outPath || !modelPath) {
    console.error('usage: node maia_policies.mjs <jobs.jsonl> <out.jsonl> <model.onnx>');
    process.exit(2);
}

const GLYPH = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
const FILES = 'abcdefgh';
const VOCAB = (() => {
    const m = [];
    for (let r = 1; r <= 8; r++) for (let f = 0; f < 8; f++)
        for (let r2 = 1; r2 <= 8; r2++) for (let f2 = 0; f2 < 8; f2++)
            m.push(FILES[f] + r + FILES[f2] + r2);
    for (const f of FILES) for (const f2 of FILES) for (const p of ['q', 'r', 'b', 'n'])
        m.push(f + '7' + f2 + '8' + p);
    return m;
})();
const VM = Object.fromEntries(VOCAB.map((m, i) => [m, i]));
const msq = s => s[0] + (9 - parseInt(s[1], 10));
const mmove = m => msq(m.slice(0, 2)) + msq(m.slice(2, 4)) + (m.length > 4 ? m[4] : '');

function fenToTokens(fen) {
    const p = String(fen || '').split(/\s+/);
    const rows = p[0].split('/');
    const turn = p[1] === 'b' ? 'b' : 'w';
    const t = new Float32Array(64 * 12);
    for (let row = 0; row < 8; row++) {
        let file = 0;
        for (const ch of rows[row] || '') {
            if (ch >= '1' && ch <= '8') { file += +ch; continue; }
            const rfw = 7 - row;
            const rank = turn === 'b' ? 7 - rfw : rfw;
            const sq = rank * 8 + file;
            const bw = ch === ch.toUpperCase();
            const idx = GLYPH[ch.toLowerCase()] + (bw ? 0 : 6);
            if (idx >= 0 && idx < 12) t[sq * 12 + idx] = 1;
            file++;
        }
    }
    return t;
}

const jobs = fs.readFileSync(jobsPath, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'basic',
});
const out = fs.createWriteStream(outPath, { flags: 'w' });
let done = 0;
for (const job of jobs) {
    const tok = fenToTokens(job.fen);
    const o = await session.run({
        tokens: new ort.Tensor('float32', tok, [1, 64, 12]),
        elo_self: new ort.Tensor('float32', [3190], [1]),
        elo_oppo: new ort.Tensor('float32', [3190], [1]),
    });
    const lg = o.logits_move.data;
    const turn = String(job.fen).split(/\s+/)[1] === 'b' ? 'b' : 'w';
    const idxs = [];
    for (const u of job.legal || []) {
        const k = turn === 'b' ? mmove(u) : u;
        const i = VM[k];
        if (i !== undefined) idxs.push({ i, u });
    }
    let mx = -Infinity;
    for (const { i } of idxs) if (lg[i] > mx) mx = lg[i];
    let sum = 0;
    for (const { i } of idxs) sum += Math.exp(lg[i] - mx);
    const policy = {};
    for (const { i, u } of idxs) policy[u] = Math.exp(lg[i] - mx) / (sum || 1);
    out.write(JSON.stringify({ game_url: job.game_url, ply: job.ply, slug: job.slug, policy }) + '\n');
    done++;
    if (done % 200 === 0) process.stderr.write(`maia policies ${done}/${jobs.length}\n`);
}
out.end();
process.stderr.write(`done: ${done} policies -> ${outPath}\n`);

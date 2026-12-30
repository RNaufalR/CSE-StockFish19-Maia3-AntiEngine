# CSE StockFish-19 Maia-3 Anti-Engine

Ekstensi Chrome (Manifest V3) untuk analisis catur di Chess.com dengan pipeline **hybrid**:

- **Stockfish 19 Lite (WASM)** — evaluator / kekuatan pencarian (MultiPV, verifikasi 2-tahap)
- **Maia3-5M (ONNX)** — prior langkah manusia (human-move policy)
- **HumanLayer** — kalibrasi akurasi gaya chess.com (closed-loop), anti-blunder, guard mate
- **Opening book** — 700 posisi / 3.192 langkah + personal opening per profil

> Versi saat ini: **1.10.0** — lihat [`CHANGELOG.md`](CHANGELOG.md) untuk riwayat lengkap.
> Seluruh dokumen progres (temuan audit, update mingguan) ada di [`docs/progress/`](docs/progress/).

## Mode

| Mode | Karakter |
|---|---|
| `human` | Pipeline penuh Maia + HumanLayer + kalibrasi slider |
| `blitz` | Hybrid penuh seperti human, budget ~0,9 dtk + MultiPV 10 (sejak v1.8.1) |
| `bullet` | Tercepat, tetap terkalibrasi |
| `balance` / `gm` / `master` | Kekuatan & gaya permainan berbeda |
| `analysis` | Hints only (tanpa auto-move) |

## Fitur v1.9.0

- **Clock-aware calibration** — target akurasi turun saat sisa jam kritis (<20 dtk, <8 dtk), memperhitungkan increment.
- **Variasi akurasi antar-game** (`HumanGameAccStd`, default 3,5) — tiap game punya karakter "off-day/on-fire" alami.
- **Profil gaya main** (`HumanStyle`): balanced / solid / tactical / aggressive / endgame.
- **Satpam Mini** — audit fair-play lokal di Options (distribusi akurasi, streak, rasio best).
- **Prewarm Maia** saat giliran lawan — sesi ONNX & cache policy siap sebelum giliran sendiri.
- **Personal opening book** — repertoire opening pribadi per profil, diprioritaskan saat book lookup.
- **Scoreboard** dengan akurasi chess.com-style, klasifikasi langkah, eval & PV.
- **Watchdog & backoff** untuk search yang macet/timeout; `ENGINE_IDLE` melepas worker + sesi Maia.

## Profil Pemain Empiris (v1.10.0)

Gaya main `humanStyle` kini juga menerima profil pemain asli — didukung data
partai manusia nyata (227.624 game Chess.com: witty_alien, gothamchess,
seanwinshand, masruri) yang diekstrak oleh `tools/chess_dataset/`:

- **Prior posisi empiris** per pemain (frekuensi langkah per posisi 4-field,
  hanya posisi yang muncul ≥30x) di-blend ke policy Maia3 dengan bobot
  `beta` yang difit pada game validasi held-out (witty 1,5; gotham 1,0;
  sean 1,5; masruri 0 — data Chess.com-nya hanya 31 game, blend dimatikan).
- **Parameter HumanLayer turunan** per pemain (`drop_mul` dari agresi capture,
  `temp_mul` dari akurasi historis, `policy_boost` dari beta) yang diterapkan
  offscreen sebagai override `HumanStyleDropMul/TempMul/PolicyBoost`.
- Pilih di **Options → Gaya main (profil persona) → Profil Pemain — …**.
  Ini padanan sistem profil terkunci-per-akun ala TitanChess, tetapi berbasis
  prior empiris + kalibrasi — bukan model clone NN (klaim dihindari).
- Rincian data & metodologi: [`tools/chess_dataset/README.md`](tools/chess_dataset/README.md),
  ringkasan fit: [`docs/dataset-reports/player-profiles.md`](docs/dataset-reports/player-profiles.md).

## Struktur

```
manifest.json
CHANGELOG.md          # riwayat versi lengkap (v1.3.0 -> v1.10.0)
docs/progress/        # dokumen temuan & update mingguan
src/
  content/            # observer papan, deteksi giliran/jam, FEN, auto-move (Bezier+promosi), scoreboard
  offscreen/          # Stockfish worker + Maia3 ONNX + opening book + kalibrasi 2-tahap
  background/         # service worker (pending requests, watchdog, idle)
  popup/              # popup UI, preset delay, panel health
  options/            # pengaturan lanjutan, statistik sesi, Satpam Mini
  lib/stockfish/      # Stockfish 19 WASM + HumanLayer + opening-book.json
  lib/maia3/          # Maia3-5M ONNX + onnxruntime-web
_locales/             # i18n (en/id)
tests/run_tests.js    # 128+ assertion — `node tests/run_tests.js` -> ALL TESTS PASSED!
```

## Instalasi

1. Buka `chrome://extensions` -> aktifkan **Developer mode**
2. **Load unpacked** -> pilih folder repo ini
3. Buka chess.com dan mulai game

Permissions: `storage`, `activeTab`, `offscreen`, `clipboardWrite`; host `*://*.chess.com/*`.
CSP: `script-src 'self' 'wasm-unsafe-eval'`.

## Tes

```bash
node --check src/content/content.js
node --check src/offscreen/offscreen.js
node --check src/lib/stockfish/stockfish.js
node tests/run_tests.js   # ALL TESTS PASSED!
```

## Lisensi pihak ketiga

Kode project: **GPLv3** — lihat [`LICENSE`](LICENSE).
Atribusi lengkap, versi, tautan source resmi, dan penawaran source code
komponen: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

- Stockfish 19 — GPLv3 (lihat header di `src/lib/stockfish/stockfish.js`)
- Maia3-5M — AGPL-3.0 (model dari huggingface `bqrio/maia3-onnx`, konversi dari UofTCSSLab/Maia3-5M)
- onnxruntime-web 1.20.1 — MIT
- Kode project ini dibuat untuk keperluan riset/analisis lokal; patuhi ketentuan platform chess.com.

## Binary besar (Git LFS / Releases)

File biner berikut masing-masing >10 MB dan memperberat clone repo:

- `src/lib/maia3/maia3-5m.fp16.onnx` (~10,7 MB)
- `src/lib/maia3/ort-wasm-simd-threaded.wasm` (~11,2 MB)
- `src/lib/stockfish/stockfish.wasm` (~1,8 MB)

Rekomendasi ke depan: pindahkan file-file ini ke **Git LFS** atau ke
**GitHub Releases** (sebagai aset rilis/zipped extension) dan sediakan
skrip unduh di repo, alih-alih menyimpannya langsung di histori git.
Langkah ini belum diterapkan agar ekstensi tetap bisa langsung
di-*load unpacked* dari clone repo.

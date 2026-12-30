# Third-Party Notices

Atribusi untuk komponen pihak ketiga yang didistribusikan bersama repo ini.
Lisensi komponen berlaku untuk filenya masing-masing dan mengalahkan
lisensi project secara umum (`LICENSE`, GPLv3) untuk file tersebut.

## 1. Stockfish 19 / stockfish.js — GPLv3

- File: `src/lib/stockfish/stockfish.js`, `src/lib/stockfish/stockfish.wasm`
- Stockfish 19 (c) 2026 Chess.com, LLC; berbasis Stockfish
  (c) T. Romstad, M. Costalba, J. Kiiski, G. Linscott, dkk.
- JavaScript/WASM port: https://github.com/nmrugg/stockfish.js
- Source asli: https://github.com/official-stockfish/Stockfish
- Jaringan neural oleh Chris Bao (sscg13):
  https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d
- Lisensi: GNU GPLv3 — teks lengkap di `LICENSE` repo ini.
- **Penawaran source code (GPLv3 §6):** source lengkap tersedia pada
  tautan repository resmi di atas (Stockfish dan port stockfish.js),
  yang memenuhi kewajiban penawaran source untuk komponen ini.

## 2. Maia3-5M ONNX — AGPL-3.0

- File: `src/lib/maia3/maia3-5m.fp16.onnx`
- Model: Maia3-5M (Chessformer, 5,2M parameter, fp16 ONNX) — AGPL-3.0
- Model asli: UofTCSSLab/Maia3-5M (CSSLab / Maia Chessformer)
- Konversi ONNX: https://huggingface.co/bqrio/maia3-onnx
- Paper: "Chessformer: A Unified Architecture for Chess Modeling" (ICLR 2026)
- Lisensi: GNU AGPLv3 — https://www.gnu.org/licenses/agpl-3.0.html
- **Penawaran source code (AGPL §13):** source model & konversi tersedia
  pada repository/tautan resmi di atas.

## 3. onnxruntime-web 1.20.1 — MIT

- File: `src/lib/maia3/ort.wasm.min.js`,
  `src/lib/maia3/ort-wasm-simd-threaded.wasm`,
  `src/lib/maia3/ort-wasm-simd-threaded.mjs`
- Proyek: Microsoft ONNX Runtime — https://github.com/microsoft/onnxruntime
- Lisensi: MIT. Izin diberikan tanpa warranty; pemberitahuan hak cipta
  dan izin ini wajib disertakan pada semua salinan/substansial porsi.

## 4. Upstream project — DZ0Phong/Chess-solver-ext

- Ekstensi ini diturunkan/dikembangkan dari project upstream
  https://github.com/DZ0Phong/Chess-solver-ext
  (lihat instruksi clone historis di `readme-original.md`).
- Atribusi ini dicantumkan untuk provenans. Komponen pihak ketiga pada
  poin 1–3 di atas tetap tunduk pada lisensi masing-masing; tidak ada
  file berlisensi lain dari upstream yang diklaim ulang di sini.

## Komponen lain

- `src/lib/stockfish/opening-book.json` — dihasilkan secara lokal dari
  analisis Stockfish MultiPV atas posisi pembukaan (bukan dataset eksternal).
- Kode project sendiri (`src/content`, `src/offscreen`, `src/background`,
  `src/popup`, `src/options`, `src/lib/shared`, adapter Maia3): GPLv3,
  lihat `LICENSE`.

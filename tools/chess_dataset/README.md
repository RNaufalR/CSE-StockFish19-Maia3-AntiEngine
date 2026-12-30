# Chess Dataset Builder — Human-Move Training Data

Mengumpulkan, merekonstruksi, dan menganalisis **seluruh riwayat permainan
publik** pemain Chess.com dari API resmi published-data (tanpa login, tanpa
bypass) untuk melatih/mengkailibrasi sistem human-move pada hybrid engine
Stockfish 19 + Maia3 (prinsip utama: *engine that moves like human*).

Spesifikasi sumber: `scrap.md` (folder induk project). Data mentah hanya
disimpan lokal di `data/` (**gitignored** — berisi username asli); yang
di-commit ke repo hanyalah kode + laporan agregat teranonimkan di
`docs/dataset-reports/`.

## Pemain target (terverifikasi di API publik)

| Slug | Username Chess.com | Identitas |
|---|---|---|
| `witty_alien` | `witty_alien` | CM Volen Dyulgerov ("Witty Alien") |
| `masruri` | `masruri` | IM Masruri Rahman — catatan: arsip Chess.com-nya hanya 2 bulan (2010, 31 game); pola dari Chess.com saja tidak cukup |
| `gothamchess` | `gothamchess` | IM Levy Rozman |
| `seanwinshand` | `seanwinshand` | GM Sean Winshand |

Username diverifikasi via `GET /pub/player/{username}`. Untuk `masruri`,
akun `masrurirahman` (2025) adalah akun berbeda dan tidak dipakai.

## Pipeline

```bash
# 1) Unduh seluruh arsip bulanan (incremental + ETag untuk bulan berjalan, dedup by game URL)
python3 tools/chess_dataset/dataset.py --data-dir <data-dir> scrape [--players witty_alien ...] [--refresh]

# 2) Rekonstruksi per-ply: SAN/UCI/FEN, [%clk], think time (sisa_sebelum - sisa_sesudah + increment),
#    capture/check/castling/promotion, material balance (inkremental, terverifikasi vs material penuh)
python3 tools/chess_dataset/dataset.py --data-dir <data-dir> parse [--force]

# 3) Agregat per pemain -> data/reports/{slug}.md + calibration_hints.json
python3 tools/chess_dataset/dataset.py --data-dir <data-dir> analyze

# 4) Jalur evaluasi Stockfish mandiri (sampling; full-corpus butuh jam-an)
python3 tools/chess_dataset/dataset.py --data-dir <data-dir> export-eval --players witty_alien --limit 500
node tools/chess_dataset/eval_worker.js <data-dir>/eval_jobs.jsonl <data-dir>/eval_results.jsonl 12
python3 tools/chess_dataset/dataset.py --data-dir <data-dir> import-eval
```

Skema SQLite (`data/players.db`): `players`, `archives`, `games`
(+ `accuracies` resmi Chess.com per game bila tersedia), `parsed_games`,
`moves` (per-ply), `engine_evaluations`. Unduhan mentah per bulan tersimpan
di `data/raw/{slug}/{YYYY-MM}.json` sehingga parse ulang tidak perlu scrape ulang.

Integritas (sesuai `scrap.md`): rate-limit 1 dtk/request + retry/backoff,
tanpa autentikasi/CAPTCHA bypass, data hilang ditandai eksplisit (mis. game
ber-PGN kosong tercatat di `parsed_games.error`, `think_ms` null bila
`[%clk]`/increment tidak tersedia), akurasi eksternal (Chess.com
`accuracies`) dipisah dari hasil evaluasi mandiri, setiap metrik laporan
menyertakan jumlah sampel.

## Hasil pengumpulan pertama (full history)

| Pemain | Game | Catatan |
|---|---|---|
| witty_alien | 174.758 | 132 bulan (2015/09–2026/12), didominasi bullet (155.871) |
| gothamchess | 35.334 | 116 bulan (2017/03–2026/12) |
| seanwinshand | 17.501 | 84 bulan (2019/02–2026/12) |
| masruri | 31 | hanya 2010/09–2010/10 di Chess.com |
| **Total** | **227.624** | ter-parse 227.624 (1.076 PGN kosong tercatat error), 14.246.911 ply, cakupan `%clk` 99,96% |

Laporan agregat: [`docs/dataset-reports/`](../../docs/dataset-reports/).

## Pemetaan ke kalibrasi hybrid engine

- **Rating band** (dari `WhiteElo`/`BlackElo` historis tiap game) → bucket
  kalibrasi HumanLayer per rating (bukan label tier saja).
- **Sisa jam + think time** (bucket `<5s`, `5–20s`, `20–60s`, `60s+` per TC/fase)
  → clock-aware calibration & distribusi delay manusiawi.
- **Repertoar opening** (frekuensi urutan 8 ply pertama per warna)
  → seeding personal opening book + prior gaya/style profile.
- **`accuracies` resmi per game** → target Ground-truth per TC/rating untuk
  validasi formula akurasi internal (tanpa scraping Chessigma; jalur
  Chessigma per-game hanya untuk sampel validasi kecil).
- **Evaluasi Stockfish mandiri** (`export-eval`/`eval_worker.js`, depth 12)
  → CPL per langkah untuk dataset Top-1/Top-3 dan fitting parameter lanjutan.
  Estimasi perangkat ini: ~0,15–0,3 dtk/posisi depth 12–14, jadi full-corpus
  (jutaan ply) adalah pekerjaan belasan-jam; gunakan sampling terarah.
- **Adaptasi TitanChessEngine (repo publik):** ide yang diadopsi adalah
  arsitekturnya (tier kekuatan deklaratif, pre-analysis/queue, lifecycle
  recovery) yang dipetakan di `docs/ROADMAP-v2.md` — bukan penyalinan kode;
  pola Blob Worker & polling 100 ms-nya sengaja tidak diadopsi.

## Batasan jujur

- Fine-tuning jaringan Maia3 tidak dilakukan di perangkat ini; dataset ini
  dipakai untuk (a) fitting parameter HumanLayer, (b) penyesuaian logit di
  atas prior Maia3, dan (c) dataset yang dapat di-fine-tune kemudian di
  mesin GPU. Ketiganya memakai data yang sama.
- `masruri` di Chess.com hanya 31 game lama — profil gayanya dari sumber
  ini tidak dapat disimpulkan (butuh sumber lain, mis. Lichess, dengan
  verifikasi identitas terlebih dahulu).

# GothamChess (IM Levy Rozman) — profil dataset (gothamchess)

Total game ter-parse/di-DB: **35334**. Sumber: Chess.com published API. Dihasilkan: 2026-12-30T09:32:25+00:00.

## Hasil per time control
| TC | n | W | D | L | Win% (ex-draw ok) | Acc mean (n) |
|---|---|---|---|---|---|---|
| blitz | 20454 | 12344 | 1359 | 6747 | 64.7 | 81.76 (n=14264) |
| bullet | 14354 | 8349 | 858 | 5147 | 61.9 | 77.65 (n=6039) |
| daily | 20 | 16 | 0 | 4 | 80.0 | 89.23 (n=20) |
| rapid | 506 | 420 | 26 | 60 | 87.5 | 86.17 (n=501) |

## Timeline rating (mean per bulan, sampel)
- Bulan pertama: 2017.03 (mean 2505.91, n=412)
- Bulan terakhir: 2026.12 (mean 2999.1, n=755)
- Rating maksimum teramati: 3123

## Waktu pikir pemain target (dari [%clk], think = sisa_sebelum - sisa_sesudah + increment)
- opening: n=140413 mean=1742.85ms median=800ms p90=3600ms
- middlegame: n=507725 mean=3653.39ms median=1500ms p90=9000ms
- endgame: n=716749 mean=2242.64ms median=900ms p90=5600ms
- Sisa jam saat melangkah: {'60s+': 559460, '20-60s': 532539, '5-20s': 245127, '<5s': 63188} (n=1400314)

## Repertoar pembukaan (8 ply pertama, top 10 per warna)
### Putih
- 269x `e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4`
- 178x `e4 c6 d4 d5 e5 Bf5 h4 h5`
- 143x `e4 c5 a3 g6 Nc3 Bg7 Bc4 Nc6`
- 111x `e4 e6 b3 d5 Bb2 dxe4 Nc3 Nf6`
- 107x `d4 Nf6 Bg5 Ne4 h4 c5 d5 Qb6`
- 103x `e4 c5 a3 g6 Nc3 Bg7 Bc4 e6`
- 101x `e4 c5 a3 Nc6 b4 cxb4 axb4 Nxb4`
- 100x `b3 e5 Bb2 Nc6 e3 Nf6 Bb5 Bd6`
- 91x `e4 c5 a3 e6 b4 cxb4 axb4 Bxb4`
- 82x `d4 Nf6 Bg5 e6 Nd2 d5 e3 Be7`
### Hitam
- 368x `e4 e6 d4 d5 Nc3 dxe4 Nxe4 Nf6`
- 263x `e4 e6 d4 d5 Nd2 dxe4 Nxe4 Nf6`
- 210x `e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6`
- 112x `e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6`
- 86x `e4 c6 d4 d5 e5 Bf5 Nf3 e6`
- 83x `e4 c6 d4 d5 Nc3 a6 Nf3 Bg4`
- 82x `e4 d5 exd5 Qxd5 Nc3 Qa5 Nf3 Nf6`
- 81x `d4 d5 c4 e5 dxe5 d4 Nf3 Nc6`
- 80x `e4 d5 exd5 Nf6 d4 Bg4 Be2 Bxe2`
- 78x `d4 d5 c4 dxc4 Nf3 Nf6 e3 Bg4`

Top ECO: A45 (2772x), A40 (2337x), A01 (2307x), A00 (2301x), A04 (1717x), B01 (1426x), B20 (1241x), B12 (1222x), D00 (1133x), B00 (1118x)

Catatan sampel: temuan dengan n<30 berkeyakinan rendah — jangan disimpulkan sebagai pola tetap.

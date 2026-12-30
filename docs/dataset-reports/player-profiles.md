# Profil Pemain Empiris — variabel human-move untuk Maia3/HumanLayer

Dihasilkan dari dataset lokal (2026-12-30T10:11:51+00:00). Agregat saja; data per-game tetap lokal/gitignored.

## Witty Alien (CM) (`witty_alien`)
- Game: 174758 | akurasi keseluruhan: 73.0649 (n=79403) | kualitas data: ok
- Capture/check/castling rate: 0.2459 / 0.1056 / 0.0225
- Prior posisi (≥30x muncul): 3698 kunci
- Beta blend empiris (fit held-out): 1.5 (n=800 posisi validasi)
- Parameter HumanLayer turunan: drop_mul=1.051, temp_mul=1.169

## Masruri (IM) (`masruri`)
- Game: 31 | akurasi keseluruhan: 40.46 (n=1) | kualitas data: low (tiny Chess.com archive)
- Capture/check/castling rate: 0.2198 / 0.0856 / 0.0218
- Prior posisi (≥2x muncul): 14 kunci
- Beta blend empiris (fit held-out): 0 (n=4 posisi validasi)
- Parameter HumanLayer turunan: drop_mul=1.01, temp_mul=1.0

## GothamChess (IM) (`gothamchess`)
- Game: 35334 | akurasi keseluruhan: 80.6796 (n=20824) | kualitas data: ok
- Capture/check/castling rate: 0.2186 / 0.0757 / 0.0192
- Prior posisi (≥30x muncul): 780 kunci
- Beta blend empiris (fit held-out): 1.0 (n=800 posisi validasi)
- Parameter HumanLayer turunan: drop_mul=1.008, temp_mul=1.093

## Sean Winshand (GM) (`seanwinshand`)
- Game: 17501 | akurasi keseluruhan: 83.1202 (n=10540) | kualitas data: ok
- Capture/check/castling rate: 0.218 / 0.094 / 0.0222
- Prior posisi (≥30x muncul): 459 kunci
- Beta blend empiris (fit held-out): 1.5 (n=800 posisi validasi)
- Parameter HumanLayer turunan: drop_mul=1.007, temp_mul=1.069


# Roadmap v2.0.0 — Saran Adaptasi dari TitanChessEngine (Bagian 2 fix.md)

Status: **ditunda ke update besar berikutnya (v2.0.0)**. Sesi perbaikan
v1.9.1 hanya mengeksekusi Bagian 1 fix.md (bug/security/privacy/license/tests)
agar arsitektur yang sudah berjalan tidak berisiko regresi. Daftar di bawah
adalah inspirasi arsitektur dari repo
[Napikha1818/TitanChessEngine](https://github.com/Napikha1818/TitanChessEngine)
untuk dievaluasi satu per satu pada v2.0.0.

## Kandidat adaptasi (evaluasi per item, bukan adopsi sekaligus)

1. **Refactor modular `content.js`** — pecah file 3.1k baris menjadi modul
   bertugas-tunggal (`state`, `board`, `drawing`, `pgn`, `widget` + CSS
   terpisah, orkestrator utama tetap `content.js`). Manfaat: perawatan &
   pengujian per modul. Risiko: tinggi (perubahan menyentuh seluruh jalur
   auto-move); wajib ada tes regresi per modul sebelum migrasi.
2. **Rendering overlay berbasis transform persentase** — highlight div
   `width/height: 12.5%` + `translate(X%,Y%)`, arrow SVG `viewBox 800x800`
   dengan glow. Manfaat: bebas hitung piksel manual, tahan resize/DPR.
   Kandidat untuk mode highlight alternatif di samping overlay SVG saat ini.
3. **Deteksi orientasi dari label koordinat** — periksa posisi elemen
   koordinat bernilai `1`/`8` terhadap rect papan (>0,75 tinggi) sebagai
   sinyal tambahan orientasi. Manfaat: ringan & akurat di endgame.
   Implementasi aman: hanya sebagai fallback bila deteksi jam/turn ambigu.
4. **Selektor papan berbasis ukuran terbesar** — **sudah diadopsi** pada
   v1.9.1 (`pickLargestBoard`: `chess-board`/`wc-chess-board` terbesar).
5. **Pre-analysis spekulatif saat giliran lawan** — selain prewarm Maia
   (sudah ada), hangatkan Stockfish (ponder/hash) dengan guard
   `!isSearching` dan budget terbatas. Manfaat: latensi langkah pertama
   lebih kecil; risiko: beban CPU/baterai — perlu throttle ketat.
6. **Dashboard mengambang bertab + tema CSS variables** — tab Engine/Info/
   Display/Eval, toolbar akses cepat, 5 tema `data-theme`. Manfaat UX;
   implementasi bertahap (tema variable dulu, tab menyusul).
7. **Tabel tier kekuatan deklaratif (ELO_CONFIG-style)** — rapikan
   if/else mode di offscreen menjadi tabel konfigurasi per mode.
   Manfaat: keterbacaan; harus mempertahankan nilai efektif saat ini persis.
8. **Engine lifecycle auto-recovery + notifikasi status** — restart worker
   terjadwal setelah crash + retry `uci` terbatas + status jelas di UI.
   Repo ini sudah punya watchdog/backoff; tambahkan hanya status UI-nya.

## Sengaja TIDAK diadopsi (sesuai fix.md)

- Blob Worker dari content script (tetap Offscreen Document — lebih
  terisolasi untuk beban Maia ONNX + Stockfish).
- Polling `setInterval` 100 ms murni menggantikan MutationObserver
  (boros CPU/baterai; observer + poller watchdog 1 dtk tetap dipakai).
- Deteksi giliran dari selektor highlight global (deteksi clock +
  move list lebih andal).
- Pola paywall/upsell UI dan `!important` berlebihan (cukup scoping ID).

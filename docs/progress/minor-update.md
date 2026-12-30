# Minor Update / Patch Review — v1.3.1

Hasil review kode setelah implementasi `update-mingguan.md` (v1.3.0). Semua referensi `file:baris` relatif terhadap root ekstensi: `/storage/emulated/0/arsip/engine catur sukses/expreriment/CSE StockFish-19 Maia-3 Anti-Engine/`.

---

## 1. Bug yang Masih Tertinggal

### Kritis / berdampak langsung

| # | Bug | Lokasi | Bukti | Dampak | Saran Fix |
|---|-----|--------|-------|--------|-----------|
| 1 | **`ReferenceError: playerColor` saat promosi** | `src/content/content.js:2128` | Di dalam `simulateMove(...)` (`:1861`) tidak ada variabel/parameter `playerColor`, tetapi blok promosi memakai `` `.promotion-piece.${playerColor}${promotionChar}` ``. | Setelah langkah promosi dipilih, selector pada baris itu melempar ReferenceError sebelum fallback `.promotion-piece` generik jalan → pion promosi tidak pernah diklik. | Ganti dengan `isFlipped ? 'b' : 'w'`, atau hilangkan `playerColor` dari selector dan langsung pakai fallback `Array.from(document.querySelectorAll('.promotion-piece')).find(...)`. Tambah test DOM. |
| 2 | **Timer auto-move tidak dibatalkan** | `src/content/content.js:1753` | `setTimeout(() => { ... simulateMove(...); checkCModeUpdate(); }, moveDelay)` tidak disimpan di variabel dan tidak di-clear di `disableSolver()`, `forceRestart()`, atau saat `highlightMove()` dipanggil lagi. | Jika moveDelay 2.5–4.5 dtk (smart timing / analysis) lalu pemain mendisable solver, reset sync, atau posisi berubah, auto-move basi tetap dieksekusi → langkah salah / double move. | Simpan `let autoMoveTimer = null`; `clearTimeout` di `disableSolver`, `forceRestart`, `highlightMove`, dan sebelum schedule baru. Di dalam callback validasi ulang: `if (!isEnabled || isGameOver()) return;` + `fenKey === lastFen` + giliran masih milik pemain. |
| 3 | **`currentTurn` bisa null dan macet** | `src/content/content.js:537-544` | `detectTurnFromDOM()` mengembalikan `null` bila gagal; `analyzeBoard()` hanya menimpa `currentTurn` jika `domTurn` truthy, lalu `if (currentTurn !== playerColor) return;`. Poller (`:318-326`) juga butuh `domTurn` truthy. | Jika deteksi jam & move-list gagal pada satu waktu (mis. transisi/animasi), `currentTurn` tetap null → board tidak pernah dianalisis sampai deteksi berhasil lagi. | Fallback: `if (domTurn) currentTurn = domTurn; else if (!currentTurn) currentTurn = playerColor;` — atau di poller abaikan syarat `domTurn === playerColor` saat `currentTurn === null`. |
| 4 | **`startBoardObserver()` retry jalan saat solver nonaktif** | `src/content/content.js:223-277` | `findBoard` dijadwalkan ulang dengan `setTimeout(findBoard, retryCount * 500)` (`:275`) tanpa cek `isEnabled`; `startBoardObserver()` juga tidak cek `isEnabled`. `TOGGLE_VISUALS` cabang `else` memanggil `analyzeBoard()` (`:90-96`) tanpa cek `isEnabled`. | Solver yang di-disable saat board belum ditemukan bisa tetap memasang observer & memanggil `analyzeBoard()` (menghidupkan kembali listener/overlay) walau `isEnabled === false`. | Tambah `if (!isEnabled) return;` di awal `findBoard` dan sebelum `startBoardObserver()` dijadwalkan; guard `isEnabled` di handler `TOGGLE_VISUALS` sebelum `analyzeBoard()`. |
| 5 | **Race `ensureOffscreenDocument()`** | `src/background/service-worker.js:10-23` | Dua `ANALYZE_BOARD` beruntun saat offscreen belum ada → dua `chrome.runtime.getContexts` sama-sama kosong → dua `chrome.offscreen.createDocument` → error "Only a single offscreen document may be created". | Request kedua gagal di `catch`, mengembalikan `{error}`; pada beberapa kasus engine tidak terinisialisasi sampai request berikutnya. | Simpan `let offscreenPromise = null;` — reuse promise yang sama; reset pada error. |
| 6 | **Timeout 8 dtk tidak membatalkan search offscreen** | `src/background/service-worker.js:4,41-45`; `src/offscreen/offscreen.js:387-391` | `resolvePending` mengembalikan `{error:'timeout'}` tetapi tidak mengirim `stop` ke offscreen; `latestStats` dan search lama tetap berjalan. | Search lambat (mis. analysis 2500ms + WASM cold start) tetap menghabiskan CPU; request berikutnya men-`stop` lalu `discardNextBestmove`, tetapi hasil bisa hilang jika timeout terjadi beruntun. | Saat timeout, kirim pesan `CANCEL_OFFSCREEN {requestId}` ke offscreen untuk `stop` + `discardNextBestmove = true`; log di debug mode. |
| 7 | **`engineWorker.onerror` tidak ditangani** | `src/offscreen/offscreen.js:194` | Hanya `engineWorker.onmessage` yang dipasang. | Jika WASM gagal dimuat (CSP, file hilang, OOM), request menggantung sampai timeout 8 dtk tanpa pesan jelas ke UI. | Tambah `engineWorker.onerror`/`onmessageerror` → kirim `ENGINE_RESPONSE` dengan `{error}` dan `requestId: activeRequestId`, lalu reset `engineWorker = null` agar `initEngine` bisa mencoba lagi. |

### Sedang / adjustment

| # | Bug | Lokasi | Bukti | Dampak | Saran Fix |
|---|-----|--------|-------|--------|-----------|
| 8 | **Perubahan Options tidak live ke content** | `src/content/content.js` (tidak ada `chrome.storage.onChanged`); `src/options/options.js` | Options menyimpan `debugMode`, `deterministicMode`, `classThresholds`, `humanGuardrail`, dll. ke storage; content hanya membaca saat load awal + pesan popup `UPDATE_ADVANCED_SETTINGS` (yang tidak mengirim semua key). | Setting yang diubah dari halaman Options baru berlaku setelah reload tab, dan `fenResultCache` tidak di-clear saat `deterministicMode`/`openingBookEnabled` berubah dari Options. | Tambah listener `chrome.storage.onChanged` di content untuk key terkait; clear `fenResultCache` saat mode/Book/akurasi berubah; samakan daftar key dengan `UPDATE_ADVANCED_SETTINGS`. |
| 9 | **Reset statistik dari Options bisa "hidup lagi"** | `src/options/options.js:67-73`; `src/content/content.js:54-56, 1049-1053, 1472-1481` | Content memegang `sessionStats` di memori dan menimpa seluruh objek ke storage setiap langkah via `persistSessionStats()`. | Setelah reset di Options, langkah berikutnya menulis salinan lama content → statistik yang sudah dihapus muncul kembali (sebagian). | Content mendengarkan `storage.onChanged` untuk `sessionStats` (update memori), atau Options mengirim pesan ke tab aktif untuk reset state memori; lebih baik: increment per-key dengan merge, bukan overwrite objek basi. |
| 10 | **PGN tidak valid (UCI, bukan SAN)** | `src/content/content.js:1055-1068`; `:1482-1484` | `buildPgnFromHistory` memetakan `item.move` apa adanya (`e2e4`) dengan `prefix = ${idx+1}.` per ply, sehingga menjadi `1. e2e4 2. e7e5`. `scoreboardHistory` tidak dipersistensi (hilang saat reload). | `Copy PGN` tidak bisa dibuka di viewer catur; nomor langkah salah (putih & hitam masing-masing dapat nomor sendiri). | Konversi UCI → SAN (dengan papan state/notasi), penomoran per pasangan (`1. e4 e5 2. Nf3 ...`), tambahkan header hasil; persist history per game di `chrome.storage.local` atau simpan FEN awal + list UCI lalu konversi saat export. |
| 11 | **`engineSkillLevel` bisa NaN** | `src/options/options.js:49` | `Math.max(0, Math.min(20, parseInt($('engineSkillLevel').value, 10) ?? 20))` — `parseInt('')` = `NaN`, `??` tidak menangkap NaN, sehingga `Math.min(20, NaN)` = `NaN` tersimpan. | Engine menerima `setoption name Skill Level value NaN`; fallback di offscreen `Number(opts.skillLevel ?? 20)` menjadi NaN → `setoption ... NaN`. | Ganti `?? 20` → `|| 20` (atau helper `parseIntOr(raw, 20)` lalu clamp). Validasi juga key numerik lain di payload save. |
| 12 | **Validasi urutan `classThresholds` tidak ada** | `src/options/options.js:41-46`; `src/offscreen/offscreen.js:78-88` | Nilai `excellent/good/inaccuracy/mistake` tidak dijamin menaik. `classifyLossClient` melakukan cek berurutan sehingga threshold tak menaik membuat kategori tidak pernah tercapai. | Klasifikasi aneh (mis. semua jadi `blunder` atau `good` tak pernah muncul). | Normalisasi saat save/load: pastikan `excellent < good < inaccuracy < mistake`; atau sort ulang di `classifyLossClient`. |
| 13 | **Engine Status popup hardcoded** | `src/popup/popup.js:115-116` | `engineStatus.textContent = "Ready (Local)"; engineStatus.style.color = "green";` tanpa cek offscreen/worker. | Menyesatkan saat offscreen belum siap/error. | Kirim status nyata dari service-worker/offscreen (mis. via `GET_ENGINE_STATUS`) atau tampilkan "Active (WASM)" hanya setelah respons pertama. |
| 14 | **`simulateMove` konteks offscreen / `isFastMode`** | `src/content/content.js:1749, 1861-2140` | Mode `gm` memakai `isFastMode = true` → `steps = 1`, `dragDuration = 30`; event tetap drag penuh, bukan click. Tidak ada `pointermove` dengan `pointerId` konsisten untuk drag. | Di beberapa tema/board, drag 30ms bisa dianggap klik atau gagal drop. | Opsional: mode gm pakai click-to-move (`pointerdown` sumber → `pointerdown` tujuan) atau tambah delay drop minimal 40ms. Perlu uji manual di beberapa tema. |
| 15 | **Slider ELO popup min 1000** | `src/popup/popup.html:148` vs `src/offscreen/offscreen.js:434` | Popup clamp 1000–3190; engine menerima 600–3190 (`HumanElo min 600`). | Tidak bisa memilih ELO 600–990. | Samakan min ke 600 (atau naikkan clamp engine jika 1000 disengaja). |
| 16 | **`Copy PGN` menampilkan "Copied!" walau clipboard gagal** | `src/content/content.js:1320-1326`; `src/popup/popup.js:208-213` | `.catch(() => {})` menelan error, teks tombol tetap diubah. | Umpan balik palsu saat izin clipboard ditolak/tidak fokus. | Tunggu promise clipboard, ubah teks hanya saat sukses (`.then()`), dan tampilkan "Gagal menyalin" saat error. |
| 17 | **`getPlayerColor` fallback geometri butuh layout** | `src/content/content.js:617-660` | Jika `orientation`/class `flipped` tidak ada, vote memakai `getBoundingClientRect()`; bila board sedang tersembunyi/animasi, semua koordinat 0 → vote bisa random. | Di SPA saat board belum tampil, warna pemain bisa salah → FEN sisi jalan salah. | Jika `boardRect.width === 0 || height === 0`, return sebelumnya/null dan tunggu retry; jangan fallback ke `'w'`. |
| 18 | **Integration test / lint belum ada** | `tests/run_tests.js` | Hanya 6 test unit ringan (regex-based); tidak ada `npm test`/`npm lint`, tidak ada test DOM untuk `highlightMove`, promosi, timer auto-move, `compareScores`, `isSimpleSacrifice`, `classifyLossClient` dengan threshold kustom. | Regresi seperti bug #1/#2 tidak tertangkap. | Tambah test untuk `compareScores` mate, `isSimpleSacrifice`, `highlightMove` (jsdom), promosi, pembatalan timer; tambah `package.json` + scripts `test`/`lint` (eslint). |

### Catatan minor / kebersihan

- `src/popup/popup.css` tidak diubah sejak v1.2 (13 Des) padahal `popup.html` bertambah slider/tombol baru — periksa apakah style slider ELO/akurasi dan tombol Options sudah rapi.
- `_locales/en` + `_locales/id` baru berisi `appName`/`appDesc`; string UI (`popup.html`, `options.html`, status message) masih campur Indonesia–Inggris; `chrome.i18n` belum dipakai di halaman.
- Komentar `// Bug #6 fix: Analysis mode ...` dsb. merujuk nomor dokumen lama — tidak masalah, tapi bisa dirapikan.
- `engineColor` dan `isWhitePiece`/`isBlackPiece` diekspor tapi tidak dipakai (dead variable/fungsi kecil).
- `scoreboardGlobalDragBound` global listener tidak pernah dilepas (hanya satu kali, oke selama halaman hidup, tapi jika content script di-reinject bisa lepas).

---

## 2. Fitur / Update Minor yang Bisa Ditambahkan

1. **i18n tuntas (EN/ID)**: pindahkan semua string UI ke `_locales/*/messages.json`, gunakan `chrome.i18n.getMessage` atau `data-i18n` di `popup.html`/`options.html`/`content.js` (status console bisa tetap EN).
2. **Live Engine Status di popup**: depth, nodes, book hit, worker ready/error; tombol "Restart Engine".
3. **Pause / Manual Takeover**: saat pemain mulai menggerakkan sendiri, batalkan timer auto-move dan tahan auto-move sampai pemain menekan Resume.
4. **PGN & history persisten**: simpan FEN awal + UCI list per game di `chrome.storage.local`; export PGN valid (SAN + header + result), tombol "Copy FEN".
5. **Undo/History mover**: log langkah dengan classification + eval per langkah (sudah ada di sessionStats; tampilkan per game di Options).
6. **Indikator "Opponent to move"** di scoreboard/tooltip agar pemain tahu kenapa tidak ada saran.
7. **Threshold & presets**: preset klasifikasi (Chess.com-like vs lichess-like) di Options; validasi urutan threshold otomatis.
8. **Test suite & lint**: `package.json`, `npm test` (node:test), `npm run lint` (eslint) + `CHANGELOG.md` v1.3.1.
9. **Debug overlay**: saat `debugMode`, tampilkan FEN, requestId, bookHit, depth, latency di console dan/atau panel kecil (sekarang hanya console sebagian).
10. **Error UX**: toast/peringatan kecil saat offscreen error, WASM gagal, atau clipboard gagal — bukan hanya `console.warn`.

---

## 3. Rencana Patch v1.3.1 (satu rilis kecil)

Urutan pengerjaan disarankan (semua bug nyata, lokal, kecil):

- [ ] #1 `playerColor` di promosi (`content.js:2128`) + test.
- [ ] #2 `autoMoveTimer` disimpan & dibatalkan + validasi FEN/giliran di callback.
- [ ] #3 fallback `currentTurn` saat `detectTurnFromDOM()` null.
- [ ] #4 guard `isEnabled` di `startBoardObserver`/`findBoard`/`TOGGLE_VISUALS`.
- [ ] #5 `offscreenPromise` di service-worker.
- [ ] #6 `CANCEL_OFFSCREEN` saat timeout.
- [ ] #7 `engineWorker.onerror` + reset worker.
- [ ] #8 `storage.onChanged` di content untuk key Options + clear cache.
- [ ] #9 sinkronisasi/reset `sessionStats` content dengan storage.
- [ ] #11 `engineSkillLevel` NaN fix (`parseIntOr`).
- [ ] #12 normalisasi urutan threshold.
- [ ] #15 samakan min ELO popup vs engine.
- [ ] #10 PGN SAN/persist (bisa masuk patch atau v1.3.2).
- [ ] #14, #16, #17 (nice-to-have; uji manual).
- [ ] #13, #18 + i18n tuntas (ikuti setelah patch inti stabil).

### Checklist verifikasi patch v1.3.1

- [ ] Auto-promote ke Queen/Rook/Bishop/Knight berhasil di chess.com (tidak ada ReferenceError di console).
- [ ] Pilih mode dengan delay besar (analysis/master) lalu disable/reset sebelum delay habis → tidak ada langkah yang terkirim.
- [ ] Simulasikan `detectTurnFromDOM` gagal (mis. board tanpa jam di DOM) → tetap menganalisis giliran pemain.
- [ ] Toggle solver OFF saat board belum ketemu → tidak ada observer/analyze yang jalan di background.
- [ ] Dua `ANALYZE_BOARD` bersamaan saat cold start → tidak ada error "single offscreen document".
- [ ] Ubah `debugMode`/`deterministicMode`/threshold di Options → langsung berlaku tanpa reload.
- [ ] Reset statistik di Options lalu main 1 langkah → statistik tidak kembali.
- [ ] `engineSkillLevel` dikosongkan → tersimpan 20, bukan NaN.
- [ ] `Copy PGN` hasilnya bisa di-parse ulang (`1. e4 e5 ...`).
- [ ] `node tests/run_tests.js` lulus; tambahan test baru juga lulus.

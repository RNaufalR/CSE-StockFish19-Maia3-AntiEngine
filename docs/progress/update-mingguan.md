# Update Mingguan — CSE StockFish-19 & Maia-3 Anti-Engine

Dokumen ini berisi daftar bug yang ditemukan (dari pembacaan kode + verifikasi langsung) dan rencana update mingguan (fitur baru, perbaikan, adjustment). Semua referensi `file:baris` relatif terhadap root ekstensi.

---

## 1. Daftar Bug

### Kritis / berdampak langsung

| # | Bug | Lokasi | Bukti | Dampak | Saran Fix |
|---|-----|--------|-------|--------|-----------|
| 1 | **Single callback race** | `src/background/service-worker.js:2, 24, 37` | Hanya satu variabel `currentResponseCallback`; tiap `ANALYZE_BOARD` menimpa callback sebelumnya. | Request beruntun (mis. mutation + poller) membuat balasan pertama hilang; `sendResponse` pertama tidak pernah dipanggil dan port menggantung. | Simpan `Map<requestId, {callback, timer}>`. Content mengirim `requestId`, offscreen mengembalikannya di `ENGINE_RESPONSE`, service-worker mencocokkan; tambah timeout (mis. 8 detik) yang membalas `{error:'timeout'}`. |
| 2 | **`disableSolver()` tidak membersihkan listener** | `src/content/content.js:139-155` vs `:329-370` | `startNewGameDetector()` membuat `setInterval(...,1000)` tanpa handle, membungkus `history.pushState`/`replaceState` tanpa restore, menambah listener `popstate`, dan membuat `newGameObserver`; `disableSolver()` tidak melepas satu pun. `enableSolver()` memanggilnya lagi tiap aktivasi. | Aktif/nonaktif solver berulang → timer, hook history, dan observer menumpuk (forceRestart berjalan berkali-kali, CPU naik, scoreboard ter-reset berulang). | Simpan handle: `urlInterval`, `newGameObserver`, referensi handler `popstate`, dan flag `historyHooked`; bersihkan di `disableSolver()` dan jangan wrap ulang bila sudah di-hook. Guard `if (urlInterval) return` di `startNewGameDetector()`. |
| 3 | **`startMoveListObserver()` retry tak berujung** | `src/content/content.js:221-245` | Jika elemen move list tak pernah muncul, `setTimeout(findMoveList, 2000)` berulang selamanya; tidak dibatalkan saat disable/restart. | Timer & observer menumpuk setelah beberapa kali enable/restart. | Simpan handle timer, batasi retry (mis. 10x), batalkan di `disableSolver()`/`forceRestart()`. |
| 4 | **`forceRestart()` hardcode `currentTurn = 'w'`** | `src/content/content.js:304` | Setelah reset board sync, giliran di-hardcode putih. FEN dikirim dengan `fenParts[1] = currentTurn` (`:501`), padahal seharusnya hasil `detectTurnFromDOM()`. | Jika deteksi giliran gagal/keterlambatan (mis. jam tidak terbaca) saat pemain hitam, engine menganalisis untuk sisi yang salah → saran bisa sangat berbeda setelah reset (jawaban dari pertanyaan reset board sync). | Jangan reset ke `'w'`; set `currentTurn = null` lalu paksa `detectTurnFromDOM()` sebelum `analyzeBoard()`, atau fallback ke `getPlayerColor()` bila tidak terdeteksi. |
| 5 | **Race `stop` → `go` di offscreen / `bestmove` basi** | `src/offscreen/offscreen.js:202, 284` | `ANALYZE_OFFSCREEN` mengirim `stop`, lalu langsung `position` + `go movetime`. Handler `bestmove` (`:118-165`) tidak memeriksa milik request mana. | `bestmove` sisa pencarian sebelumnya bisa terkirim sebagai jawaban posisi baru → saran salah/tidak sesuai FEN. | Tambah `currentRequestId` + counter; `ENGINE_RESPONSE` membawa `requestId`; abaikan `bestmove` bila id tidak cocok / setelah `stop` di-request (flag `discardNextBestmove`). |
| 6 | **Mode "Analysis (Hints Only)" tetap auto-move** | `src/content/content.js:1455-1490` | `highlightMove` menjalankan `simulateMove` kapan pun `isAutoMoveEnabled`, tanpa cek `speedMode === 'analysis'`. Popup memberi label "Hints Only". | Kontradiksi UI: pemain memilih analysis/hints, ekstensi tetap melangkah otomatis. | Tambah guard: jika `speedMode === 'analysis'` jangan auto-move (hanya panah). Atau ubah label popup bila auto-move memang diinginkan. |
| 7 | **Hook history memicu reset pada navigasi SPA apa pun** | `src/content/content.js:343-370` | `pushState`/`replaceState` global memanggil `forceRestart` untuk semua navigasi, bukan hanya game baru. `forceRestart()` juga memanggil `resetScoreboard()` (`:306`). | Scoreboard/statistik game bisa ter-reset di tengah permainan saat chess.com melakukan replaceState (mis. buka setting/menu). | Bandingkan `location.pathname` berubah hanya bila path game berubah; atau cek apakah board berganti; jangan reset scoreboard saat restart yang bukan game baru. |
| 8 | **Opening book memaksa `bestCp: 0`** | `src/offscreen/offscreen.js:205-217` | Saat book hit, respons mengirim `bestCp: 0`, `bestLoss: 0` tanpa evaluasi nyata. | Indikator eval scoreboard selalu 0.0 pada langkah pembukaan → statistik akurasi/eval tidak akurat. | Tandai `bookHit: true`; tampilkan label "Book" alih-alih 0.0, atau tetap jalankan evaluasi engine dengan jumlah kecil/opsional. |

### Sedang / adjustment

| # | Bug | Lokasi | Bukti | Dampak | Saran Fix |
|---|-----|--------|-------|--------|-----------|
| 9 | **Versi tidak sinkron** | `manifest.json:4` vs `src/popup/popup.html:128` | Manifest `"version": "1.0"`, footer popup "Version 1.2". | Membingungkan saat rilis/pelaporan bug. | Satukan versi (mis. `1.3.0`) dan tampilkan versi dibaca dari `chrome.runtime.getManifest().version`. |
| 10 | **Default `speedMode` beda antar komponen** | `src/content/content.js:19` (`'master'`), `service-worker.js:26` (`'master'`), `src/popup/popup.js` (`'human'`) | Nilai fallback tidak sama. | Saat storage kosong, popup menampilkan Human tapi engine memakai Master (delay/setting beda). | Satu sumber konstan default, mis. `'human'`, di semua tempat. |
| 11 | **`DELAY_PRESETS[savedMode]` tanpa guard** | `src/popup/popup.js:29, 73, 156` | `presets.min` diakses langsung; jika `speedMode` tersimpan/berubah ke nilai tak dikenal → `TypeError`. | Popup crash/blank pada data storage lama atau mode baru. | `const presets = DELAY_PRESETS[mode] || DELAY_PRESETS.human;` di kedua tempat. |
| 12 | **Akurasi mode Human terlalu tinggi** | `src/offscreen/offscreen.js` (`mode === 'human'`: MultiPV 3, targetAcc 87), `src/lib/stockfish/stockfish.js:280-292` | Inject inaccuracy hanya saat `isTarget88 && bestCp >= -30 && bestCp <= 250`; `guardrail` 55 membatasi kandidat loss ≤ ~0.55 pawn dari 3 kandidat. | Akurasi Chess.com/Chessigma konsisten 93–99%, bukan target 85–90%; sulit "terlihat manusia". | Naikkan `MultiPV` untuk mode human (mis. 6) atau pakai `HumanMultiPV`; lebarkan pool kandidat; buat target akurasi slider 82–94% yang diteruskan ke `HumanTargetAccuracy`; kalibrasi `guardrail` dinamis. |
| 13 | **Klasifikasi `brilliant`/`great` tak pernah muncul dari client** | `src/offscreen/offscreen.js:59-67` | `classifyLossClient` hanya mengembalikan `best/excellent/good/inaccuracy/mistake/blunder`. | Chip Brilliant/Great di scoreboard selalu 0 kecuali dari `HumanLayer`. | Tambah heuristik kurban (sacrifice) & pembanding eval sebelum/sesudah, atau tampilkan chip hanya untuk klasifikasi yang bisa dihasilkan. |
| 14 | **C-Mode tidak sinkron ke popup & bisa pilih `analysis`** | `src/content/content.js:2034-2064`; `src/popup/popup.js` tak punya `chrome.storage.onChanged` | C-Mode menulis `speedMode` ke storage; popup tidak dengar perubahan. Mode acak termasuk `analysis` (delay 3.5–5 dtk) walau auto-move aktif. | Dropdown popup basi saat dibuka; tiba-tiba lambat karena mode analysis terpilih. | Tambah listener `chrome.storage.onChanged` di popup; kecualikan `analysis` dari daftar C-Mode bila `autoMoveEnabled`. |
| 15 | **En passant selalu `-` di FEN** | `src/content/content.js:809` | FEN dikembalikan `... ${castling} - 0 1`. | Stockfish tidak tahu EP capture legal; analisis posisi EP bisa kurang tepat. | Hitung square EP dari diff move pion 2 langkah terakhir (simpan `lastMove`/grid sebelumnya) dan isi field EP. |
| 16 | **Kanan castling berbasis posisi saja** | `src/content/content.js:798-807` | Hak castling diambil dari ada/tidaknya raja & benteng di kotak awal; tidak ada pelacakan hak yang hilang setelah raja/benteng bergerak lalu kembali. | FEN bisa mengklaim castling yang tidak legal. | Lacak hak castling dari history (atau andalkan parser `diffGridToUciMove` untuk menandai raja/benteng pernah bergerak). |
| 17 | **Permission `scripting` tak terpakai** | `manifest.json:9` | Grep `chrome.scripting` di `src/` kosong. | Permission berlebih (review store/keamanan). | Hapus `"scripting"` dari `permissions`. |
| 18 | **Dead code** | `content.js:1597` (`simulateFastClick`), `:1493` (`createHighlight` kosong), `:2019-2077` (`toggleCMode`, `addCModeButton`, `removeCModeButton`), `:1963,1978,2013` (`hardReset`, `addResetButton`, `removeResetButton`); `popup.js:5` (`visualsControl`) | Tidak dipanggil di mana pun. | Memperbesar bundle, membingungkan maintenance. | Hapus setelah konfirmasi tidak ada referensi dinamis; `popup.js` `visualsControl` juga tak dipakai. |
| 19 | **Cek game-over tidak konsisten** | `content.js:1387` (`div[class*="game-over"]`) vs `:268-285` (`isGameOver` sengaja menghindari selector itu) | `highlightMove` memakai selector luas yang oleh `isGameOver` dianggap false positive. | Panah bisa disembunyikan salah saat elemen kelas mirip muncul, atau sebaliknya. | Pakai `isGameOver()` yang sama di `highlightMove`. |
| 20 | **Perhitungan eval untuk mate / bestCp** | `offscreen.js:96-103, 119-124` | `bestCp` diambil `Math.max` semua `cp`; mate diubah jadi `±(100000 - m*100)` lalu loss dihitung `bestCp - cp`. | Pada posisi mate, loss bisa ribuan → klasifikasi blunder/mistake tidak bermakna; indikator eval menampilkan 1000.0. | Simpan `mate` terpisah; tampilkan "M#"; hitung loss dengan skala terpisah untuk mate. |
| 21 | **Skor pindah langkah history dibatasi 4** | `content.js:1268-1269` | `scoreboardHistory` di-`pop` setelah 4 item. | Tidak cukup untuk export PGN/riwayat; statistik jangka panjang hilang. | Simpan history penuh per game (array), tampilkan `recentLimit` 4 untuk UI, reset hanya saat game baru. |
| 22 | **`forceRestart()` menghapus scoreboard** | `content.js:306, 990-1000` | `resetScoreboard()` dipanggil setiap reset/restart. | Tombol Reset Board Sync menghapus statistik game saat ini. | Pisahkan `restartAnalysis()` dari `newGameReset()`; tambah opsi "Reset juga statistik" di popup. |
| 23 | **Eval indicator tanpa perspektif jelas** | `content.js` (scoreboard) + `offscreen.js` | `cp` dari Stockfish relatif terhadap sisi yang jalan (pemain); ditampilkan `+` hijau untuk pemain. | Jika pemain hitam, "+1.0" berarti bagus untuk hitam, bisa disalahartikan sebagai perspektif Putih. | Beri label "dari perspektif Anda" atau konversi ke perspektif Putih dengan jelas. |

### Catatan by design (bukan bug, tapi sering dikira bug)

- **Reset board sync mengubah saran**: `forceRestart()` mengosongkan `lastFen` sehingga `analyzeBoard()` mengulang; opening book memilih langkah acak berbobot (`offscreen.js:36`), dan search dibatasi `go movetime` dengan MultiPV + lapisan human/Maia yang stokastik. Untuk posisi non-book dua run bisa memilih kandidat berbeda bila cp mirip. Ini wajar, tetapi bisa dibuat deterministik (lihat Saran).
- **Posisi book selalu 0 ms** dan aktif untuk semua mode kecuali `analysis` (`offscreen.js:205`).

---

## 2. Rencana Update Mingguan (v1.3.0 — satu rilis)

Semua bug fix, fitur, dan adjustment digabung dalam satu update. Naikkan versi di `manifest.json` ke `1.3.0`, tulis `CHANGELOG.md`, sinkronkan `manifest.json.bak`.

### A. Bugfix & stabilisasi
- [ ] Request ID + map callback di service-worker; timeout request.
- [ ] Cleanup lengkap di `disableSolver()` (`startNewGameDetector`, `startMoveListObserver`, `waitForModalClose`).
- [ ] `forceRestart()` deteksi giliran ulang (jangan hardcode `'w'`), pisahkan reset statistik opsional.
- [ ] Guard `bestmove` basi di offscreen (`requestId`).
- [ ] Guard "Hints Only" untuk mode analysis.
- [ ] Opening book: tandai `bookHit`, jangan paksa `bestCp: 0`.
- [ ] Bersihkan hook history SPA (hanya reset bila path game berubah).
- [ ] Hapus permission `scripting`; satukan default `speedMode` & versi.
- [ ] Guard `DELAY_PRESETS`; sinkronkan C-Mode live ke popup via `storage.onChanged`.
- [ ] Perbaiki cek game-over di `highlightMove` agar memakai `isGameOver()` (#19).
- [ ] Perbaiki FEN EP + hak castling.
- [ ] Perbaiki perhitungan eval mate / `bestCp` (#20).
- [ ] Hapus dead code (#18).

### B. Statistik engine & scoreboard
- [ ] Panel statistik engine: depth, nodes, nps, hashfull, waktu search, PV (3–10 baris), eval bar.
- [ ] Status "mate in N" dan konversi perspektif jelas.
- [ ] Simpan history langkah penuh per game + export/copy PGN.
- [ ] Statistik sesi: ACPL, akurasi, jumlah tiap klasifikasi, tren per game (persisten lintas game via `chrome.storage.local`).
- [ ] Perbaiki klasifikasi `brilliant`/`great` (heuristik kurban) atau sembunyikan chip yang tak terpakai.

### C. Human Mode & Maia-3
- [ ] Naikkan kualitas variasi Human: MultiPV 6 (`HumanMultiPV`), guardrail dinamis, pool kandidat lebih luas → target akurasi 85–90%.
- [ ] Slider "Target Accuracy" (82–94%) di popup → `HumanTargetAccuracy`.
- [ ] Slider ELO / personality Maia-3; ekspos `HumanGuardrail`, `HumanElo`.
- [ ] Smart Human Timing: jeda cepat di opening/recapture, sesekali 2.5–4.5 detik di posisi rumit (pakai sisa jam).
- [ ] Toggle Opening Book ON/OFF di popup.

### D. UI, i18n, kualitas
- [ ] Halaman opsi: Threads, Hash, MultiPV, Skill, Contempt, threshold klasifikasi.
- [ ] i18n `_locales/en` + `_locales/id` (UI saat ini campur Inggris–Indonesia).
- [ ] Persist riwayat statistik, tombol reset dengan konfirmasi, ekspor/impor setting.
- [ ] Determinisme reset: cache hasil per FEN (bila bukan book) atau seed opsi book/human untuk hasil konsisten.
- [ ] Debug mode: log FEN, mode, bookHit, bestmove, depth ke console untuk verifikasi.
- [ ] Test harness Node: `parseBoardToFEN`, `diffGridToUciMove`, `classifyLossClient`, book lookup, fallback `DELAY_PRESETS`; tambah lint/CI.

---

## 3. Saran Fitur Baru (ringkas, urut prioritas)

1. **Toggle Opening Book** di popup (book 0 ms vs analisis murni sejak langkah 1).
2. **Kalibrasi Human**: MultiPV 6 + slider target akurasi 82–94% agar akurasi konsisten 85–90%.
3. **Smart Human Timing**: "thinking spike" 2.5–4.5 dtk di posisi rumit; jeda cepat saat opening/recapture.
4. **Panel statistik engine**: depth, nodes, nps, PV, eval bar, mate counter.
5. **Export PGN & riwayat statistik lintas game**.
6. **Request ID + timeout** di messaging (sekaligus fix race).
7. **Halaman opsi lanjutan** untuk parameter engine.
8. **i18n** EN/ID.
9. **Determinisme reset**: cache per FEN / seed book agar saran sebelum–sesudah reset konsisten.
10. **Debug mode**: log FEN, mode, bookHit, bestmove, depth ke console untuk verifikasi.

---

## 4. Checklist Verifikasi

- [ ] Analisis posisi sama dua kali tanpa reset → saran sama (kecuali book/sengaja stokastik).
- [ ] Reset board sync saat giliran hitam → FEN side-to-move benar (`b`).
- [ ] Enable/disable solver 5x → tidak ada interval/observer ganda (`chrome://extensions` inspect).
- [ ] Dua `ANALYZE_BOARD` beruntun → kedua callback dibalas (tidak menggantung).
- [ ] Mode analysis + auto-move ON → hanya panah, tidak ada langkah otomatis.
- [ ] Book hit → UI menampilkan "Book", bukan eval 0.0.
- [ ] Popup dibuka saat C-Mode mengganti mode → dropdown ikut berubah.
- [ ] Versi di manifest dan footer popup sama.

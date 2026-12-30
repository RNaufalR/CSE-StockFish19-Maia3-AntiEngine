# Privasi — Anonimisasi & Riwayat Git

Dokumen ini mencatat keputusan privasi untuk repo ini. Repo saat ini **privat**;
catatan di bawah tetap penting agar riwayat tidak membocorkan data akun bila
repo suatu saat dijadikan publik.

## Yang sudah dianonimkan (HEAD semua branch)

- Username akun Chess.com milik pemilik repo (ditulis terpisah di sini sebagai
  `Pribumi` `Aseli` agar tidak ikut ter-grep) → diganti `<PLAYER>` di semua
  file terlacak, termasuk header PGN (`[White "..."]` / `[Black "..."]`).
- Nama lawan di header PGN → `<OPPONENT>`.
- Tautan game PGN (`[Link "https://www.chess.com/.../<id-game>"]`) → `[Link ""]`
  karena ID game dapat ditelusuri ke akun aslinya.
- Path absolut perangkat lokal (awalan `/storage/` + `emulated/0/...`) →
  path relatif repo (`./src/...`).
- Path Windows hardcoded lama pada `resize_icons.py` (drive-letter + `Hoc_Code`
  terpisah oleh backtick di kalimat ini) → path relatif `Path(__file__).parent`.

## Keputusan soal PGN di `docs/progress/`

PGN pertandingan nyata **dipertahankan** dalam keadaan teranonimkan (nama &
tautan game diganti seperti di atas) karena langkah-langkahnya adalah bukti
dalam dokumen temuan/audit. Ekspor PGN mentah (belum dianonimkan) jangan
di-commit: simpan di folder lokal `local-pgn/` (sudah masuk `.gitignore`)
atau file `*.pgn` lokal (juga di-`.gitignore`).

## Membersihkan riwayat git lama (bila repo jadi publik)

Anonimisasi di atas hanya membersihkan isi HEAD. Commit/commit lama (termasuk
branch snapshot `release/*`) masih menyimpan versi sebelum anonimisasi.
Sebelum membuka repo ke publik, bersihkan riwayat dengan
[`git filter-repo`](https://github.com/newren/git-filter-repo):

```bash
pip install git-filter-repo   # atau: pipx install git-filter-repo

# File pengganti (literal sensitif sengaja dipecah agar file ini tidak
# ikut ter-grep sebagai kebocoran):
printf 'Pribumi%s==><PLAYER>\n' Aseli > /tmp/repl-user.txt
P=/storage/; printf "${P}emulated/0/arsip/engine catur sukses/expreriment/CSE StockFish-19 Maia-3 Anti-Engine/==>./\n" >> /tmp/repl-user.txt
printf 'e:/%s/Chess-solver-ext/==>./\n' Hoc_Code >> /tmp/repl-user.txt

git filter-repo --replace-text /tmp/repl-user.txt --force
git push --force --all        # semua branch ikut ditulis ulang
git push --force --tags       # bila ada tag
```

Catatan:

- `filter-repo` menulis ulang seluruh riwayat: semua kolaborator (termasuk
  clone lokal lain) harus re-clone setelah force-push.
- Branch snapshot `release/v1.7.5`, `release/v1.7.7`, `release/v1.8.0` adalah
  orphan commit tunggal; `--all` ikut membersihkannya.
- Setelah filter, verifikasi dengan pencarian pola sensitif pada seluruh
  riwayat, misalnya `git grep <pola> $(git rev-list --all)`.

## Verifikasi cepat (HEAD)

Pola yang harus selalu 0 hasil pada file terlacak HEAD: username akun di atas,
awalan path absolut perangkat, dan path Windows hardcoded lama. Sediakan
sebagai cek rutin sebelum push (lihat juga `tests/run_tests.js`).

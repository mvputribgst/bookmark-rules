# Changelog

Semua perubahan penting pada proyek **Bookmark Rules** dicatat dalam berkas ini.

Format berkas ini mengikuti standar [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
dan proyek ini mematuhi [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.4.0] - 2026-12-15

### Added

- **release**: Automate Semantic Versioning and CHANGELOG updates (`9e140fa`)
- **extension**: Add automated MV3 extension build and release workflow (`bb73289`)
- **engine**: Support hashtag extraction from bookmark titles (`8c629b8`)
- Add dashboard analytics and rule visualization (`308b18d`)
- Add rule validation and conflict detection (`3f89488`)
- Add full-page options UI for extension management (`0113886`)
- **testing**: Add extension bundle inspector and QA tools (`5e55b76`)
- Initialize Link Sorter project (`c97626f`)

### Changed

- Update CI workflow actions and Node.js version (`49038c1`)
- Initial commit (`f129fae`)

## [1.3.0] - 2026-12-15

### Added

- Fitur simpan tab aktif langsung dari popup ekstensi (`Alt+Shift+D`) lengkap dengan pilihan tag cepat, kategori, dan pratinjau kecocokan aturan.
- Ekstraksi `#tag` otomatis dari judul bookmark (`Ctrl+D`) sambil mempertahankan referensi angka seperti `PR #482`.
- Halaman Opsi ekstensi penuh (`options.html`) untuk mengelola aturan, validasi konflik, sortir manual, dan deteksi duplikat lintas domain.
- Visualisasi grafik sortir mingguan (7 hari terakhir), graf konflik aturan, dan penganalisis folder alami menjadi usulan aturan resmi.
- Alur rilis otomatis GitHub Actions yang membangun dan memublikasikan paket ZIP ekstensi MV3 ke GitHub Release `latest`.

### Changed

- Paket ZIP ekstensi (`bookmark-rules-chrome-brave-mv3.zip`) kini membungkus seluruh berkas rapi di dalam satu folder tunggal `bookmark-rules-extension/` siap untuk **Load unpacked** di Chrome & Brave.

[Unreleased]: https://github.com/mvputribgst/bookmark-rules/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/mvputribgst/bookmark-rules/compare/v1.3.0...v1.4.0

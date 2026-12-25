---
title: Migrasi dari Zeabur
icon: zeabur
---

::: warning Cadangkan data dan segera migrasi

Menurut [pengumuman Zeabur](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), platform hosting akan ditutup pada 31 Desember 2026 dan data layanan akan dihapus. Server khusus yang disewa dapat dihapus lebih awal saat masa sewanya berakhir. Layanan pada klaster bersama ditangguhkan sejak 1 Desember dan dapat diaktifkan kembali secara manual untuk pencadangan selama masih tersedia. Segera migrasi, bukan membuat deployment baru.

:::

<!-- more -->

## Migrasikan instans Waline yang sudah ada

1. Periksa status layanan dan basis data, tanggal kedaluwarsa, dan versi Waline. Simpan cadangan di luar Zeabur (untuk MongoDB, lihat [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) dan [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); periksa koneksi untuk basis data eksternal.
2. Deploy versi Waline yang sama pada [platform lain](./) atau [server sendiri](./vps.md). Hubungkan basis data lama atau pulihkan cadangan, atur ulang variabel lingkungan dan alamat internal. Amankan cadangan dan ganti kredensial yang disimpan di Zeabur sesuai [laporan insiden keamanan](https://zeabur.com/blogs/october-2026-security-incident/). Jika kunci penandatanganan JWT diganti, pengguna harus masuk kembali.
3. Verifikasi komentar, hubungan balasan, pengguna, dan penghitung. Uji login admin, pengiriman komentar, dan notifikasi. Hentikan penulisan pada instans lama dan sinkronkan perubahan terakhir sebelum beralih.
4. Arahkan domain sendiri ke layanan baru. Jika memakai `*.zeabur.app`, perbarui `serverURL` klien dan konfigurasi callback OAuth. Hapus layanan lama hanya setelah layanan baru terverifikasi.

Lihat [panduan migrasi Zeabur](https://zeabur.com/en-US/blogs/migrate-from-zeabur) untuk informasi lebih lanjut.

---
title: Anotasi
icon: format
order: 9
---

Pembaca dapat memilih teks atau kode lalu mengeklik **Komentari bagian ini**. Anotasi juga muncul di daftar komentar artikel dan mengikuti pengaturan masuk, balasan, serta moderasi yang sama.

<!-- more -->

## Mengaktifkan anotasi

Secara bawaan, anotasi dinonaktifkan. Perbarui `@waline/client` dan inisialisasi plugin setelah kedua wadah terpasang di DOM. Arahkan `root` ke isi artikel dan `el` ke wadah komentar yang terpisah.

```js
import { init } from '@waline/client';
import { annotation } from '@waline/client/annotation';
import '@waline/client/style';

const waline = init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  annotation: annotation({
    root: '.article-content',
    exclude: ['.katex', '.mermaid'],
    images: false,
    display: 'badge',
    storage: 'auto',
  }),
});
```

| Opsi      | Nilai bawaan | Keterangan                                                                                                                                                        |
| --------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Wajib        | Selektor CSS atau `HTMLElement` untuk isi artikel.                                                                                                                |
| `exclude` | `[]`         | Selektor CSS tambahan yang perlu diabaikan. Plugin sudah mengabaikan Waline, formulir, dan skrip.                                                                 |
| `images`  | `false`      | Gunakan `true` agar pembaca dapat mengomentari gambar di luar tautan yang dapat dikenali secara unik oleh plugin.                                                 |
| `display` | `'badge'`    | Jumlah komentar termasuk balasan muncul di sudut kanan atas sorotan. Gunakan `'popover'` untuk menyembunyikan angka dan membuka diskusi dengan mengeklik sorotan. |
| `storage` | `'auto'`     | Pilih `'auto'`, `'native'`, atau `'markdown'` sesuai penjelasan di bawah.                                                                                         |

::: warning Aktifkan hanya untuk konten publik

Saat komentar dikirim, Waline menyimpan teks pilihan dan konteks di sekitarnya. Batasnya 1.000 unit kode UTF-16 untuk teks pilihan dan 32 di setiap sisi. Untuk gambar, URL lengkap dan teks alternatif (`alt`) ikut disimpan. Pembaca dapat mengakses data ini setelah komentar dipublikasikan. Gunakan `exclude` untuk mengecualikan konten pribadi dan gambar yang URL-nya memuat kredensial akses sementara.

:::

## Penyimpanan dan pembaruan

Perbarui server untuk menggunakan penyimpanan bawaan. Waline menyimpan penanda lokasi di kolom `anchor` pada komentar induk. Klien memuat penanda berdasarkan jalur artikel secara bertahap per halaman. Sorotan muncul sebelum pembaca mencapai halaman komentar terkait. Saat sorotan dibuka, `GET /api/comment?path=/article&ids=101,102,103` mengambil komentar induk yang belum dimuat beserta balasan yang terlihat, maksimal 100 ID per permintaan.

- **MySQL, TiDB, PostgreSQL, dan SQLite** sudah menyertakan kolom ini dalam skrip inisialisasi baru. Jika kolom belum ada di basis data lama, sesuaikan awalan nama tabel lalu jalankan `ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;` satu kali.
- **Cloudflare D1** memerlukan migrasi yang tertunda di `@waline/worker/migrations`, termasuk `0003_comment_anchor.sql`. Terapkan dengan Wrangler.
- **MongoDB, CloudBase, LeanCloud, dan GitHub CSV** hanya memerlukan pembaruan server.

`'native'` memerlukan API penanda lokasi. Mode `'auto'` mencoba penyimpanan bawaan terlebih dahulu dan hanya beralih ke Markdown jika server lama berhasil mengembalikan daftar komentar biasa. Kesalahan jaringan atau basis data tidak memicu peralihan.

Jika server lama menolak permintaan penanda lokasi, atur `storage` ke `'markdown'`. Mode ini menyisipkan penanda dalam tautan kutipan Markdown di awal komentar dan memuat semua komentar artikel yang terlihat, halaman demi halaman. Artikel dengan banyak komentar dapat memerlukan banyak permintaan. Pembaruan server tidak mengonversi kutipan lama. Tetap gunakan `'markdown'` untuk menemukan semua sorotan lama.

## Membaca dan mengelola diskusi

Klik sorotan atau angka di sudutnya untuk melihat semua diskusi pada bagian tersebut. Gunakan kotak di bagian atas panel untuk memulai diskusi tanpa memilih ulang teks. Klik **Balas** untuk menanggapi komentar tertentu. Anda dapat menulis di panel dan bagian komentar utama secara bersamaan. Masing-masing menyimpan draf sendiri.

Saat panel terbuka, pilih bagian lain lalu klik **Komentari bagian ini** untuk beralih dan melihat diskusi yang sudah ada di sana.

Gunakan tab untuk beralih di antara bagian yang tumpang tindih. Di ponsel, panel terbuka di bagian bawah layar. Salin **Tautan ke diskusi** untuk membagikan URL berakhiran `#waline-annotation-<objectId>`.

Setelah artikel disunting, plugin mencari lokasi baru menggunakan teks asli dan konteksnya. Jika lokasi tidak dapat dipastikan, kutipan tetap ada di daftar komentar. Untuk penyimpanan bawaan, penulis komentar atau administrator yang sudah masuk dapat membuka diskusi, mengeklik **Tautkan ulang**, memilih lokasi baru, lalu mengonfirmasi.

## Aplikasi satu halaman

Setelah artikel baru terpasang di DOM, panggil `waline?.update({ path: window.location.pathname })`. Jika elemen DOM yang diberikan sebagai `root` telah diganti, sertakan konfigurasi `annotation` yang mengarah ke elemen baru dalam pemanggilan yang sama. Saat komponen dilepas, panggil `waline?.destroy()` untuk menghapus sorotan dan pendengar peristiwa.

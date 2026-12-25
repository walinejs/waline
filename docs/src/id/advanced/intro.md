---
title: Pengantar
icon: intro
order: 1
---

::: info Waline

Sistem komentar sederhana dengan dukungan backend yang di-fork dari [Valine](https://valine.js.org).

:::

<!-- more -->

## Fitur

- Cepat
- **Benar-benar** Aman
- Dukungan sintaks markdown lengkap
- Sederhana dan ringan
- Deploy gratis!
- Dukungan berbagai metode deploy dan layanan penyimpanan

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Client**                                      | **Server**                                                          | **Database**                                           |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | self host                                                           |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

Paket resmi `@waline/worker` mendukung Cloudflare Workers dengan adaptor penyimpanan Cloudflare D1 bawaan. Runtime Web lainnya dapat menggunakan adaptor `models` khusus untuk penyimpanan persisten.

[Migrasi dari Zeabur](../guide/deploy/zeabur.md)

## Daftar Todo

- [x] Notifikasi Email
- [x] Notifikasi Wechat
- [x] Notifikasi Telegram
- [x] Akismet
- [x] i18n
- [x] Bahasa kustom
- [x] Tampilan halaman
- [x] Reaksi artikel
- [x] Dukungan login
- [x] Label pengguna
- [x] Manajemen komentar
- [x] Dukungan hapus komentar
- [x] Dukungan database lebih banyak
- [x] Batasi frekuensi komentar yang diposting oleh IP
- [x] Pembatasan kata kunci komentar
- [x] Daftar blokir IP
- [x] Pemeriksaan konten duplikat
- [x] Dukungan deploy CloudBase
- [x] Login akun sosial
- [x] Komentar Sticky
- [x] Suka Komentar
- [ ] Dukungan deploy AWS, GCP, Azure

Kami **benar-benar** menyambut Anda untuk berkontribusi pada waline!

---
title: Penerapan di Cloudflare Workers
icon: deploy
---

Gunakan tombol di bawah untuk menerapkan Waline di Cloudflare. Anda tidak perlu menjalankan perintah di komputer.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Masuk ke Cloudflare, hubungkan GitHub, lalu ikuti petunjuk untuk membuat repositori dan Worker. Cloudflare akan membuat dan mengikat basis data D1 ke Worker.
2. Di halaman penerapan, isi `JWT_TOKEN` dengan nilai rahasia acak yang panjangnya minimal 32 karakter. Biarkan perintah penerapan bawaan, lalu mulai penerapan. Jika kolomnya tidak muncul, setelah penerapan tambahkan nilainya sebagai **Secret** di **Settings → Variables and Secrets** milik Worker.
3. Buka `/ui/` di alamat Worker dan daftarkan akun administrator sebelum membagikan alamat tersebut. Isi `serverURL` di [klien Waline](../get-started/client.md) dengan URL dasar Worker, tanpa `/ui/`.

---
title: API
icon: api
---

## Pembaruan ke Server 3 dan Client 4

Perbarui Server atau Worker bersama Core, API, Client, dan Admin. Respons hanya mengembalikan `id`. Ganti `objectId` dengan `id` di opsi SDK, plugin, hook, webhook, dan model khusus. Pertahankan nilai asli berupa string atau angka. Pengenal diskusi dan `site_id` tetap terpisah.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

Perubahan nama ini tidak memerlukan perubahan basis data. `pid`, `rid`, dan `user_id` tetap sama. Token masuk dan tautan komentar serta anotasi tetap berlaku. Cadangan baru menggunakan `id`. Impor juga menerima `objectId` dari cadangan lama dan menolak nilai yang bertentangan.

Jalur API harus diawali dengan `/api/`. Dasbor tetap tersedia di `/ui`. Periksa `errno` sebelum membaca `data`. Pada komentar, `time` berisi stempel waktu Unix dalam milidetik. Untuk balasan, kirim `pid` dan `rid` tanpa `at`. [Contoh migrasi (bahasa Inggris)](/en/reference/server/api.md#migrate-http-requests)

## Komentar

### Daftar Komentar

Mendapatkan daftar komentar untuk artikel

```http
GET /api/comment
```

**Parameter**:

| Parameter | Tipe   | Deskripsi                                                                                                                                                                                                     |
| --------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | ID artikel untuk komentar                                                                                                                                                                                     |
| page      | number | Halaman komentar                                                                                                                                                                                              |
| pageSize  | number | Ukuran halaman daftar komentar                                                                                                                                                                                |
| sortBy    | string | Tipe pengurutan daftar komentar, default urutan menurun berdasarkan waktu buat, Anda juga dapat mengurutkan secara menaik berdasarkan create_time, atau mengurutkan secara menurun berdasarkan like komentar. |

### Jumlah Komentar

Mendapatkan jumlah komentar untuk artikel

```http
GET /api/comment?type=count
```

**Parameter**:

| Parameter | Tipe   | Deskripsi                                                                  |
| --------- | ------ | -------------------------------------------------------------------------- |
| url       | string | ID artikel untuk komentar, mengembalikan jumlah komentar situs jika kosong |

### Komentar Terbaru

Mendapatkan komentar terbaru

```http
GET /api/comment?type=recent
```

**Parameter**:

| Parameter | Tipe   | Deskripsi                         |
| --------- | ------ | --------------------------------- |
| count     | number | jumlah komentar yang dikembalikan |

### Kirim komentar

```http
POST /api/comment
```

**Parameter**:

| Parameter | Tipe            | Deskripsi                      |
| --------- | --------------- | ------------------------------ |
| comment   | string          | isi komentar                   |
| link      | string          | situs komentator               |
| mail      | string          | email komentator               |
| nick      | string          | nama panggilan komentator      |
| pid       | string / number | ID komentar yang dibalas       |
| rid       | string / number | ID komentar root yang dimiliki |
| ua        | string          | user agent komentator          |
| url       | string          | ID artikel untuk komentar      |

## Statistik pembacaan

### Mendapatkan statistik pembacaan

Mendapatkan jumlah pembacaan yang sesuai untuk satu artikel atau beberapa artikel.

```http
GET /api/thread?type=time
```

**Parameter**:

| Parameter | Tipe   | Deskripsi                                                             |
| --------- | ------ | --------------------------------------------------------------------- |
| path      | string | ID artikel untuk komentar, beberapa ID harus digabungkan dengan koma. |

### Memperbarui statistik pembacaan

Memperbarui jumlah pembacaan sebuah artikel.

```http
POST /api/thread?type=time
```

**Parameter**:

| Parameter | Tipe   | Deskripsi                 |
| --------- | ------ | ------------------------- |
| path      | string | ID artikel untuk komentar |

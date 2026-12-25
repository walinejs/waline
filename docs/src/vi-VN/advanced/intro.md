---
title: Giới thiệu
icon: intro
order: 1
---

::: info Waline

Một hệ thống bình luận đơn giản có hỗ trợ backend, được fork từ [Valine](https://valine.js.org).

:::

<!-- more -->

## Tính năng

- Nhanh
- **Thực sự** an toàn
- Hỗ trợ đầy đủ cú pháp markdown
- Đơn giản và nhẹ
- Triển khai miễn phí!
- Hỗ trợ nhiều dịch vụ triển khai và lưu trữ

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Ứng dụng khách**                              | **Máy chủ**                                                         | **Cơ sở dữ liệu**                                      |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | tự vận hành                                                         |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

Gói chính thức `@waline/worker` hỗ trợ Cloudflare Workers với bộ điều hợp lưu trữ Cloudflare D1 tích hợp. Các môi trường Web Runtime khác có thể sử dụng bộ điều hợp `models` tùy chỉnh để lưu trữ lâu dài.

[Di chuyển khỏi Zeabur](../guide/deploy/zeabur.md)

## Danh sách công việc

- [x] Thông báo email
- [x] Thông báo WeChat
- [x] Thông báo Telegram
- [x] Akismet
- [x] i18n
- [x] Ngôn ngữ tùy chỉnh
- [x] Lượt xem trang
- [x] Cảm xúc bài viết
- [x] Hỗ trợ đăng nhập
- [x] Nhãn người dùng
- [x] Quản lý bình luận
- [x] Hỗ trợ xóa bình luận
- [x] Hỗ trợ thêm cơ sở dữ liệu
- [x] Giới hạn tần suất bình luận theo IP
- [x] Hạn chế từ khóa trong bình luận
- [x] Danh sách IP bị chặn
- [x] Kiểm tra nội dung trùng lặp
- [x] Hỗ trợ triển khai trên CloudBase
- [x] Đăng nhập bằng tài khoản mạng xã hội
- [x] Ghim bình luận
- [x] Thích bình luận
- [ ] Hỗ trợ triển khai trên AWS, GCP, Azure

Chúng tôi **thực sự** hoan nghênh bạn đóng góp cho waline!

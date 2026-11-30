---
title: Triển khai trên Cloudflare Workers
icon: deploy
---

Dùng nút bên dưới để triển khai Waline trên Cloudflare. Bạn không cần chạy lệnh trên máy của mình.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Đăng nhập vào Cloudflare, kết nối GitHub và làm theo hướng dẫn để tạo kho mã nguồn và Worker. Cloudflare sẽ tạo và liên kết cơ sở dữ liệu D1.
2. Trên trang triển khai, đặt `JWT_TOKEN` thành một giá trị bí mật ngẫu nhiên có ít nhất 32 ký tự. Giữ nguyên lệnh triển khai mặc định rồi bắt đầu triển khai. Nếu không có ô nhập, sau khi triển khai hãy thêm giá trị dưới dạng **Secret** trong **Settings → Variables and Secrets** của Worker.
3. Mở `/ui/` tại địa chỉ Worker và đăng ký tài khoản quản trị trước khi chia sẻ địa chỉ. Đặt `serverURL` của [ứng dụng khách Waline](../get-started/client.md) thành URL gốc của Worker, không kèm `/ui/`.

---
title: Di chuyển khỏi Zeabur
icon: zeabur
---

::: warning Sao lưu và di chuyển càng sớm càng tốt

Theo [thông báo của Zeabur](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), nền tảng lưu trữ sẽ ngừng hoạt động vào ngày 31 tháng 12 năm 2026 và dữ liệu dịch vụ sẽ bị xóa. Máy chủ chuyên dụng thuê có thể bị xóa sớm hơn khi hết hạn. Các dịch vụ trên cụm dùng chung bị tạm dừng từ ngày 1 tháng 12 và có thể được khởi động lại thủ công để sao lưu khi còn khả dụng. Hãy di chuyển ngay thay vì triển khai mới.

:::

<!-- more -->

## Di chuyển phiên bản Waline hiện có

1. Kiểm tra trạng thái dịch vụ và cơ sở dữ liệu, ngày hết hạn và phiên bản Waline. Lưu bản sao lưu bên ngoài Zeabur (với MongoDB, xem [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) và [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); kiểm tra kết nối tới cơ sở dữ liệu bên ngoài.
2. Triển khai cùng phiên bản Waline trên [nền tảng khác](./) hoặc [máy chủ riêng](./vps.md). Kết nối cơ sở dữ liệu hiện có hoặc khôi phục bản sao lưu, cấu hình lại biến môi trường và địa chỉ nội bộ. Bảo vệ bản sao lưu và thay thông tin xác thực đã lưu trên Zeabur theo [báo cáo sự cố bảo mật](https://zeabur.com/blogs/october-2026-security-incident/). Thay khóa ký JWT sẽ yêu cầu người dùng đăng nhập lại.
3. Kiểm tra bình luận cũ, quan hệ trả lời, người dùng và bộ đếm. Thử đăng nhập quản trị, gửi bình luận và thông báo. Dừng ghi vào phiên bản cũ và đồng bộ các thay đổi cuối cùng trước khi chuyển đổi.
4. Trỏ tên miền riêng tới dịch vụ mới. Nếu dùng `*.zeabur.app`, cập nhật `serverURL` của máy khách và cấu hình callback OAuth. Chỉ xóa dịch vụ cũ sau khi xác minh dịch vụ mới.

Xem [hướng dẫn di chuyển của Zeabur](https://zeabur.com/en-US/blogs/migrate-from-zeabur) để biết thêm chi tiết.

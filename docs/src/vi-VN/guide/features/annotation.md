---
title: Bình luận về đoạn văn đã chọn
icon: format
order: 9
---

Người đọc có thể chọn văn bản hoặc mã rồi nhấn **Bình luận về phần đã chọn**. Bình luận cũng xuất hiện trong danh sách bình luận của bài viết và dùng chung các thiết lập đăng nhập, trả lời và kiểm duyệt.

<!-- more -->

## Bật tính năng

Tính năng này mặc định bị tắt. Hãy cập nhật `@waline/client` và khởi tạo plugin sau khi cả hai vùng chứa đã được gắn vào DOM. Đặt `root` trỏ đến nội dung bài viết và `el` trỏ đến một vùng chứa bình luận riêng.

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

| Tùy chọn  | Mặc định  | Mô tả                                                                                                                                                      |
| --------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Bắt buộc  | Bộ chọn CSS hoặc `HTMLElement` của phần nội dung bài viết.                                                                                                 |
| `exclude` | `[]`      | Các bộ chọn CSS bổ sung cần bỏ qua. Plugin đã bỏ qua Waline, biểu mẫu và tập lệnh.                                                                         |
| `images`  | `false`   | Đặt thành `true` để cho phép bình luận về những hình ảnh nằm ngoài liên kết mà plugin có thể xác định duy nhất.                                            |
| `display` | `'badge'` | Hiển thị số bình luận, kể cả phản hồi, ở góc trên bên phải đoạn được tô sáng. Dùng `'popover'` để ẩn số đếm và nhấn vào đoạn được tô sáng để mở thảo luận. |
| `storage` | `'auto'`  | Chọn `'auto'`, `'native'` hoặc `'markdown'` theo hướng dẫn bên dưới.                                                                                       |

::: warning Chỉ bật cho nội dung công khai

Khi gửi bình luận, Waline lưu phần được chọn và văn bản xung quanh. Giới hạn tính theo đơn vị mã UTF-16 là 1.000 cho phần được chọn và 32 cho mỗi bên. Với hình ảnh, Waline lưu URL đầy đủ và văn bản thay thế (`alt`). Người đọc có thể xem dữ liệu này khi bình luận được công khai. Dùng `exclude` để loại trừ nội dung riêng tư và hình ảnh có URL chứa thông tin xác thực tạm thời.

:::

## Lưu trữ và nâng cấp

Nâng cấp máy chủ để sử dụng cơ chế lưu trữ tích hợp. Waline lưu điểm neo trong trường `anchor` của bình luận gốc. Máy khách tải các điểm neo theo từng trang dựa trên đường dẫn bài viết. Nhờ đó, người đọc thấy các đoạn được tô sáng trước khi chuyển đến trang bình luận tương ứng. Khi mở một đoạn, `GET /api/comment?path=/article&ids=101,102,103` tải các bình luận gốc còn thiếu và những phản hồi có thể xem được, tối đa 100 ID mỗi yêu cầu.

- **MySQL, TiDB, PostgreSQL và SQLite** đã có cột này trong các tệp khởi tạo mới. Nếu cơ sở dữ liệu hiện có thiếu cột này, hãy chỉnh tiền tố bảng rồi chạy `ALTER TABLE wl_comment ADD COLUMN anchor TEXT;` một lần.
- **Cloudflare D1** cần áp dụng các bản di chuyển còn chờ trong `@waline/worker/migrations`, bao gồm `0003_comment_anchor.sql`, bằng Wrangler.
- **MongoDB, CloudBase, LeanCloud và GitHub CSV** chỉ cần nâng cấp máy chủ.

`'native'` yêu cầu API điểm neo. Chế độ `'auto'` thử cơ chế lưu trữ tích hợp trước và chỉ chuyển sang Markdown khi máy chủ cũ trả về thành công một danh sách bình luận thông thường. Lỗi mạng hoặc cơ sở dữ liệu không làm thay đổi chế độ.

Nếu máy chủ cũ từ chối yêu cầu lấy điểm neo, hãy đặt `storage` thành `'markdown'`. Chế độ này nhúng điểm neo vào liên kết trong trích dẫn Markdown ở đầu bình luận và tải theo từng trang tất cả bình luận có thể xem được của bài viết. Bài viết có nhiều bình luận sẽ cần nhiều yêu cầu hơn. Nâng cấp máy chủ không chuyển đổi các trích dẫn cũ. Hãy tiếp tục dùng `'markdown'` để tìm tất cả các đoạn từng được tô sáng.

## Đọc và quản lý thảo luận

Nhấn vào đoạn được tô sáng hoặc số bình luận để xem tất cả thảo luận về đoạn đó. Dùng ô ở đầu bảng để mở thảo luận mới mà không cần chọn lại văn bản. Nhấn **Trả lời** để tham gia một chuỗi bình luận. Bạn có thể viết đồng thời trong bảng và phần bình luận chính. Mỗi nơi giữ một bản nháp riêng.

Khi bảng đang mở, hãy chọn đoạn khác và nhấn **Bình luận về phần đã chọn** để chuyển sang đoạn đó và xem các thảo luận hiện có.

Dùng các thẻ để chuyển giữa những đoạn trùng nhau một phần. Trên thiết bị di động, bảng mở ở cuối màn hình. Sao chép **Liên kết đến cuộc thảo luận** để chia sẻ URL kết thúc bằng `#waline-annotation-<objectId>`.

Sau khi bài viết thay đổi, plugin tìm lại vị trí dựa vào văn bản gốc và ngữ cảnh. Nếu không xác định được vị trí, trích dẫn vẫn còn trong danh sách bình luận. Với cơ chế lưu trữ tích hợp, tác giả bình luận hoặc quản trị viên đã đăng nhập có thể mở thảo luận, chọn **Liên kết lại**, chọn vị trí mới rồi xác nhận.

## Ứng dụng một trang

Sau khi bài viết mới được gắn vào DOM, gọi `waline?.update({ path: window.location.pathname })`. Nếu phần tử DOM truyền vào `root` đã bị thay thế, hãy truyền cấu hình `annotation` trỏ đến phần tử mới trong cùng lần gọi. Khi gỡ thành phần, gọi `waline?.destroy()` để xóa các phần tô sáng và trình lắng nghe sự kiện.

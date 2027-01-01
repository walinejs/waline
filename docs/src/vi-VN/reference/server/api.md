---
title: API
icon: api
---

## Nâng cấp lên Server 3 và Client 4

Hãy nâng cấp Server hoặc Worker cùng với Core, API, Client và Admin. Phản hồi chỉ trả về `id`. Đổi `objectId` thành `id` trong tùy chọn SDK, plugin, hook, webhook và mô hình tùy chỉnh. Giữ nguyên giá trị chuỗi hoặc số ban đầu. Mã định danh cuộc thảo luận và `site_id` là các giá trị độc lập.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

Việc đổi tên này không yêu cầu sửa cơ sở dữ liệu. Các trường `pid`, `rid` và `user_id` không thay đổi. Mã đăng nhập và liên kết tới bình luận và chú thích vẫn có hiệu lực. Bản sao lưu mới dùng `id`. Khi nhập bản sao lưu cũ, hệ thống cũng chấp nhận `objectId` và từ chối nếu hai giá trị mâu thuẫn.

Đường dẫn API phải bắt đầu bằng `/api/`. Trang quản trị vẫn ở `/ui`. Hãy kiểm tra `errno` trước khi đọc `data`. Trong bình luận, `time` là dấu thời gian Unix tính bằng mili giây. Khi trả lời, hãy gửi `pid` và `rid`, bỏ qua `at`. [Ví dụ chuyển đổi (tiếng Anh)](/en/reference/server/api.md#migrate-http-requests)

## Bình luận

### Danh sách bình luận

Lấy danh sách bình luận của bài viết

```http
GET /api/comment
```

**Tham số**:

| Tham số  | Kiểu   | Mô tả                                                                                                                                                                           |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path     | string | ID bài viết để bình luận                                                                                                                                                        |
| page     | number | Trang bình luận                                                                                                                                                                 |
| pageSize | number | Số bình luận trên mỗi trang của danh sách                                                                                                                                       |
| sortBy   | string | Kiểu sắp xếp cho danh sách bình luận, mặc định sắp xếp giảm dần theo thời gian tạo; bạn cũng có thể sắp xếp tăng dần theo create_time, hoặc giảm dần theo lượt thích bình luận. |

### Số lượng bình luận

Lấy số lượng bình luận của bài viết

```http
GET /api/comment?type=count
```

**Tham số**:

| Tham số | Kiểu   | Mô tả                                                                        |
| ------- | ------ | ---------------------------------------------------------------------------- |
| url     | string | ID bài viết để bình luận, nếu để trống sẽ trả về tổng số bình luận của trang |

### Bình luận gần đây

Lấy các bình luận gần đây

```http
GET /api/comment?type=recent
```

**Tham số**:

| Tham số | Kiểu   | Mô tả                     |
| ------- | ------ | ------------------------- |
| count   | number | Số lượng bình luận trả về |

### Gửi bình luận

```http
POST /api/comment
```

**Tham số**:

| Tham số | Kiểu            | Mô tả                                       |
| ------- | --------------- | ------------------------------------------- |
| comment | string          | Nội dung bình luận                          |
| link    | string          | Trang web của người bình luận               |
| mail    | string          | Email của người bình luận                   |
| nick    | string          | Biệt danh của người bình luận               |
| pid     | string / number | ID của bình luận được trả lời               |
| rid     | string / number | ID của bình luận gốc mà bình luận này thuộc |
| ua      | string          | User agent của người bình luận              |
| url     | string          | ID bài viết để bình luận                    |

## Thống kê lượt đọc

### Lấy thống kê lượt đọc

Lấy số lượt đọc tương ứng của một hoặc nhiều bài viết.

```http
GET /api/thread?type=time
```

**Tham số**:

| Tham số | Kiểu   | Mô tả                                                                   |
| ------- | ------ | ----------------------------------------------------------------------- |
| path    | string | ID bài viết để bình luận, nhiều ID cần được nối với nhau bằng dấu phẩy. |

### Cập nhật thống kê lượt đọc

Cập nhật số lượt đọc của một bài viết.

```http
POST /api/thread?type=time
```

**Tham số**:

| Tham số | Kiểu   | Mô tả                    |
| ------- | ------ | ------------------------ |
| path    | string | ID bài viết để bình luận |

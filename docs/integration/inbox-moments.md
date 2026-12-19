# Notes và Instants trong hộp thư

## Đưa tính năng vào sử dụng

Chạy các migration còn thiếu theo thứ tự. Kho kiếm dùng `20261219100000_forge_armory.sql`. Notes và Instants dùng `20261219110000_inbox_moments.sql` sau các migration Social, chat riêng và thông báo. Cần build lại ứng dụng native có Expo Audio, Blur, Camera, Image và Image Manipulator. Trong trình duyệt, camera cần HTTPS hoặc localhost và quyền sử dụng camera.

## Nguồn nhạc

Papyrus có sẵn ba đoạn nhạc ngắn trong `assets/notes`. Người dùng có thể dán đường dẫn bài hát Spotify trong **Thư viện nhạc**. Ứng dụng chỉ lưu mã bài hát và mở bài qua Spotify. Tìm theo tên bài hoặc nghệ sĩ dùng danh mục `public.note_music` của Papyrus.

Để bổ sung bài phát ngay trong Note, dùng bản thu tự sản xuất hoặc xin quyền sử dụng đoạn nhạc cho tính năng chia sẻ trong ứng dụng. Lưu hồ sơ bản quyền riêng. Chỉ thêm vào danh mục các đoạn được phép phát cho toàn bộ tài khoản thuộc phạm vi ứng dụng. Danh mục hiện chưa lọc theo quốc gia.

1. Trong Supabase Dashboard, tạo một dòng trong `public.note_music` với `title`, `artist` và `active = false`. Đặt `available_until` theo thời hạn được phép phát. Sao chép UUID ở cột `id`.
2. Tải đoạn nghe thử MP3 tối đa 2 MiB, MIME `audio/mpeg`, lên thư mục gốc bucket riêng `note-music`. Đặt tên tệp bằng UUID vừa lấy, thêm đuôi `.mp3`.
3. Chuyển `active` thành `true`. Mở lại **Thư viện nhạc** và tìm tên bài để kiểm tra. Danh sách lấy tối đa 12 kết quả mới nhất mỗi lần tìm. Có thể nhập thêm từ khóa để thu hẹp kết quả.
4. Tắt `active` để ngừng cấp đường dẫn mới. URL đã cấp có hiệu lực tối đa 120 giây kể từ lúc tạo. Tính thêm khoảng này khi thiết lập hạn phát. Dùng UUID mới khi thay đổi bản thu.

Không đưa khóa quản trị vào ứng dụng. Quyền tải tệp lên bucket và chỉnh danh mục thuộc về quản trị phía máy chủ.

## Quyền riêng tư

- Mỗi tài khoản có một Note đang hiển thị. Chỉnh sửa giữ nguyên thời hạn 24 giờ. Note hết hạn bị ẩn ở máy chủ và được thay thế khi đăng Note mới.
- Danh sách người nhận dựa trên lời mời kết bạn đã được chấp thuận tại thời điểm chia sẻ. Người được thêm vào Bạn thân sau đó không tự nhận lại ảnh cũ. Bỏ bạn thân, hủy kết bạn hoặc chặn sẽ thu hồi quyền xem tương ứng.
- Ảnh được mã hóa lại thành JPEG tối đa 2 MiB, lưu trong schema riêng của Postgres. Theo dõi dung lượng cơ sở dữ liệu và bản sao lưu theo lượng ảnh. Sau 24 giờ chỉ người đăng có thể xem trong kho và xóa ảnh. Người nhận ảnh một lần không nhận thumbnail. Lượt mở được tính khi máy chủ cấp dữ liệu, kể cả khi mạng bị ngắt sau đó. Tính năng này không ngăn chụp màn hình.
- Cảm xúc gửi vào chat là tin nhắn. Đổi hoặc gỡ cảm xúc trên Note không thu hồi tin đã gửi. Tin nhắn vẫn tồn tại sau khi nội dung hết hạn.
- Bốn GIF đi kèm hoạt động độc lập. Tìm kiếm bên ngoài dùng dịch vụ GIPHY chung của dự án và cấu hình `EXPO_PUBLIC_GIPHY_API_KEY`. Tìm kiếm gửi từ khóa tới GIPHY. GIF bên ngoài được tải từ máy chủ GIPHY khi hiển thị.

## Kiểm tra ở local

Chạy `supabase/tests/inbox_moments.sql` trên cơ sở dữ liệu thử nghiệm đã áp dụng các migration. Chạy `node scripts/test-inbox-moments-local.mjs` để kiểm tra Realtime, hai yêu cầu mở đồng thời, phát MP3 và ngừng cấp quyền phát. Script chỉ kết nối API Supabase ở 127.0.0.1.

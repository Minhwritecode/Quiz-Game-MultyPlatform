# Nghiệm thu Papyrus trên hai thiết bị

**Chưa thực thi.** Đây là kịch bản tích hợp thủ công cho QA, độc lập với các flow Maestro hiện có.

## Chuẩn bị

- Dùng dự án staging cô lập có schema đã đối chiếu với báo cáo đợt 2, Realtime và bucket chat riêng tư. Vô hiệu hóa gửi push ra ngoài, dùng bộ nhận giả. Dừng ngay nếu cấu hình trỏ tới production.
- Hai thiết bị hoặc trình giả lập D1, D2 chạy cùng bản client. Chuẩn bị sẵn tài khoản thử A, B, C không có quan hệ, thêm guest và một moderator thử. A và B có tên hiển thị khác nhau. Không dùng thông tin cá nhân. Giữ cache giữa các bước đổi tài khoản.
- A có bộ trắc nghiệm riêng QA-2 gồm “2 + 2?” với lựa chọn [3,4] và “3 + 2?” với [5,6]. Chỉ số đúng lần lượt 1 và 0. Đặt 45 giây mỗi câu, tối đa 2 người. Dùng ảnh PNG nhỏ không chứa metadata cá nhân, clip thử 5 giây và một tệp vượt 50 MB.
- Mỗi lượt đặt mã riêng QA-<lượt> trong nội dung. Ghi build, thiết bị, múi giờ, mạng, mã lượt, kết quả thực tế và bằng chứng đã che dữ liệu. Không thu token, URL ký hay nội dung riêng. Đặt lại quan hệ bằng fixture staging trước mỗi luồng độc lập.

## Các bước và điều kiện đạt

1. [ ] **Danh tính.** D1 đăng nhập A, sửa tên, xem hồ sơ, mở tin riêng A–C và soạn nháp. Làm chậm mạng trong lúc tải lại, đăng xuất rồi vào B. Khôi phục mạng. B không thấy tin, nháp, thông báo, story chỉ A xem hay quyền quản trị của A. Trở lại A kiểm tra cache đúng chủ. Lặp với guest và phiên hết hạn.
2. [ ] **Feed.** A đăng bài công khai, sửa tiêu đề, B tìm tên A không dấu, thả cảm xúc và bình luận. A cũng thả cảm xúc khi B tải lại. Kéo làm mới, kiểm tra một bài đúng phiên bản, hai tác giả phản ứng, một bình luận. Chặn mạng lúc lưu chỉnh sửa để kiểm tra rollback. A xóa, B mở deep link cũ phải không thấy nội dung.
3. [ ] **Story.** A đăng chữ, ảnh và video. B xem lại hai lần, chuyển nền rồi mở lại. Kiểm tra tiến độ, âm thanh dừng, một viewer, đổi và gỡ reaction. B trả lời một lần, A kiểm tra đúng hội thoại. Xóa hoặc cho hết hạn khi B còn mở, kiểm tra không còn xem hay trả lời được.
4. [ ] **Chat.** A và B cùng mở chat trực tiếp, gửi một tin từ A khi B offline. B kết nối lại, chỉ mở danh sách, kiểm tra một unread. Mở đúng hội thoại để đánh dấu đọc. Giả lập mất ACK rồi thử lại, đối chiếu một UUID ở hai đầu. Với 45 tin, cuộn lên tải trang cũ trong khi có tin mới, kiểm tra thứ tự và vị trí. Thử ảnh, URL hết hạn, tệp quá lớn, C truy cập metadata và tải tệp phải bị từ chối.
5. [ ] **Phòng PIN.** A tạo phòng QA-2, B thử PIN sai rồi nhập đúng. C thử vào phòng đầy. Kiểm tra số người, host duy nhất và cấu hình. B không thể bắt đầu. A bắt đầu, B chọn đúng hai lần thật nhanh, A chọn sai. Kiểm tra ACK, thời gian, cùng điểm và hạng sau từng câu, bảng cuối và kết quả sau khi mở lại. Không phát sinh điểm xếp hạng từ luyện bot.
6. [ ] **Mất mạng.** D2 ngắt mạng giữa câu 1 sau ACK, D1 chuyển câu. Kết nối lại trong cùng phiên, kiểm tra đúng ID, điểm và hạn câu 2, không thêm người. Lặp với pause sau 9 giây, chờ 10 giây rồi resume còn khoảng 36 giây. Thử host mất mạng, thử lại thủ công, rời trong lúc retry và kiểm tra không còn listener cũ. Ghi riêng tình huống host đóng hẳn ứng dụng, không kỳ vọng tự chuyển host.
7. [ ] **Chơi lại.** Kết thúc rồi tạo lượt mới. B vào lại, kiểm tra session khác, câu đầu, thời gian đủ, điểm 0, chưa chọn đáp án. Phát lại gói câu trước bằng test double, không có điểm hoặc phần thưởng cũ.
8. [ ] **Quyền.** A đặt riêng tư. So sánh B trước và sau duyệt follow, kết bạn, hủy và gửi chéo. A chặn B, thử lại từ feed, tìm kiếm, đường dẫn cũ, thông báo, chat, file và RPC với JWT thử của B. Không được tương tác hoặc đọc nội dung bị thu hồi. Bỏ chặn không khôi phục quan hệ cũ. Đối chiếu C, guest và moderator, thử sửa role, tier và ELO trực tiếp phải bị từ chối.

Kiểm tra thêm giao diện tiếng Việt và Anh ở 320, 375, 390 px và web desktop. Thử bàn phím, safe area, nút đang bận, mạng chậm, thông báo trùng, điều hướng tới mục đã xóa và từ chối quyền media. Ghi lỗi kèm bước tái hiện, không đánh dấu đạt nếu chỉ chạy Jest.

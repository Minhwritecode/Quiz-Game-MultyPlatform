# Notes và Instants trong hộp thư

## Đưa tính năng vào sử dụng

Chạy các migration còn thiếu theo thứ tự. Kho kiếm dùng `20261219100000_forge_armory.sql`. Notes và Instants dùng `20261219110000_inbox_moments.sql` sau các migration Social, chat riêng và thông báo. Áp dụng thêm `20261220100000_note_library.sql` rồi `20261221100000_note_music_studio.sql` trước khi phát hành thư viện mở rộng. Cần build lại ứng dụng native có Expo Audio, Blur, Camera, Image và Image Manipulator. Trong trình duyệt, camera cần HTTPS hoặc localhost và quyền sử dụng camera.

## Nguồn nhạc

**Nghe tại đây** gồm sáu đoạn nhạc trong `assets/notes` cùng các bản thu đang được cấp phép trong `public.note_music`. Với bản thu tải lên dài hơn 15 giây, người đăng có thể chọn 15, 20, 25 hoặc 30 giây tùy thời lượng. Chạm lên dạng sóng hoặc dùng hai nút chỉnh từng giây. Note lưu mốc phát và độ dài. Ứng dụng nhận URL cho toàn bộ tệp, nên chỉ tải lên phần âm thanh được phép chia sẻ trọn vẹn. Dạng sóng được tính khi tải lên từ web. Khi thiếu dữ liệu mẫu, thanh chọn hiển thị vạch thời gian.

**Liên kết Spotify** có 90 bài Việt và 60 bài quốc tế trong `src/features/moments/music/{vn,global}.json`. Tên, nghệ sĩ chính và mã bài được đối chiếu với [danh sách Việt Nam](https://kworb.net/spotify/country/vn_daily.html) và [danh sách quốc tế](https://kworb.net/spotify/country/global_daily.html). Đây là tuyển chọn tĩnh. Hình minh họa mặc định do Papyrus vẽ, không phải bìa gốc. Người dùng có thể dán URL bài hát, lưu hoặc đính kèm liên kết. Note lưu mã bài và nhãn hiển thị. Người nhận mở bài trên Spotify. Không tải, lưu hay phát bản thu Spotify trong tin nhắn. Xem [chính sách Spotify, mục V](https://developer.spotify.com/personal/documentation/policy).

### Nghe Audius trong Note

Áp dụng `20261221110000_audius_notes.sql` sau migration Music Studio trước khi phát hành. Các phiên bản cũ của cơ sở dữ liệu sẽ từ chối mã `audius:`. Migration mở rộng danh sách bài được phép lưu và kiểm tra thời lượng ngay trong RPC, giữ nguyên quy tắc bạn bè, bạn thân và hết hạn Note.

1. Vào **Tin nhắn → Viết Note → Thư viện nhạc → Audius**. Mục Nhạc Việt kết hợp nhiều truy vấn. Top thế giới dùng bảng thịnh hành tuần của Audius. Có thể chọn thể loại hoặc nhập tên bài, nghệ sĩ. Khi đang ở tab Audius, từ khóa được gửi đến Audius sau khi ngừng gõ. Kết quả phụ thuộc vào kho nhạc và quyền phát hiện tại của nghệ sĩ.
2. Chọn bài, chạm thanh thời gian và dùng các nút ±1 giây để chỉnh điểm bắt đầu. Chọn mốc nhanh hoặc tăng giảm thời lượng từng giây từ 15 đến 30. Bấm **Nghe thử → Thêm vào Note → Chia sẻ**. Người nhận nhấn **Nghe** để phát đoạn đã chọn, có thể tạm dừng, nghe lại hoặc mở bài gốc trên Audius.
3. Papyrus lưu ID, nhãn, giây bắt đầu và thời lượng. Ứng dụng kiểm tra lại quyền phát khi mở, tua trực tiếp trên luồng Audius và dừng ở cuối đoạn. Không sao chép bản thu vào Supabase. Cần kết nối mạng. Nếu bài bị gỡ hoặc giới hạn quyền phát, chọn bài khác.

**API** · Bản này dùng [API đọc công khai](https://docs.audius.co/api/) với `app_name=Papyrus`. Không cần khóa, tài khoản Spotify hay cấu hình máy chủ. Nếu muốn đăng ký ứng dụng, mở [Audius API Plans](https://api.audius.co/plans), chọn **Free → Create API Key** và đăng nhập theo hướng dẫn. [Hướng dẫn Audius](https://docs.audius.co/sdk/) phân biệt API Key công khai và Bearer Token chỉ dành cho máy chủ. Không đưa token vào mã nguồn hoặc `EXPO_PUBLIC_*`. Bản này chưa dùng hạn mức theo khóa riêng.

### Tìm thêm trên Spotify

- Thư viện tích hợp tìm cục bộ, hỗ trợ tiếng Việt không dấu. Chỉ khi bấm **Tìm thêm trên Spotify** mới gửi từ khóa đến `POST /api/music`. Nếu máy chủ chưa cấu hình hoặc không có kết quả, chọn **Tìm trong ứng dụng Spotify**, sao chép liên kết bài rồi dán vào ô tìm kiếm.
- Trên máy chủ Vercel đặt `SPOTIFY_CLIENT_ID` và `SPOTIFY_CLIENT_SECRET` từ ứng dụng Spotify được phép dùng [Client Credentials](https://developer.spotify.com/personal/documentation/web-api/concepts/client-credentials-flow). Không dùng tiền tố EXPO_PUBLIC cho hai khóa này. Cấu hình cả `EXPO_PUBLIC_SUPABASE_URL` và `EXPO_PUBLIC_SUPABASE_ANON_KEY` để xác thực phiên. API truy vấn thị trường VN và giới hạn 24 lượt/phút/tài khoản trên mỗi tiến trình. Khi chạy nhiều tiến trình, thêm giới hạn chung tại cổng API.
- Web dùng cùng origin với máy chủ. Khi đóng gói ứng dụng native, đặt `EXPO_PUBLIC_MUSIC_API_ORIGIN` thành origin HTTPS của chính dự án Vercel, không có dấu / cuối. Chỉ dùng máy chủ tin cậy vì API nhận token phiên Supabase.
- **Đã lưu** giữ tối đa 200 bài mỗi tài khoản. **Gần đây** hiển thị 30 bài gần nhất và tính cả lần mở liên kết. **Thịnh hành** tổng hợp bài được ít nhất 5 tài khoản khác nhau nghe hoặc mở trong 7 ngày qua. Không gửi tên người nghe sang tài khoản khác.

### Thêm bản thu

Trong **Quản trị → Papyrus Music**, tài khoản superadmin đang hoạt động điền tên, nghệ sĩ, thể loại, khu vực, nguồn quyền sử dụng và ngày hết hạn tùy chọn (cuối ngày UTC). Chọn MP3 tối đa 2 MiB, bìa tùy chọn JPG/PNG và màu gợi ý cho Note. Bấm **Phát hành bài hát**. Bản ghi chờ sẽ chỉ được bật sau khi đủ tệp. Có thể tạm ẩn hay bật lại từng bài trong danh mục. Bản thiếu tệp sau lỗi tải lên vẫn ẩn, có thể bổ sung tệp theo UUID trong Storage rồi bật lại. Chỉ quản trị viên đọc được mã giấy phép.

Để bổ sung bài phát ngay trong Note, dùng bản thu tự sản xuất hoặc xin quyền sử dụng đoạn nhạc cho tính năng chia sẻ trong ứng dụng. Lưu hồ sơ bản quyền riêng. Chỉ thêm vào danh mục các đoạn được phép phát cho toàn bộ tài khoản thuộc phạm vi ứng dụng. Danh mục hiện chưa lọc theo quốc gia.

Nếu quản lý bằng Supabase Dashboard, có thể thực hiện thủ công như sau.

1. Trong Supabase Dashboard, tạo một dòng trong `public.note_music` với `title`, `artist` và `active = false`. Đặt `available_until` theo thời hạn được phép phát. Sao chép UUID ở cột `id`.
2. Tải đoạn nghe thử MP3 tối đa 2 MiB, MIME `audio/mpeg`, lên thư mục gốc bucket riêng `note-music`. Đặt tên tệp bằng UUID vừa lấy, thêm đuôi `.mp3`.
3. Chuyển `active` thành `true`. Mở lại **Thư viện nhạc** và tìm tên bài để kiểm tra. Danh sách hiển thị 18 kết quả đầu tiên và có nút **Xem thêm**. Có thể nhập thêm từ khóa để thu hẹp kết quả.
4. Tắt `active` để ngừng cấp đường dẫn mới. URL đã cấp có hiệu lực tối đa 120 giây kể từ lúc tạo. Tính thêm khoảng này khi thiết lập hạn phát. Dùng UUID mới khi thay đổi bản thu.

Không đưa khóa quản trị vào ứng dụng. Quyền tải tệp lên bucket và chỉnh danh mục thuộc về quản trị phía máy chủ.

## Quyền riêng tư

- Mỗi tài khoản có một Note đang hiển thị. Chỉnh sửa giữ nguyên thời hạn 24 giờ. Note hết hạn bị ẩn ở máy chủ và được thay thế khi đăng Note mới.
- Danh sách người nhận dựa trên lời mời kết bạn đã được chấp thuận tại thời điểm chia sẻ. Người được thêm vào Bạn thân sau đó không tự nhận lại ảnh cũ. Bỏ bạn thân, hủy kết bạn hoặc chặn sẽ thu hồi quyền xem tương ứng.
- Ảnh được mã hóa lại thành JPEG tối đa 2 MiB, lưu trong schema riêng của Postgres. Theo dõi dung lượng cơ sở dữ liệu và bản sao lưu theo lượng ảnh. Sau 24 giờ chỉ người đăng có thể xem trong kho và xóa ảnh. Người nhận ảnh một lần không nhận thumbnail. Lượt mở được tính khi máy chủ cấp dữ liệu, kể cả khi mạng bị ngắt sau đó. Tính năng này không ngăn chụp màn hình.
- Cảm xúc gửi vào chat là tin nhắn. Đổi hoặc gỡ cảm xúc trên Note không thu hồi tin đã gửi. Tin nhắn vẫn tồn tại sau khi nội dung hết hạn.
- Tám GIF đi kèm hoạt động độc lập. Tìm kiếm bên ngoài dùng dịch vụ GIPHY chung của dự án và cấu hình `EXPO_PUBLIC_GIPHY_API_KEY`. Tìm kiếm gửi từ khóa tới GIPHY. GIF bên ngoài được tải từ máy chủ GIPHY khi hiển thị.

## Kiểm tra ở local

Chạy `node --test scripts/test-music-search.mjs` để thử API bằng phản hồi mô phỏng. Chạy `supabase/tests/inbox_moments.sql` trên cơ sở dữ liệu thử nghiệm đã áp dụng các migration. Chạy `node scripts/test-inbox-moments-local.mjs` để kiểm tra Realtime, hai yêu cầu mở đồng thời, phát MP3 và ngừng cấp quyền phát. Script chỉ kết nối API Supabase ở 127.0.0.1.

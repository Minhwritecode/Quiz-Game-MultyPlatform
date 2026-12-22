# Papyrus 3.2.0 · Production và cửa hàng ứng dụng

## Trình diễn

Mở [web chính](https://papyrus-lyart-five.vercel.app) hoặc quét mã bên dưới. Trên iPhone dùng Safari → Chia sẻ → Thêm vào Màn hình chính. Trên Android dùng menu Cài đặt ứng dụng của Chrome nếu khả dụng.

![QR mở Papyrus](./papyrus-qr.png)

1. Mở trước trên hai thiết bị và kiểm tra [version.json](https://papyrus-lyart-five.vercel.app/version.json) hiển thị 3.2.0. Nếu thấy bản cũ, đóng các tab Papyrus rồi mở lại.
2. Chuẩn bị một bộ đề và hai tài khoản thử kết bạn sẵn. Thử học tiếp, rèn kiếm, một phòng Sinh tồn, Note và Instant. Không chiếu mật khẩu, ảnh cá nhân hoặc khóa API.
3. Để dự phòng, mở sẵn bộ đề cục bộ, tải trước các màn chơi rồi thử chế độ máy bay. Giữ máy chủ web cục bộ đang chạy nếu dùng bản xuất tĩnh. AI, phòng online, nhạc trực tuyến và đồng bộ cần mạng.

## Cập nhật có kiểm soát

- Kiểm tra đúng dự án liên kết bằng `supabase migration list --remote`. Chạy `supabase db push --remote --dry-run`, đối chiếu các phiên bản còn thiếu và kiểm tra khả năng khôi phục trước khi ghi. Không chạy lại tệp đã có trong lịch sử. Chỉ chạy các bài kiểm thử tạo tài khoản và dữ liệu mẫu trên Supabase local.
- Thứ tự nâng cấp từ mốc chat riêng 20261218160000 là 20261219090000 (HP), 20261219100000 (kho kiếm), 20261219110000 (hộp thư), 20261220100000 (thư viện Note), 20261221100000 (studio), 20261221110000 (Audius), 20261222190000 (quyền thanh toán). Tại mốc v3.2.0, kiểm tra 43 phiên bản trùng khớp, RLS kho kiếm, publication của moment_signals và quyền EXECUTE của confirm_billing_payment.
- Sau v3.2.0, [bản Galaxy](GALAXY-STORE.md) thêm migration thứ 44, `20261223010000_galaxy_tokens.sql`. Triển khai cùng `generate-questions` và `galaxy-iap`. Quyền trừ và hoàn theo mã lượt AI, ghi nhận biên lai thuộc máy chủ. Giữ `SAMSUNG_IAP_MODE` chưa đặt để tắt bán.
- Kiểm tra bảy Edge Function bằng `supabase functions list`. Trạng thái ACTIVE không xác nhận phiên bản mã, khóa nhà cung cấp hoặc khả năng gửi thông báo. Khi thay đổi mã dùng chung, xác định từng hàm phụ thuộc và kiểm thử trước triển khai. Chỉ cấp khóa bí mật ở máy chủ.
- Vercel build từ root bằng `npx --yes npm@10.9.3 ci` và `npm run build:web`, đầu ra `dist` kèm API trong `api/`. Thiết lập hai biến công khai Supabase, VAPID và GIPHY nếu dùng. Kiểm tra origin của API, không đặt khóa bí mật vào biến EXPO_PUBLIC. Đối chiếu trường build với SHA Git, mở lại đường dẫn sâu và kiểm tra service worker.
- Khi có sự cố, khôi phục deployment web tốt gần nhất sau khi kiểm tra tương thích. Giữ schema và quyền thanh toán an toàn, sửa dữ liệu bằng migration tiến đã thử trên bản sao. Không reset production.

## Điều kiện phát hành thương mại

| Hạng mục | Việc cần hoàn tất |
| --- | --- |
| Bản dựng | App ID production là `com.papyrus.quizclash` theo app.config.js. EAS production quản lý số build từ xa. Đăng ký ID, xác nhận quyền sở hữu chứng chỉ, ký AAB cho Play và bản iOS cho App Store Connect. Kiểm tra nâng cấp trên thiết bị thật. |
| Cấu hình | Chạy `APP_VARIANT=production RELEASE_TAG=v3.2.0 node --env-file=.env.local scripts/check-release.cjs` trong môi trường có cấu hình phát hành. Cần URL công khai cho quyền riêng tư, hỗ trợ, xóa tài khoản. Dự án còn yêu cầu DSN, org, project và token Sentry cho đóng gói. |
| Quyền riêng tư | Hoàn thiện thông tin chủ thể, lưu giữ và xóa dữ liệu, khai báo Data Safety và App Privacy. Kiểm thử báo cáo, chặn, xử lý nội dung người dùng, phục hồi tài khoản và xóa dữ liệu. Xác nhận quyền khai thác nhạc, GIF, mô hình và gói hạ tầng trước khi thương mại hóa. |
| Thanh toán | Bản công khai chỉ xem hạng và lịch sử. Trước khi bán quyền số, triển khai [Apple In-App Purchase](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase) và [Play Billing](https://support.google.com/googleplay/android-developer/answer/10281818) theo thị trường áp dụng. Máy chủ phải xác minh giao dịch, chống cấp trùng, xử lý hoàn tiền và khôi phục mua hàng. Không cấp lại quyền xác nhận cho client. |
| Nộp duyệt | Hoàn thiện ảnh chụp, xếp hạng độ tuổi, tài khoản reviewer và [checklist](STORE-READINESS.md). Kiểm tra tài khoản, phí và thời gian thử nghiệm trong [hướng dẫn phân phối](FREE-DISTRIBUTION.md). |

Workflow Mobile release candidate có thể chạy thủ công. Tag chỉ chạy build EAS khi bật EAS_BUILD_ON_TAG. Tạo tag hoặc có APK trên GitHub không đồng nghĩa với việc đã nộp hay được duyệt trên store.

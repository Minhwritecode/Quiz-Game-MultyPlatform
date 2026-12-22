# Papyrus trên Samsung Galaxy Store

## Ghi chú bản Android Galaxy

Bản Galaxy dùng bộ lưu trữ bất đồng bộ hiện có của web cho bộ đề, tiến độ và hàng đợi đồng bộ. Trên máy ảo Android 14, SQLite của Expo không khởi tạo được và màn hình trắng. Bộ lưu trữ này chỉ được chọn khi dựng bản Galaxy cho Android. Các bản khác giữ bộ lưu trữ hiện tại.

APK thử đã được cài và mở tới màn hình đăng nhập trên máy ảo Android 14. Cần kiểm tra thêm đăng nhập, lưu và mở lại bộ đề trên điện thoại Galaxy thật. Hai gói Android có mã ứng dụng khác nhau nên dữ liệu cục bộ không tự chuyển giữa chúng. Dùng tài khoản để đồng bộ dữ liệu đã tải lên máy chủ.

Papyrus tải miễn phí. Gói đầu tiên là **100 AI Token** mua lẻ. Người đại diện là **Đinh Trần Tiến Minh**. Bản thử dùng riêng mã ứng dụng `com.papyrus.quizclash.galaxy`, cài cùng được với bản demo. Mua thật mặc định tắt. Chưa có xác nhận duyệt của Samsung.

## 1. Đăng ký cá nhân tại Việt Nam

1. Đăng nhập Samsung Account của Minh, kiểm tra quốc gia Việt Nam trước khi đăng ký. Vào [Seller Portal](https://seller.samsungapps.com/) → **Sign Up Now** → **Private Seller**. Dùng email mà Minh sẽ còn truy cập được sau khi tốt nghiệp.
2. Từ hồ sơ, chọn **Request Commercial Seller Status**. Đăng ký tư cách thương mại để phân phối app, kể cả app miễn phí. Điền thông tin cá nhân theo giấy tờ. Nếu biểu mẫu thiếu ô tên đệm, Samsung hướng dẫn nhập tên đệm cùng tên vào ô First name. Đối chiếu tên đầy đủ trên giấy tờ, hồ sơ và thông tin thanh toán.
3. Chọn phương thức nhận tiền mà cổng cho phép. Quốc gia tổ chức tài chính phải khớp hồ sơ. Chuẩn bị tài liệu tiếng Anh theo yêu cầu đang hiển thị, có thể xin ngân hàng xác nhận bằng tiếng Anh. Chỉ tải hồ sơ trực tiếp lên cổng Samsung. Kiểm tra thông tin liên hệ công khai, bao gồm địa chỉ và số điện thoại, trước khi gửi.
4. Theo dõi email yêu cầu bổ sung. [Hướng dẫn đăng ký của Samsung](https://developer.samsung.com/galaxy-store/prepare.html) nêu thời gian xác minh ngân hàng quốc tế có thể lên tới 10 ngày làm việc. Dùng [bản demo](PRODUCTION.md) cho buổi báo cáo nếu hồ sơ còn chờ.

## 2. Tạo hồ sơ và sản phẩm

Theo [hướng dẫn tích hợp IAP](https://developer.samsung.com/iap/programming-guide/integrate-iap-helper-into-your-app.html), vào **Add New App → Android**, chọn ngôn ngữ. Lưu nháp sau từng phần.

| Mục | Nội dung đề xuất |
| --- | --- |
| Binary | Tải `artifacts/galaxy/Papyrus-3.2.0-galaxy-test.apk` vào nháp để đăng ký sản phẩm và thử nghiệm. Kiểm tra package, quyền Samsung BILLING và versionCode 30202. Không gửi bản test đi duyệt phát hành. |
| App Information | Papyrus · Học và thi đấu. Chọn danh mục phù hợp với nội dung chính và khai đầy đủ trò chơi, nội dung người dùng, tương tác và mua hàng. |
| Country/Region & Price | Bắt đầu với Việt Nam, giá tải Free. Kiểm tra các thị trường được chọn trước khi lưu. |
| In App Purchase → Add New Product | ID chính xác `papyrus_tokens_100`, loại **Item**, dùng một lần **Consumable**, tên “100 AI Token”. Chọn giá tại Seller Portal, kiểm tra giá hiển thị trên điện thoại. |
| Hỗ trợ | minhdtt.23it@vku.udn.vn, dự phòng khailt.23it@vku.udn.vn. Nhóm phát triển gồm Đinh Trần Tiến Minh, Lê Tuấn Khải, Dư Thị Như Yến. |
| Liên kết | [Hỗ trợ](https://papyrus-lyart-five.vercel.app/legal/support.html) · [Xóa tài khoản](https://papyrus-lyart-five.vercel.app/legal/delete.html) · [Quyền riêng tư đang soạn](https://papyrus-lyart-five.vercel.app/legal/privacy.html) |
| Tài nguyên | [Icon gốc](../../assets/icon.png) và [icon 512 px](../../public/icons/icon-512.png). Chụp trên Galaxy thật với dữ liệu thử, gồm thư viện, tạo đề, làm bài, kết quả, đấu phòng. Đối chiếu kích thước và số lượng theo biểu mẫu hiện hành. |

**Mô tả tiếng Việt**

Từ một trang ghi chú đến một vòng thi đấu cùng bạn bè. Papyrus giúp bạn tạo bộ câu hỏi, kiểm tra đáp án do AI gợi ý, luyện tập theo tiến độ và mở phòng bằng mã QR. Bạn có thể học với bộ đề đã lưu khi ngoại tuyến. Tạo đề bằng AI, đồng bộ và thi đấu trực tuyến cần kết nối mạng. Một số tính năng cần đăng nhập.

**English description**

Build quizzes from study notes, review AI suggestions and practice at your own pace. Invite friends to a quiz room with a QR code or revisit saved sets offline. AI generation, cloud sync and online matches require a connection. Some features require an account.

**Mô tả sản phẩm**

Thêm 100 AI Token vào tài khoản Papyrus đang đăng nhập. Dùng cho các lượt tạo đề có tính Token. Hạn mức theo ngày vẫn áp dụng. Mua một lần, không tự gia hạn. Chỉ dùng mô tả này khi sản phẩm thực sự hoạt động.

## 3. Thử nghiệm không thu tiền

1. Trong Seller Portal, đăng ký Samsung Account thử nghiệm ở **Profile → Edit → License Test → nhập email Samsung → Confirm → Save** hoặc trong **Binary**. Làm theo [chuẩn bị thiết bị](https://developer.samsung.com/iap/test-guide/prepare-to-test.html) và [kiểm tra mua hàng](https://developer.samsung.com/iap/test-guide/test-product-offerings-and-items.html). Dùng điện thoại Galaxy, đăng nhập Galaxy Store bằng tài khoản thử. Theo Samsung, kể cả khi thử trong sandbox, người thử cần đăng ký phương thức thanh toán hợp lệ tại **Galaxy Store → Menu → Payment methods**.
2. Cài APK test đã ký. Kiểm tra email, đăng nhập OAuth, quay lại từ khôi phục mật khẩu và quét QR. Kiểm tra danh sách URL cho phép trong Supabase Auth với callback do app tạo, gồm `papyrus-galaxy://auth`. Nếu nhà cung cấp yêu cầu, đăng ký package Galaxy và dấu vân tay chứng chỉ phát hành. Không chia sẻ khóa ký.
3. Khi đã có người thử, cấu hình **trên Supabase Functions** danh sách UUID người dùng Papyrus trong `SAMSUNG_IAP_TESTERS` phân cách bằng dấu phẩy, rồi đặt `SAMSUNG_IAP_MODE=TEST`. Không dùng email Samsung thay cho UUID. Nếu chưa đặt chế độ, app báo chưa mở bán. Không đưa các biến này vào EXPO_PUBLIC.
4. Đăng nhập Papyrus → **Cài đặt → Thành viên & AI Token**. Đối chiếu giá và tên. Chỉ tiếp tục nếu thấy xác nhận thử nghiệm Samsung. Thử hủy, mua hai lần, ngắt mạng giữa thanh toán và giao hàng, mở lại app, chọn **Đồng bộ giao dịch**. Kiểm tra giao dịch chưa giao khi chuyển tài khoản. Đảm bảo tài khoản khác bị từ chối. Biên lai TEST không làm tăng ví thật.
5. Kết thúc đợt thử bằng cách bỏ biến chế độ và danh sách người thử. Kiểm tra lại trạng thái đóng. Không chuyển sang mua thật chỉ vì APK test chạy được.

**Phân biệt với Closed Beta**. Các bước trên dùng sandbox với APK test. [Closed Beta có IAP](https://developer.samsung.com/iap/programming-guide/submit-the-app-to-galaxy-store.html) dùng APK ở chế độ production và cài từ đường dẫn beta. Tài khoản không có quyền License Tester có thể bị thu tiền. Chưa chạy bước này trong đợt thử hiện tại.

## 4. Trước khi gửi duyệt

- Chốt thời hạn lưu dữ liệu tài khoản, biên lai, nhật ký và bản sao lưu với người phụ trách. Đối chiếu quy trình xóa thực tế và quyền người dùng theo [chính sách phân phối](https://developer.samsung.com/galaxy-store/distribution-guide.html). Cập nhật `src/core/legal.json`, duyệt nội dung rồi mới đổi `draft` thành false. Chạy `node scripts/galaxy/pages.cjs`, triển khai lại web, kiểm tra ba URL bằng cửa sổ riêng tư và build lại app.
- Xác minh quyền thương mại của nhạc, GIF, tài sản đồ họa, dịch vụ AI và gói hosting. Kiểm thử báo cáo nội dung, chặn, xóa tài khoản, giới hạn người xem, quyền camera, thông báo và thiết bị màn hình nhỏ.
- Sao lưu mã hóa riêng khóa ký `.local-signing/papyrus-release.jks` và mật khẩu trong `.local-signing/release-secrets.txt`. Giữ đúng khóa cho các lần cập nhật. Xác nhận cấu hình theo `.env.example`, gồm URL pháp lý, thông tin Sentry và biến máy chủ. Sentry là bước kiểm tra của dự án.
- Chạy `npm run typecheck`, `npx eslint src --quiet`, `npm test`, các kiểm thử CI và SQL trên môi trường dùng một lần. Dùng JDK và Android SDK phù hợp, Build Tools 36.0.0. Dựng lại bản test bằng `bash scripts/galaxy/build.sh test`. Sau khi đạt các điều kiện trên, dựng bằng `bash scripts/galaxy/build.sh production` với versionCode 30203. Xác minh tệp SHA256 trong thư mục đầu ra. Các lần cập nhật tiếp theo cần tăng versionCode.
- Trước khi cho phép giao dịch thật cần quyết định riêng của người đại diện, có quy trình đối soát, người phụ trách hoàn tiền và phương án xử lý giao dịch đang chờ. Cả APK và máy chủ phải khớp chế độ. Chỉ mở khi Seller Portal, sản phẩm, kiểm thử và vận hành đã sẵn sàng. Kiểm thử lại bằng tài khoản được Samsung cấp quyền thử theo hướng dẫn chính thức trước khi phân phối.
- Thay APK test bằng bản phát hành, điền xếp hạng độ tuổi, ảnh, thông tin dữ liệu và hướng dẫn reviewer. Cấp tài khoản thử riêng qua trường bảo mật trên cổng, không ghi mật khẩu trong Git. Chọn thời điểm phát hành có kiểm soát, xem lại [các bước nộp](https://developer.samsung.com/iap/programming-guide/submit-the-app-to-galaxy-store.html), nhấn **Submit** khi đã sẵn sàng và theo dõi trạng thái trên Seller Portal.

## 5. Vận hành và đối soát

Migration `20261223010000` cần đi cùng hai hàm `galaxy-iap` và `generate-questions`. Máy chủ dùng [Samsung Receipt API v6](https://developer.samsung.com/iap/programming-guide/samsung-iap-server-api.html). Chỉ báo tiêu thụ sau khi ghi nhận giao dịch. Mã giao dịch và thanh toán là duy nhất. Giao dịch thành công chưa tiêu thụ được thử lại khi đăng nhập hoặc quay lại app.

Trên máy chủ tin cậy có `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`, chạy `node scripts/galaxy/reconcile.mjs` để đọc lại các giao dịch thật đã cấp. Chế độ mặc định chỉ báo số lượng. Kiểm tra các đơn `wouldCancel` với Samsung trước khi chạy lại kèm `--apply-cancellations`. Công cụ chỉ xử lý đơn được Samsung xác nhận hủy và khớp mã tài khoản, mã thanh toán, mặt hàng, chế độ và package. Nếu số dư thiếu, trạng thái chuyển sang `review` để xử lý thủ công. Theo dõi riêng các hàng `review` trong `galaxy_receipts`. Không sửa ví theo ảnh chụp hoặc lỗi mạng. Chưa cài lịch tự chạy. Khi tạm dừng bán, theo dõi và hỗ trợ đơn chờ vì xác minh qua app cũng tạm dừng.

# Papyrus · Phân phối bản dùng thử và nộp cửa hàng

Để báo cáo, mở [Papyrus](https://papyrus-lyart-five.vercel.app) hoặc dùng [mã QR và phương án dự phòng](PRODUCTION.md). Bản tải trực tiếp và bản cài qua Xcode không tạo trang sản phẩm trên cửa hàng.

| Kênh | Điều kiện chính |
| --- | --- |
| [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435) | 25 USD một lần. Tài khoản cá nhân tạo sau 13/11/2023 phải có [ít nhất 12 người tham gia thử nghiệm kín liên tục 14 ngày](https://support.google.com/googleplay/android-developer/answer/14151465) trước khi xin quyền production. |
| [App Store](https://developer.apple.com/programs/) | Phí thông thường 99 USD/năm. [Miễn phí cho tổ chức đủ điều kiện](https://developer.apple.com/help/account/membership/fee-waivers) không áp dụng cho việc bán ứng dụng hoặc gói mua trong app theo thỏa thuận ứng dụng trả phí. |
| [Galaxy Store](https://developer.samsung.com/galaxy-store/faq.html) | Không thu phí đăng ký hoặc phí năm. Cần [duyệt người bán](https://developer.samsung.com/galaxy-store/prepare.html), có chia sẻ doanh thu khi giao dịch qua Samsung Checkout. Dành cho thiết bị Samsung. |

## 1. Android — Tự động build `.apk` miễn phí trên GitHub Actions & gắn lên GitHub Releases

Workflow [`.github/workflows/android-free-apk.yml`](../../.github/workflows/android-free-apk.yml) tự động biên dịch bản Release Android (bật R8 minify + shrink resources, nén kiến trúc `arm64-v8a,armeabi-v7a` gọn nhẹ, căn chỉnh trang nhớ 16 KB, ký `apksigner` và tạo checksum `SHA256SUMS-android.txt`).

### Cách sử dụng
1. **Tự động khi ra phiên bản mới**: Mỗi khi bạn đẩy tag `v*.*.*` (ví dụ `git tag -a v3.2.0 -m "Papyrus v3.2.0" && git push origin v3.2.0`), GitHub Actions tự động:
   - Build file `papyrus-v3.2.0-android.apk` (không tốn quota EAS).
   - Xác minh chữ ký (`apksigner verify`) và kiểm tra không phải debug build.
   - Đính kèm file `.apk` + `SHA256SUMS-android.txt` thẳng vào mục **Releases** trên GitHub.
2. **Chạy tay bất kỳ lúc nào (1 click)**:
   - Vào GitHub → tab **Actions** → chọn **Android Free APK Release** → bấm **Run workflow**.
   - Điền `release_tag: v3.2.0` nếu muốn gắn trực tiếp file `.apk` vào bản Release `v3.2.0` đang có.

### Cài đặt trên điện thoại Android
1. Mở trang **Releases** của repo trên điện thoại Android → tải `papyrus-v*.apk`.
2. Mở file đã tải → cho phép *"Install unknown apps / Cài đặt ứng dụng không rõ nguồn gốc"* → bấm **Cài đặt**.

---

## 2. Chuẩn bị ký và phân phối Android

> **Quan trọng trước khi nộp lên bất kỳ kho ứng dụng nào**: Bạn cần tạo **1 khóa ký cố định (Permanent Release Keystore)** để mọi bản cập nhật sau này cài đè được bản cũ mà không mất dữ liệu người dùng.

### Bước A — Tạo khóa ký cố định 1 lần duy nhất
Chạy lệnh ngay trong thư mục dự án:
```bash
npm run android:keystore
```
Script sẽ tạo khóa RSA-3072 an toàn trong `.local-signing/papyrus-release.jks` (đã nằm trong `.gitignore`, tuyệt đối không bao giờ bị đẩy lên Git), đồng thời in ra:
- **SHA-1 & SHA-256 Fingerprint** (dùng cho Huawei AppGallery / Firebase / Supabase OAuth).
- 4 GitHub Secrets cần thêm vào **Settings → Secrets and variables → Actions**:
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`

Sau khi thêm 4 secret trên, mọi bản `.apk` build từ GitHub Actions sẽ được ký bằng **chứng chỉ phát hành vĩnh viễn của riêng bạn**, sẵn sàng nộp lên tất cả các kho dưới đây.

### Bước B — Kiểm tra trước khi gửi

Đọc `android-signature.txt` kèm bản tải. Nếu có `ephemeral-community-certificate`, chỉ dùng để trình diễn. Đối chiếu SHA-256 và giữ bản sao khóa phát hành cố định ngoài Git. Xem bảng đầu trang để chọn kênh. Firebase App Distribution phục vụ thử nghiệm nội bộ.

### Bước C — Nội dung mô tả Store mẫu (Copy-Paste nhanh)
- **App Name**: `Papyrus — AI Quiz & 3D Study Arena`
- **Short Description (VI)**: `Quét tài liệu/PDF thành bộ câu hỏi AI, học cùng gia sư Papybot và đấu trí 1v1.`
- **Short Description (EN)**: `Turn notes & PDFs into AI quizzes, study with Papybot RAG tutor, and compete in 3D arenas.`
- **Category**: Education (Giáo dục)
- **Content Rating** được xác định qua bảng hỏi từng cửa hàng, bao gồm chat và nội dung do người dùng tạo.
- **Full Description (EN)**:
  > Papyrus transforms dense study notes, slides, and PDFs into interactive AI quizzes and gamified battles.
  >
  > - **AI Quiz Generation**: Scan notes or upload PDF/DOCX/TXT to generate structured multiple-choice decks in seconds.
  > - **Papybot RAG Tutor**: Ask context-aware questions grounded directly in your study materials.
  > - **Gamified Learning**: Survival Boss Arena, Match Pairs, Ranked 1v1 ELO Duels, Real-Time Multiplayer Rooms, Daily Streaks, and Leaderboards.
  > - **Offline-First Architecture**: Local SQLite persistence keeps your study library accessible even without internet, with optional cloud sync.

---

## 3. Web và PWA

Papyrus đã được cấu hình chuẩn **Progressive Web App (PWA)** đầy đủ:
- [`public/manifest.webmanifest`](../../public/manifest.webmanifest) (khai báo `id` ổn định, `display: "standalone"`, icon 192px & 512px maskable, màu nền `#060A24`).
- [`public/icons/apple-touch-icon.png`](../../public/icons/apple-touch-icon.png) (icon 180×180 sắc nét khi cài trên iPhone Safari) + [`public/index.html`](../../public/index.html) (meta standalone + `viewport-fit=cover`).
- [`public/sw.js`](../../public/sw.js) (Service Worker lưu đệm app shell + tài sản tĩnh giúp mở nhanh và hỗ trợ ngoại tuyến).
- Nút **Cài App (`InstallWebAppButton`)** sử dụng chuẩn Web Install API (`navigator.install()`) kết hợp fallback `beforeinstallprompt` trên Chrome/Edge.

### Lưu ý triển khai

Vercel phục vụ cả API lẫn giao diện. GitHub Pages và máy chủ tĩnh cần địa chỉ API riêng cùng cấu hình origin phù hợp. Kiểm tra điều khoản sử dụng, hạn mức và chi phí của gói hạ tầng trước khi mở bán.

### Cách cài PWA ra màn hình chính (không cần App Store hay CH Play)
- **iPhone / iPad (Safari)**: Mở link web của bạn bằng **Safari** → bấm biểu tượng **Chia sẻ (Share)** ở cạnh dưới → chọn **Thêm vào MH chính (Add to Home Screen)** → bấm **Thêm**. App Papyrus hiện icon logo riêng và chạy toàn màn hình không thanh địa chỉ!
- **Android / PC (Chrome, Edge)**: Mở link web → bấm nút **Cài App** ngay trên thanh tiện ích trang chủ (hoặc bấm biểu tượng cài đặt trên thanh địa chỉ trình duyệt).

---

## 4. Cài trực tiếp lên iPhone cá nhân Miễn phí ($0 Apple ID qua Xcode trên Mac)

Apple cho phép dùng **Apple ID thường (Personal Team — $0)** để cài ứng dụng trực tiếp từ máy Mac vào iPhone cá nhân qua cáp USB (chứng chỉ có hiệu lực **7 ngày**, hết 7 ngày chỉ cần cắm cáp bấm Run lại trong Xcode).

### Chạy kiểm tra & mở dự án tự động
```bash
npm run ios:free-install
```

### Lưu ý quan trọng cho máy Mac đang dùng Xcode 16.3
Expo SDK 58 (`expo-modules-jsi`) yêu cầu **Swift >= 6.2** (có trong **Xcode 26+**):
- Máy Mac chạy **macOS 15.6+ (Sequoia)** hoàn toàn cài được **Xcode 26 miễn phí** bằng Apple ID thường tại [developer.apple.com/download/all/](https://developer.apple.com/download/all/).
- Sau khi cài Xcode 26, chạy:
  ```bash
  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
  npm run ios:free-install
  ```
- **Nếu chưa muốn nâng Xcode ngay (chỉ cần chạy demo trên iOS Simulator miễn phí)**:
  ```bash
  npx --no-install eas login
  npx --no-install eas build --platform ios --profile preview-simulator
  ```
  Expo EAS Free tier sẽ build bằng Xcode 27 trên cloud miễn phí rồi trả file `.app` — bạn chỉ cần kéo thả vào iOS Simulator trên máy Mac để demo!

### 4 bước ký miễn phí trên Xcode khi cắm iPhone
1. Cắm cáp iPhone vào Mac → chọn **Trust This Computer** → trên iPhone bật **Settings → Privacy & Security → Developer Mode**.
2. Trong Xcode: **Settings (`Cmd + ,`) → Accounts → `+`** → đăng nhập Apple ID thường ($0).
3. Chọn target **PapyrusDev** → tab **Signing & Capabilities**:
   - Bật **Automatically manage signing**.
   - **Team**: chọn `<Tên bạn> (Personal Team)`.
   - **Bundle Identifier**: đổi thành mã duy nhất (ví dụ `com.minh.papyrus.dev`).
   - *(Nếu Xcode báo lỗi Push Notifications không hỗ trợ trên Personal Team miễn phí, nhấn nút xóa capability **Push Notifications** chỉ trong bản cài cá nhân này).*
4. Chọn đúng chiếc iPhone ở thanh trên cùng → bấm **▶ Run (`Cmd + R`)** → trên iPhone vào **Settings → General → VPN & Device Management → Trust** là mở app Papyrus chạy trực tiếp!

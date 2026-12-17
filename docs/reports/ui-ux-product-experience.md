# Papyrus · Giao diện và trải nghiệm học tập

## Trước khi sửa

Base dev 2d3e618. TypeScript và ESLint qua, Jest 59 suite / 206 test, release 4/4, kiến trúc 5/5. Export web offline thành công. Dùng Chromium cục bộ với profile khách sạch và chặn kết nối ngoài, không nạp .env. Đã chụp hai trạng thái câu đầu bộ React Native để đối chứng.

| Mức | Hiện trạng 375 × 812 | Điều kiện nghiệm thu |
|---|---|---|
| P0 | Home có hai hàng tiện ích, khung 3D và 3 thẻ số liệu, không thấy tên bộ gần đây | Thấy hành động chính và lối học ngay cả khi WebGL tắt |
| P0 | Tiến độ tiếp tục học bị ép tối thiểu 1 câu và chỉ xét bản ghi đầu tiên | Dùng số câu thực, loại phiên không còn bộ tương ứng |
| P0 | Nhập liệu có 2 tiêu đề, ngôn ngữ OCR đã thu gọn, chưa có hướng dẫn đủ rõ khi chưa nhập | Một tiến trình, lý do khóa, giữ nguyên lựa chọn OCR |
| P1 | Trình tạo hiển thị cả trạng thái chưa tạo và danh sách rỗng, nguồn có nhãn tiếng Anh | Phân tách thiết lập và duyệt, giữ thao tác thủ công |
| P1 | Thư viện dùng cùng một bìa cho mọi bộ, nhiều viền vàng và tiện ích | Bìa ổn định theo môn, tìm kiếm và học dễ hơn |

## Sau triển khai

Nhánh `feat/ui-ux-product-experience` từ dev. Phạm vi là giao diện và trạng thái trình bày. Giữ nguyên mô hình 3D, thư viện icon, Expo SDK, thuật toán AI, API, chấm điểm và dữ liệu. Không thay đổi Supabase, không push hoặc merge.

### Hệ thống hình ảnh

- Giữ giấy kem nhưng giảm sắc vàng, dùng nền #FAF7F0, mặt giấy #FFFEFA và mực xanh #2146A0. Lưới SVG nhạt trên nền, nội dung đọc trên mặt giấy. Tranh sách mở, bút và mặt trời được vẽ riêng. Bìa chọn màu theo tên môn đã chuẩn hóa để giữ ổn định khi lọc.
- Tiêu đề chính 28/35 trên điện thoại, 38/46 trên màn hình rộng, giảm cỡ cho tên bộ dài. Ưu tiên hành động chính, giảm viền và bóng. Chỉ áp dụng bảng màu mới cho màn hình chọn chế độ notebook. Có biến thể tối, chưa đánh giá trực quan đầy đủ.
- Tương phản tính từ màu nền đặc ở chế độ sáng đạt 14,65:1 cho chữ chính, 5,42:1 cho chữ phụ và 8,58:1 cho chữ trắng trên nút xanh. Chưa kiểm định toàn bộ trạng thái, nền trong suốt hoặc trình đọc màn hình.
- Nút có thể xuống dòng. Nhãn điều hướng ngắn cho điện thoại nhỏ. Bước đang chọn và các lựa chọn có trạng thái accessibility. Tôn trọng cài đặt giảm chuyển động ở thẻ và điều hướng.

### Thay đổi theo luồng

| Khu vực | Kết quả và lý do |
|---|---|
| Trang chủ | Đưa tạo Quiz và học tiếp lên đầu, bỏ yêu cầu cuộn qua sân khấu 3D. Ở 375 × 812 thấy tên cả ba bộ đầu. Tách tiện ích và nhịp học sang cột bên khi đủ rộng. |
| Tiến độ | Đọc lại khi màn hình nhận focus, kiểm tra chủ sở hữu và bỏ kết quả cũ. Chọn phiên hợp lệ, không ép hiển thị đã làm một câu. |
| 3D | Mở theo yêu cầu. Khi thiếu WebGL hiện minh họa và giải thích. Dừng hiển thị khi ứng dụng vào nền hoặc rời Home. Chưa đo FPS hoặc bộ nhớ. |
| Nhập tài liệu | Tiến trình ba bước, chọn tệp, chụp, ảnh, dán văn bản và tùy chọn ngôn ngữ ảnh. Nêu ngưỡng tối thiểu khi văn bản quá ngắn. Sửa lỗi thứ tự khởi tạo OCR phát hiện lúc kiểm thử. |
| Thiết lập và duyệt | Giữ soạn tay và CSV. Ẩn các lựa chọn AI không khả dụng cho khách, bỏ hành động tạo trùng. Phân biệt thiết lập, đang xử lý và duyệt. |
| Thư viện | Hai lối tạo ngắn gọn, bìa theo môn, phân biệt tìm không thấy với chưa có đề. Khách thấy dữ liệu trên máy. |
| Làm bài và kết quả | Giữ nguyên route câu hỏi trước và sau chấm. Đưa ôn lại và các hành động tiếp theo lên trước xuất báo cáo. Không hứa đồng bộ cho khách. |
| Cộng đồng, hồ sơ, tin nhắn | Đồng bộ nền và chiều rộng, rút gọn tiêu đề, cho bong bóng tin nhắn co lại. Chưa kiểm thử nội dung tài khoản thật. |
| Thi đấu | Mã phòng đúng sáu ký tự theo hợp đồng hiện có. Hiện số người theo danh sách, phân biệt host, tải, chờ, mất kết nối. Bảng điểm báo ngoại tuyến. Không sửa socket hoặc điểm. |
| Phạm vi khác | Đồng bộ bề mặt cho kho Quiz, công cụ AI và Battle. Giữ bố cục đăng nhập và các màn hình ngoài phạm vi. Một số nhãn cũ vẫn chưa song ngữ. |

### Kiểm thử

| Hạng mục | dev | Sau |
|---|---|---|
| npm run typecheck | Qua | Qua |
| npm run lint -- --quiet | Qua | Qua |
| npm test -- --watchman=false | 59 suite, 206 test | 60 suite, 208 test |
| npm run test:release | 4/4 | 4/4 |
| ./scripts/check_architecture.sh | 5/5 | 5/5 |
| Expo Web Export offline | Qua | Qua |
| Maestro | Chưa chạy | Kịch bản mới đã kiểm tra cú pháp YAML, chưa chạy trên thiết bị |

Chromium dùng bản export offline, tắt WebGL, không đọc .env, chặn tài nguyên ngoài localhost. Mỗi lượt bắt đầu bằng phiên khách sạch. Các kích thước Home gồm 320×568, 355×780, 360×800, 375×812, 390×844, 430×932, 768×1024, 1024×768, 1280×800, 1440×900 và 1920×1080. Chiều rộng body khớp viewport trong các lần đo. Đây là kiểm tra web, không thay thế thiết bị thật. Có nhãn phụ bị rút gọn ở 355 px và bộ lọc cuộn ngang.

| Thao tác | Quan sát |
|---|---|
| Đổi tiếng Anh trên Home, mở 3D khi WebGL tắt, mở Cộng đồng | Hiện tiêu đề tiếng Anh, thông báo 3D không khả dụng và bảng tin khách tương ứng |
| Dán chuỗi ngắn rồi dán nội dung hợp lệ | Hiện ngưỡng 24 ký tự, chuyển sang bước 2, khách vẫn có thể soạn tay |
| Tìm chuỗi không khớp | Hiện 0/21 và lời giải thích |
| Tự soạn một câu, bốn đáp án và lưu | Thư viện tăng từ 21 lên 22, thấy bộ mới |
| Chấm câu đầu và quay lại | Học tiếp ghi 1/12, tiêu đề dài còn hai dòng ở 360 px sau tinh chỉnh |
| Chọn phương án đầu cho 12 câu React Native | 3/12, 25%, hiển thị đã lưu offline. Nội dung chữ trước và sau chấm câu đầu trùng bản dev. Ảnh có khác biệt nhỏ ở vùng hoạt ảnh, không tuyên bố khớp từng pixel. |

Trang đối chiếu index.html gửi kèm trong chat, lưu ngoài Git. Xem cặp Home, nhập, thiết lập, thư viện, kết quả, desktop, hai trạng thái làm bài và ảnh bổ sung. Bản chụp lấy trong quá trình kiểm thử, các màn hình chỉnh cuối được chụp lại.

### Nghiệm thu còn lại

- [ ] iOS và Android với bàn phím, safe area, cỡ chữ lớn, VoiceOver/TalkBack, giao diện tối và giảm chuyển động. Chạy Maestro notebook-guest trên bản preview offline ở Home khách sạch.
- [ ] Thiết bị hỗ trợ WebGL và native, xoay 3D, chuyển nền và quay lại, theo dõi tài nguyên.
- [ ] Camera, OCR thật, tải tệp, AI với tài khoản staging, lỗi mạng, khôi phục nháp. Kiểm tra tiến độ khi đổi tài khoản. Không dùng dữ liệu production.
- [ ] Partner chịu trách nhiệm xác nhận schema, migration và dịch vụ. Sau đó kiểm tra tin nhắn riêng, hồ sơ, quyền cộng đồng, vào phòng và đối chiếu bảng điểm trên hai thiết bị.

Có thể demo web ngoại tuyến cho khách theo các luồng đã kiểm tra. Chưa đủ bằng chứng để kết luận sẵn sàng beta nhiều thiết bị. Ưu tiên tiếp theo là kiểm thử native, hoàn thiện bản dịch và nghiệm thu staging với partner.

## Commit theo thứ tự

Danh sách đến trước commit báo cáo. Dùng git log --reverse --oneline dev..HEAD để xem cả commit chốt.

- d974808 docs(audit): record guest journeys and protected study baselines
- 6c022e6 feat(theme): scope ivory paper, lapis ink and a tiled notebook grid to opt-in screens
- 1ad8f8a feat(brand): draw an original reed pen, open book and subject bindings in SVG
- 8846d01 fix(home): refresh the first available study session on focus and report actual answers
- 1c4728a feat(home): put creation and resume first with an illustrated desk and compact bookshelf
- 6e9d763 feat(home): place daily tools and PIN entry beside the shelf on desktop
- 9d64706 fix(nav): shorten labels at narrow widths and reduce competing desktop actions
- da7893f feat(ui): flatten notebook surfaces and allow action labels to wrap on small screens
- bb99e1a feat(create): clarify intake, OCR language and document requirements in both locales
- b9756be feat(quiz): separate setup and review, announce choices and show live progress only when relevant
- d9519fa feat(library): share subject covers and distinguish search misses from empty shelves
- 5cb2595 fix(library): wire the book artwork and apply quieter search and shelf states
- 279f652 feat(result): prioritize replay and review actions ahead of report exports
- 0e348dc fix(scan): initialize language before resolving the OCR summary
- 5d3796b test(quiz): exercise generation and recovery using the new action label
- 2e5ada4 feat(social): adapt message widths and simplify community and profile surfaces
- 8b03dd2 feat(ui): keep quiz tools readable on wide screens and refine subject colors
- 64381d1 feat(rooms): validate six-character codes and label guest inputs in both languages
- 8842cd4 fix(lobby): distinguish disconnected and waiting states and show confirmed players
- 4f219b9 feat(showcase): pause offscreen 3D and replace unsupported controls with a paper illustration
- 8cf8342 fix(accessibility): respect reduced motion in cards and navigation
- a83582e fix(quiz): hide unavailable guest settings and remove redundant generation action
- 5362774 fix(library): distinguish subject covers and shorten paired creation actions
- c02e6a4 fix(result): describe device storage accurately for guest attempts
- eeb7d72 test(quiz): verify the active step during setup and review
- e5dacd6 fix(layout): give long resume titles room and avoid repeated manual headings
- 95e71cb test(e2e): cover short sources and guest handoff on a clean preview

## Tệp thay đổi

- docs/reports/ui-ux-product-experience.md
- e2e/maestro/notebook-guest.yaml
- src/app/ai-quiz/index.tsx
- src/app/battle.tsx
- src/app/community.tsx
- src/app/create/generate.tsx
- src/app/create/scan.tsx
- src/app/index.tsx
- src/app/messages.tsx
- src/app/multiplayer/join.tsx
- src/app/multiplayer/leaderboard/[roomCode].tsx
- src/app/multiplayer/lobby/[roomCode].tsx
- src/app/profile.tsx
- src/app/quiz-library/index.tsx
- src/app/sets.tsx
- src/app/study/result.tsx
- src/core/theme/tokens.ts
- src/features/quiz-generation/presentation/generate.test.tsx
- src/features/streak/presentation/StreakBadge.tsx
- src/features/study/presentation/resumeStudy.test.ts
- src/features/study/presentation/resumeStudy.ts
- src/shared/Model3DView.web.tsx
- src/shared/PapyrusBackdrop.tsx
- src/shared/QuizSteps.tsx
- src/shared/ui.tsx
- src/shared/visuals/HomeHero3DShowcase.tsx
- src/shared/visuals/NotebookArt.tsx
- src/shared/visuals/showcaseAvailable.ts
- src/shared/visuals/showcaseAvailable.web.ts

## Bổ sung 3.1 · Đồng bộ giao diện sau f843553

Notebook trở thành mặc định của Screen và usePalette. Hai màn hình câu hỏi cá nhân và phòng đấu dùng ClassicStudyTheme để giữ nguyên giao diện cũ. Đăng nhập và quản trị giữ nền tối, thêm lưới giấy. Các màn tự vẽ hoặc dùng màu cố định vẫn cần rà riêng.

- [x] Xếp hạng toàn ứng dụng ở 320, 390 và 1440 px. Nới giới hạn danh sách lên 1024 px, phân nhóm bộ lọc, đánh dấu ba hạng đầu. Khi nguồn toàn cầu offline, hiện nhãn minh họa, bỏ dòng điểm cá nhân mô phỏng trước phân trang và khóa hồ sơ mẫu.
- [x] Chụp web ở 320 và 1440 px cho Home, đăng nhập, bạn bè, cài đặt, pháp lý, đồng bộ, PDF chưa cấu hình, giới thiệu, cổng quản trị và lịch sử.
- [x] Chụp web ở 390 và 1280 px cho cộng đồng, hồ sơ, tin nhắn, thi đấu và vào phòng. Nội dung chữ câu đầu trước và sau chấm trùng bản đối chứng 375 px.
- [x] TypeScript, ESLint, Jest 60 suite và 208 test, release 4/4, kiến trúc 5/5, export web offline và git diff --check.
- [ ] Kiểm tra bảng điểm thật, tài khoản có quyền, nội dung PDF nhúng, các modal, game và route động với dữ liệu phù hợp. Chưa xác minh thiết bị thật. Ảnh khách không chứng minh các thao tác backend hoạt động.

Ảnh ngoài Git trong consistency/index.html. Các commit triển khai gồm

- b4fcd4b feat(theme): default shared screens to notebook and isolate classic question views
- 05db1e7 feat(leaderboard): widen standings and group score, streak and medal rows
- 9749554 fix(rankings): label offline standings and omit the simulated personal score
- 40fa004 feat(auth): align entry and admin surfaces with dark paper and fit narrow tabs
- c996284 feat(layout): constrain reading widths and simplify PDF and landing states
- 44295cb fix(leaderboard): remove synthetic personal rows before pagination

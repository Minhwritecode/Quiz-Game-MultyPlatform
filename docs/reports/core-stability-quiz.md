# Papyrus · Kiểm tra luồng học tập

So sánh với main tại `e3bc0b0`. Phạm vi gồm client, test, prompt Gemini và mã SQL trong Git. Không kết nối cơ sở dữ liệu thật, chạy migration, triển khai hàm hay push.

## Kết quả cục bộ

| Kiểm tra | Trước | Sau |
|---|---|---|
| TypeScript và ESLint --quiet | Qua | Qua |
| Jest trong thư mục dự án | 49/50 bộ, 162 test đã chạy | 56/56 bộ, 189 test qua |
| Release guard | 3/3 | 4/4 |
| Kiến trúc | 5/5 | 5/5 |
| Expo export web offline | Chưa đo | Qua, Metro có cảnh báo phân giải expo-router |
| Maestro | 1 kịch bản có sẵn | 5 tệp YAML đọc được, chưa chạy trên app |

## Khi đọc thay đổi

- **Tạo đề** — HTTP 5xx từng tự sinh câu bằng quy tắc. Giờ người dùng chọn tạo cơ bản trên thiết bị, sau khi đăng nhập, hoặc thử AI lại. Câu AI, cục bộ và thủ công được đánh dấu trong trình duyệt câu hỏi. Câu cũ thiếu nguồn vẫn mở được. Đề thiếu câu có trạng thái partial và được giữ khi dọn hàng đợi. Mỗi lần chủ động thử lại có thể dùng quota mới. Request ID trùng bị RPC cũ từ chối. Chưa xác minh chi phí trên dịch vụ thật.
- **Chất lượng** — kiểm tra lựa chọn, chỉ số, nội dung rỗng, dấu hiệu placeholder, Unicode và câu tương tự. Trích dẫn không khớp tạo cảnh báo. Các quy tắc này vẫn có thể bỏ sót lỗi kiến thức, nhận nhầm câu tương tự hoặc bỏ qua công thức trông giống HTML. Tạo cục bộ giới hạn 15 câu điền từ, không bảo đảm phân cấp độ khó.
- **Tài liệu** — trước đây tệp bị cắt ở 3,8 MB và văn bản có thể bị cắt ở 30.000 ký tự. Màn quét đọc văn bản từ tệp tối đa 20 MB, cho sửa nội dung dài, chặn tiếp tục ngoài 24–30.000 ký tự. Luồng đính kèm base64 từ chối tệp trên 3,8 MB. PDF còn phụ thuộc trình trích xuất đơn giản, có thể thiếu trang, ký tự hoặc công thức. Kiểm tra và bổ sung bằng OCR.
- **Làm bài** — chỉ chế độ tuần tự ghi và xóa tiến độ dài hạn. Đổi chế độ tạo phiên riêng. Hết giờ không chọn đáp án vẫn đi tiếp được. Khóa thao tác đồng bộ chặn chấm hai lần. Khi lưu thất bại giữ ID lượt làm và cho thử lại. Bố cục cũ được giữ nguyên.
- **Đồng bộ** — chặn ghi lùi tiến độ cùng lượt theo thời gian, chặn đọc lỗi biến thành hàng đợi rỗng, tạo lại màn quét và làm bài khi đổi chủ tài khoản. Dữ liệu nháp hỏng cần khôi phục riêng nếu không đọc được. Cần thử đồng bộ thật khi đổi tài khoản giữa lúc ghi.
- **Phòng đấu** — bỏ phòng, bảng điểm và đáp án thay thế khi chưa có dữ liệu. Chờ xác nhận tham gia, lọc sự kiện cũ và câu trả lời trùng. Đồng bộ lại từ host. Các thiết bị cần cùng phiên bản do có thông tin vòng trong gói trả lời. Host vẫn giữ trạng thái trận qua Realtime, chưa có máy chủ phân xử độc lập. Chưa xác nhận chuyển host, khôi phục khi mất mạng lâu hoặc tính công bằng khi đồng hồ lệch.
- **Jest** — bộ test chỉnh bài đăng tải chuỗi phụ thuộc native qua composition/social khiến jest-expo không tìm được đường dẫn module. Cô lập adapter trong bộ test đó. Chưa xác định riêng ảnh hưởng của tên thư mục Unicode. Test này không kiểm chứng upload hoặc push native.

## SQL cần duyệt trước khi triển khai

1. Đối chiếu lịch sử migration trên môi trường đích. Với cài mới, bản 202611280001 đã bỏ toàn bộ dữ liệu mẫu và thao tác đặt lại mật khẩu. Nếu bản cũ đã chạy, sửa tệp không đảo ngược dữ liệu. Không chạy lại tệp cũ. Xác định tài khoản bị ảnh hưởng, kiểm tra nhật ký, thu hồi phiên và xử lý thông tin đăng nhập đã lộ theo quy trình quản trị. Bản cũ vẫn nằm trong lịch sử Git. Không tự động xóa tài khoản.
2. Bản 20261217150000 thêm trường origin tùy chọn và cập nhật hai hàm đồng bộ dựa trên bản 202611220002. Kiểm tra định nghĩa RPC thực tế trước khi thay thế để tránh mất thay đổi riêng. Thử bộ đề cũ, cả sáu loại câu hỏi, thao tác offline, xung đột và việc tải lại nguồn trên thiết bị thứ hai. Backend cũ có thể loại bỏ origin khi đồng bộ.
3. Bản 20261217151000 giới hạn RPC tương tác story theo quyền xem và ID người gọi. Kiểm tra hai tài khoản cùng tương tác, tài khoản bị chặn, story riêng tư, đã hết hạn, ẩn danh và gỡ reaction. Xác nhận dữ liệu người khác không đổi. Client không ghi đè cả hàng nếu RPC từ chối.
4. Chỉ rà soát tĩnh. Trước phát hành cần bản sao lưu, thử trên staging độc lập và kiểm tra quyền của khách, chủ sở hữu, người ngoài và admin. Kiểm tra profile qua directory, URL công khai trong papyrus-media, ảnh chat riêng tư và quyền đọc theo thành viên. Xem mục 8 trong docs/release/RUNBOOK.md trước mọi backfill. Không chạy backfill trong đợt này.
5. Prompt cloud thay đổi trong gemini-stream.ts chỉ có hiệu lực khi triển khai hàm generate-questions. Thử bộ tài liệu có đáp án chuẩn bằng tiếng Việt và tiếng Anh ở ba độ khó trước khi mở beta.

## Checklist nghiệm thu

- [ ] Android và iOS trên bản thử riêng, kiểm tra từ chối camera, OCR nhiều trang, đổi thứ tự, chụp lại, bàn phím và quay lại khi nhập dở.
- [ ] Web, Android và iOS thử TXT, MD, DOCX, PDF scan, PDF chữ, tệp hỏng, văn bản dưới 24 và trên 30.000 ký tự.
- [ ] Dùng tài khoản thử, mô phỏng 401, 429, 503, ngắt stream, hủy, mở lại, tạo bù, lưu và kiểm tra quota. Không dùng tài liệu cá nhân.
- [ ] Chạy 5 flow e2e/maestro với APP_ID, APP_SCHEME và RUN_ID riêng từng lần. Hai flow AI cần backend kiểm thử trả đúng fixture ghi đầu tệp. Máy hiện thiếu Maestro và ADB.
- [ ] Kiểm tra tuần tự → tính giờ → trở về, thoát nền, mất mạng khi lưu, XP, lịch sử và ôn câu sai. Thử đổi tài khoản giữa lúc lưu và chỉnh cùng bộ đề trên hai máy.
- [ ] Thi đấu hai máy với mã sai, biệt danh trùng, phòng đầy, trả lời đồng thời, mất kết nối, host rời phòng, kết quả cuối và chơi lại.

Ưu tiên tiếp theo là chạy test tích hợp trên staging được phép và thiết bị thật. Các kiểm tra cục bộ chưa xác nhận hành vi production.

## Commit thực hiện trước báo cáo

- `6d62a00` fix(db): remove demo provisioning and password resets from fresh installs
- `7f8953c` test(db): guard media migration against account writes
- `5d2735b` test(social): isolate store edits from native media and notification adapters
- `58b624a` feat(ai): ground difficulty and distractors in document evidence
- `2c75474` fix(home): remove unverified five-second generation promise
- `1b5bc1f` feat(quiz): validate generated choices and normalize Vietnamese duplicates
- `2721728` fix(ai): keep provider failures visible and count only accepted stream items
- `90971bc` fix(quiz): limit local cloze exercises to distinct source material
- `d26a99e` feat(sync): persist optional question origin in SQLite and cloud set contract
- `0177a63` feat(quiz): offer explicit offline exercises and label question origins
- `36f8522` fix(study): isolate sequential saves and allow advancing after timeout
- `770b182` fix(rooms): require confirmed joins and remove fabricated lobby and score data
- `a06860a` fix(multiplayer): scope answers to live rounds and guard duplicate scoring
- `1a6333e` fix(drafts): preserve explicit local method and support legacy questions
- `a706083` fix(multiplayer): cancel initial question fetch on early exit
- `9d5d184` fix(import): preserve pasted text and reject damaged or truncated attachments
- `ee7a0c6` fix(study): expire timed answers by wall clock and isolate account transitions
- `7cb6b58` fix(drafts): prevent failed reads from overwriting the generation queue
- `2ba695c` fix(leaderboard): reconcile host snapshots instead of broadcasting player advances
- `05ed43f` test(multiplayer): cover unknown rooms, duplicate events and stale scores
- `245ec8b` fix(quiz): prevent secondary generate action from clearing reviewed answers
- `0f8d5fd` test(e2e): cover manual study, restore, mode isolation and AI retry journeys
- `e162175` fix(stories): scope reactions to the signed-in viewer and respect RPC denial
- `f326546` feat(review): flag unverifiable quotations and explain retry quota
- `b11b890` fix(sync): ignore older offline progress for the same attempt
- `678a473` fix(study): avoid duplicate level-up effects and clear timers on exit
- `8654130` test(ai): verify cancellation and zero provider calls in local mode
- `9aeb0a8` fix(queue): keep partial drafts when clearing finished generations
- `7bea52e` test(queue): isolate partial cleanup assertions from cancellation scenario

## Tệp thay đổi ngoài báo cáo

- `e2e/maestro/ai-retry.yaml`
- `e2e/maestro/ai-review.yaml`
- `e2e/maestro/core-study.yaml`
- `e2e/maestro/restore-study.yaml`
- `e2e/maestro/timed-isolation.yaml`
- `scripts/release.test.cjs`
- `src/app/ai-quiz/index.tsx`
- `src/app/create/generate.tsx`
- `src/app/create/scan.tsx`
- `src/app/multiplayer/host/[roomCode].tsx`
- `src/app/multiplayer/leaderboard/[roomCode].tsx`
- `src/app/multiplayer/lobby/[roomCode].tsx`
- `src/app/multiplayer/question/[roomCode].tsx`
- `src/app/multiplayer/results/[roomCode].tsx`
- `src/app/study/[setId].tsx`
- `src/core/database/sqlite.native.ts`
- `src/core/domain/models.ts`
- `src/core/i18n/index.ts`
- `src/features/ai-quiz/services/documentTextExtractor.test.ts`
- `src/features/ai-quiz/services/documentTextExtractor.ts`
- `src/features/multiplayer/services/game.api.ts`
- `src/features/multiplayer/services/kahootSync.test.ts`
- `src/features/multiplayer/services/room.api.ts`
- `src/features/multiplayer/services/socket.ts`
- `src/features/multiplayer/state/useMultiplayerStore.ts`
- `src/features/quiz-generation/data/edgeFunctionClient.test.ts`
- `src/features/quiz-generation/data/edgeFunctionClient.ts`
- `src/features/quiz-generation/data/generationJobStorage.test.ts`
- `src/features/quiz-generation/data/generationJobStorage.ts`
- `src/features/quiz-generation/data/localQuizSynthesizer.test.ts`
- `src/features/quiz-generation/data/localQuizSynthesizer.ts`
- `src/features/quiz-generation/domain/generationJobs.test.ts`
- `src/features/quiz-generation/domain/generationJobs.ts`
- `src/features/quiz-generation/domain/parseGeneratedQuestions.ts`
- `src/features/quiz-generation/domain/quality.test.ts`
- `src/features/quiz-generation/domain/quality.ts`
- `src/features/quiz-generation/domain/streamingQuestionParser.ts`
- `src/features/scan-ocr/data/documentSource.ts`
- `src/features/social/__tests__/fullPostEditAndStoryRing.test.ts`
- `src/features/social/data/socialCloudRepository.ts`
- `src/features/study/domain/sessionPolicy.test.ts`
- `src/features/study/domain/sessionPolicy.ts`
- `src/features/sync/data/deviceLearning.test.ts`
- `src/features/sync/data/deviceLearning.ts`
- `src/features/sync/domain/cloudSets.ts`
- `supabase/functions/_shared/gemini-stream.ts`
- `supabase/migrations/202611280001_media_storage_cover_and_real_users.sql`
- `supabase/migrations/20261217150000_question_origin.sql`
- `supabase/migrations/20261217151000_story_engagement_scope.sql`

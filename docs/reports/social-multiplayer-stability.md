# Papyrus · Social & Multiplayer

## Kiến trúc tại dev 7320911

- Auth xác định tài khoản. Layout gắn phiên với Zustand, subscription và bộ nhớ local. Social v3 chứa hồ sơ, feed, quan hệ và chat. Community v1 chứa story, bài cũ và nhóm. Hai store cùng giữ nội dung, cần phân vùng theo người xem.
- Supabase cung cấp snapshot và RPC. Trạng thái local có thể lạc hậu sau lỗi, thay đổi quyền hoặc đổi tài khoản. Broadcast cộng đồng cần tránh đưa nội dung riêng lên kênh dùng chung.
- Multiplayer PIN trong services/room.api.ts và game.api.ts do host quản lý, truyền sự kiện qua Realtime và có snapshot trên máy. Trước đợt này có fallback bộ câu hỏi, chấm theo nickname, thời gian resume cố định và cờ connected mặc định đúng.
- Room Battle có luồng RPC riêng. RankedDuelArena có ghép cặp nhưng điểm đối thủ được mô phỏng ở client. Không thể coi kết quả này là bằng chứng xếp hạng.
- Baseline cục bộ qua TypeScript, lint, Jest 189/189, release 4/4 và kiến trúc 5/5. Không giả định migration đợt 1 đã triển khai.

## Phạm vi và nguồn dữ liệu

Nhánh local `feat/social-multiplayer-stability` dựa trên `dev` 7320911. Đối chiếu [báo cáo đợt 1](core-stability-quiz.md). Không push, không kết nối DB thật, không thực thi SQL, không deploy, không gửi tin hay push thật. Không thay SDK, thư viện, icon, 3D hoặc giao diện chấm bài.

| Luồng | Nguồn và đường truyền | Lưu tại máy và giới hạn |
|---|---|---|
| Auth, hồ sơ, học tập | Supabase Auth, profiles, get_social_profile, scholar_directory, sync_user_progress | Zustand và persist theo UID, cache cá nhân không xác nhận quyền quản trị. Guest riêng. |
| Feed, quan hệ, story | social_posts, social_stories, social_follows, social_friend_requests, social_user_relations và RPC tương tác | Social và Community có dữ liệu chồng lấn. AsyncStorage giữ lát dữ liệu theo tài khoản. Broadcast báo cần tải lại theo quyền người xem. |
| Chat | ensure_chat_conversation, chat_conversations, chat_conversation_members, chat_messages, postgres_changes, Storage papyrus-chat | Cache hội thoại, UUID tin, trạng thái gửi và last_read_at. Nháp gắn người dùng và cuộc chat. URL ký chỉ để hiển thị tạm thời. |
| Thông báo | Bản ghi người nhận trên Supabase, Realtime, send-user-notification-push | Badge và trạng thái đọc theo tài khoản. Kiểm tra đích khi mở từ native. |
| PIN | Host giữ liveRooms, phát qua kahoot-live theo mã phòng. Máy khác nhận snapshot | Timer, listener và phiên trong bộ nhớ. Có snapshot local cho kết quả, không phục hồi host đang chơi sau khi tắt tiến trình. |
| Battle, duel | Room Battle dùng RPC độc lập. RankedDuelArena chỉ có thông tin ghép cặp, không có luồng điểm đối thủ đáng tin cậy | Luyện tập mô phỏng không quyết định ELO. Chặn quyết toán lặp theo mã trận trên máy, chưa có bảo đảm liên thiết bị. |

## Lỗi tìm thấy, nguyên nhân và xử lý

| Mức | Dấu hiệu và nguyên nhân | Thay đổi trong source |
|---|---|---|
| P0 | Phản hồi bootstrap, profile hoặc hydrate về trễ, store dùng chung giữa các phiên | Kiểm tra chủ phiên, phân vùng cache, gỡ subscription và bỏ phản hồi cũ. Loại role từ user metadata, kiểm tra lại ID và quyền admin. |
| P0 | Client có thể gửi tier lên RPC tiến độ, RPC duel nhận kết quả client | Giữ chữ ký tiến độ nhưng bỏ tier đầu vào, thu hồi quyền gọi RPC duel cũ trong SQL chờ triển khai. |
| P0 | PIN có thể dùng đề mẫu, người chơi chưa xác nhận, trùng tên hoặc thao tác lặp | Kiểm tra bộ đã chọn, đáp án, cấu hình. Khóa tạo và vào phòng đồng thời. Đợi snapshot có ID của người chơi rồi mới xác nhận. Dọn kênh khi thất bại. |
| P0 | Sự kiện cũ, kết nối giả, chấm theo tên, resume thời lượng cố định | Dùng phiên, revision, chỉ số câu, playerId, deadline, ACK, điều kiện chuyển trạng thái và retry giới hạn. |
| P0 | Tin nhắn lẫn cache, gửi lại thiếu định danh ổn định, media có URL tạm | Kiểm tra thành viên, UUID xuyên suốt, đối chiếu bản ghi và Realtime. Khôi phục lần gửi gián đoạn dưới dạng có thể thử lại. Siết roster direct trong SQL. |
| P0 | Broadcast chở nội dung ngoài phạm vi xem, snapshot có thể ghi đè tương tác của người khác | Chỉ báo thay đổi, lấy lại theo quyền. SQL khóa hàng, hợp nhất theo auth.uid(), kiểm tra chặn và quyền trả lời. |
| P1 | Điểm đối thủ giả lập có thể tác động ELO, kết quả màn hình khác có thể tái sử dụng | Tách bot, không quyết toán trận mô phỏng. Kiểm tra người chơi, điểm và thứ tự trước khi nhận bảng, lọc kết quả theo PIN. |
| P1 | Lỗi đăng, sửa, xóa và yêu cầu quan hệ có thể để lại trạng thái lạc quan | Chờ kết quả ghi, hoàn tác bản thay đổi tương ứng, giữ mã yêu cầu khi gửi lại, tránh gửi chéo. |
| P1 | Story lưu bản cũ trong modal và tiếp tục phát khi vào nền | Dùng danh sách hiện hành, loại slide hết hạn hoặc bị thu hồi, dọn timer và dừng khi vào nền. |
| P1 | Thông báo lặp hoặc sai đích sau đổi tài khoản | Chống trùng theo sự kiện và người nhận, đối chiếu nội dung, giới hạn route hợp lệ. |
| P2 | Tìm kiếm trả kết quả cũ, tên tiếng Việt khó khớp, report không đợi xác nhận | Chuẩn hóa tìm kiếm, trì hoãn và hủy truy vấn cũ, chặn ghi lặp, kiểm tra kết quả báo cáo. |

### Realtime, tính điểm và trải nghiệm

- Phòng chờ cho phép host cấu hình. Vào live mở câu, pause chặn đáp án, resume giữ thời gian còn lại. Đóng câu trước khi công bố điểm, sau đó chuyển câu hoặc kết thúc. Chơi lại tạo session khác. Host kiểm tra thành viên, câu, phiên, đáp án, thời hạn và lần gửi trước. Đúng nhận 500–1000 theo thời gian tại host, sai hoặc không trả lời nhận 0. Đồng điểm sắp theo playerId. Không dùng nickname để cộng điểm.
- Tín hiệu kết nối từ subscription. Khi ngắt, hiển thị trạng thái, khóa thao tác cần mạng, thử lại theo khoảng tăng dần và cho thử thủ công. Đồng bộ lại điểm, câu và ID đã trả lời. Snapshot ẩn đáp án, giải thích và câu chưa mở. **Broadcast vẫn truyền gói nộp đáp án**, chưa xác thực chữ ký host hay danh tính từng người gửi. Chỉ nên thử trong nhóm tin cậy.
- Chat phân biệt đang gửi, lỗi và đã lưu. Chưa khẳng định đã giao nếu chỉ nhận ACK ghi. Dùng trang lịch sử theo cursor, giới hạn 40 tin mỗi trang, theo dõi đọc đúng hội thoại. Kiểm tra loại và dung lượng, dùng tham chiếu papyrus-chat, làm mới URL trước hết hạn. Bỏ mô phỏng ghi âm thành công. Không di chuyển hay xóa tệp cũ.
- Feed tải tối đa 100 bài mỗi snapshot và chia hiển thị tại máy. Chưa có cursor xuyên toàn bộ lịch sử feed. Không có phép đo FPS hay RAM. Chưa xác minh toàn bộ bản dịch, bàn phím, safe area và kích thước màn hình.

## Ma trận quyền cần nghiệm thu

Đây là chính sách dùng để đối chiếu source và thử trên staging. Không phải kết quả chạy RLS. “Theo quyền” phụ thuộc audience, vòng đời, quan hệ, thành viên nhóm và quyền phản hồi. “Thường” áp dụng cùng điều kiện như người dùng đăng nhập. Người bị chặn là cặp tài khoản liên quan. Moderator và admin chỉ sử dụng nghiệp vụ quản trị được cấp riêng.

| Đối tượng | Guest | Đăng nhập | Chủ | Bạn | Theo dõi đã duyệt | Không theo dõi | Bị chặn | Moderator | Admin |
|---|---|---|---|---|---|---|---|---|---|
| Hồ sơ công khai | Công khai | Công khai | Sửa trường cho phép | Công khai | Công khai | Công khai | Ẩn | Thường | Thường |
| Hồ sơ riêng | Tối thiểu | Tối thiểu | Xem, sửa | Xem | Xem | Tối thiểu nếu không là bạn | Ẩn | Thường | Thường |
| Bài | Công khai nếu được cấp | Theo quyền | Sửa, xóa | Theo quyền | Theo quyền | Theo quyền | Ẩn | Theo phạm vi | Theo phạm vi |
| Bình luận | Đọc theo bài | Theo bài và quyền trả lời | Sửa của mình | Theo quyền | Theo quyền | Theo quyền | Cấm | Theo phạm vi | Theo phạm vi |
| Story | Theo quyền đọc | Theo quyền, hạn | Quản lý | Theo quyền | Theo quyền | Theo quyền | Cấm | Thường | Thường |
| Reaction | Cấm ghi | Của mình | Của mình | Theo quyền | Theo quyền | Theo quyền | Cấm | Thường | Thường |
| Hội thoại | Cấm | Thành viên | Thành viên | Thành viên | Thành viên | Thành viên | Cấm direct | Thường | Thường |
| Tin nhắn | Cấm | Thành viên | Gửi đúng UID | Thành viên | Thành viên | Thành viên | Cấm direct | Thường | Thường |
| Tệp chat | Cấm | Thành viên | Theo hội thoại | Thành viên | Thành viên | Thành viên | Cấm direct | Thường | Thường |
| Thông báo | Cấm | Người nhận | Đánh dấu đọc | Người nhận | Người nhận | Người nhận | Chặn sự kiện liên quan | Thường | Thường |
| Lời mời | Cấm | Hai bên | Gửi hoặc hủy | Không lặp | Hai bên | Hai bên | Cấm | Thường | Thường |
| Báo cáo | Cấm | Gửi của mình | Theo chính sách | Thường | Thường | Thường | Theo chính sách | Đúng quyền | Đúng quyền |
| Bảng điểm | Theo chế độ | Theo chế độ | Không tự ghi ELO | Thường | Thường | Thường | Kiểm tra từng chế độ | Thường | Thường |

## SQL và triển khai sau này

**Chỉ tạo source và kiểm tra tĩnh.** Đã đọc các hàm, grant, trigger, auth.uid(), soát cặp ngoặc, delimiter và khai báo search_path. Chưa xác nhận biên dịch PostgreSQL, RLS thực tế, schema drift hoặc hành vi đồng thời. Không chạy cả SQL test.

1. Trước khi triển khai, kiểm kê lịch sử thật và sao lưu staging. Đối chiếu schema chat, Storage, profile và notification từ tháng 11, 10/12, 15/12 cùng các migration 17/12 từ 120000 đến 151000 theo timestamp. Đặc biệt kiểm tra `20261217151000_story_engagement_scope.sql` và các chính sách cũ có thể cấp quyền rộng. Không giả định đã áp dụng.
2. `20261217152000_scoped_post_engagement.sql` thêm hàm hợp nhất và thay RPC ghi tương tác. Thiếu danh sách người được trả lời dạng selected trong schema, từ chối khi không xác nhận được. Cần thử poll và comment lồng nhau với client cũ.
3. `20261217153000_social_relationship_guards.sql` bảo vệ chuyển trạng thái quan hệ, chặn hai chiều, direct chat, quyền profile, moderation và duel. Kiểm kê cặp chat trùng, roster khác hai người và quan hệ chéo trước khi áp dụng. Không tự xóa dữ liệu tồn đọng.
4. `20261217154000_progress_membership_boundary.sql` giữ giao diện sync_user_progress, không nâng hạng thành viên từ tham số client. Điểm tích lũy cá nhân vẫn nhận dữ liệu từ client, không dùng làm chứng cứ xếp hạng.
5. Sau khi có phép trên staging, chạy riêng SQL regression `social_multiplayer_permissions.sql`, `platform_and_rag.sql` và suite hiện có với fixture cô lập. Kiểm tra kỹ role, grant cột, tài khoản bị khóa, metadata tệp và quyền truy cập sau khi chặn. Dừng phát hành khi có lỗi. Chuẩn bị phương án rollback đã kiểm tra trên bản sao.
6. Không có Edge Function mới hoặc sửa trong đợt này. Đối chiếu phiên bản `send-user-notification-push` hiện hành, xác thực người gọi và giới hạn sự kiện do người gọi tạo. Dùng sink giả để kiểm tra token đổi chủ, thu hồi, preferences, cold start và nhiều thiết bị. Không chạy backfill media.

Triển khai đồng bộ client tương thích trên staging trước khi thu hồi API cũ. Client cũ ghi roster trực tiếp, cập nhật profile ngoài allowlist hay gọi record_duel_result có thể nhận lỗi. Không trộn bản PIN cũ thiếu session/revision với bản mới. Không nâng phiên bản giữa trận.

## Kiểm thử

| Kiểm tra | dev 7320911 | Kết quả cuối cục bộ |
|---|---|---|
| npm run typecheck | Đạt | Đạt |
| npm run lint -- --quiet | Đạt | Đạt |
| npm test -- --watchman=false | 56 suite, 189 test | 59/59 suite, 206/206 test |
| npm run test:release | 4/4 | 4/4 |
| ./scripts/check_architecture.sh | 5/5 | 5/5 |
| git diff --check và git diff --check dev...HEAD | Base sạch | Đạt |
| Expo Web offline | Theo báo cáo đợt 1 đạt | Đạt, có cảnh báo expo-router dùng phân giải tệp dự phòng. Đầu ra ngoài repo. |
| SQL, RLS, Realtime thật, thiết bị | Không dùng làm baseline | Chưa chạy |

### Mức xác minh tiêu chí

- **Đã thử cục bộ** với Jest, fake timers, store độc lập và kênh giả lập. Có kiểm tra PIN không xác nhận, chặn vào lặp, người chơi và câu không hợp lệ, pause/resume, nộp trùng, tính điểm, mất kết nối, gói cũ, bảng lỗi, hủy timer và replay. Có kiểm tra đổi tài khoản, retry tin cùng UUID, từ chối sender giả, hoàn tác bài và quan hệ, tìm kiếm tiếng Việt, media và định tuyến thông báo.
- **Có source, chưa nghiệm thu tích hợp** với quyền xem thực tế, thay đổi profile xuyên màn hình, unread nhiều máy, cache sau thu hồi quyền, upload và gia hạn URL, playback khi background, badge và push, concurrent reaction, quyền moderation. Chưa kết luận không còn lộ dữ liệu hay duplicate trong mọi tình huống.
- **Chưa triển khai đầy đủ** gồm cấp PIN duy nhất trên toàn hệ thống, xác thực player bằng backend, chống giả mạo broadcast, phục hồi sau khi kill app, chuyển host, lưu kết quả PIN tập trung, đấu hạng người thật và quyết toán ELO đúng một lần trên nhiều thiết bị. Khi ghép cặp thật chưa có luồng đồng bộ, báo chưa hỗ trợ thay vì giả điểm. Chưa bảo đảm đồng bộ toàn bộ thao tác admin cũ vốn chỉ tác động local.
- **Cần quyết định nghiệp vụ** cho phép cùng tài khoản chơi trên hai máy hay không, cách xử lý hòa, bỏ cuộc và thời gian chờ host, xử lý lịch sử chat sau block, phạm vi moderator và selected replies.

### Checklist thiết bị

Dùng [fixture, bước thực hiện và điều kiện đạt](../../e2e/social-multiplayer-staging.md). Chưa chạy Maestro hay đánh dấu đạt trên staging.

- [ ] Đăng nhập A, đăng xuất, vào B và kiểm tra cache.
- [ ] Tạo, sửa, tương tác, tải lại và xóa bài.
- [ ] Đăng story, xem, reaction, trả lời và hết hạn.
- [ ] Hai chiều chat, mất ACK, unread và attachment.
- [ ] Hai thiết bị chơi đủ trận PIN và đối chiếu kết quả.
- [ ] Ngắt mạng, pause, reconnect và mất host.
- [ ] Replay tách phiên và bỏ qua gói cũ.
- [ ] Chuyển riêng tư, block, unblock và kiểm tra quyền backend.

## Quyết định phát hành và đợt 3

Có thể demo logic cục bộ và luyện tập trong môi trường kiểm soát. Chưa duyệt demo online công khai hay beta. Điều kiện tiếp theo là xác thực schema và RLS trên staging, chạy tám luồng trên hai máy, rà lại media, notification và UI hẹp. Đợt 3 ưu tiên máy chủ xác nhận thành viên, deadline, đáp án và kết quả theo ID trận duy nhất. Sau đó xử lý phục hồi host, đối soát ELO, lịch sử feed theo cursor và đo hiệu năng trên máy yếu.

## Commit local theo thứ tự

Danh sách đến bản code đã kiểm thử. Commit đóng báo cáo tự tham chiếu qua `git log -1 --format="%h %s" -- docs/reports/social-multiplayer-stability.md` tại thời điểm bàn giao.

- 0599ff7 docs(audit): map social ownership and multiplayer authority
- 237492f fix(auth): isolate social caches and discard stale account hydration
- 9102e54 fix(privacy): broadcast feed invalidations and reload through viewer permissions
- 5617a2a fix(rooms): reject invalid quiz and lobby changes instead of substituting seed content
- 816d018 fix(realtime): track subscription status and bound channel retries
- 15ba11e fix(rooms): bind admission to player IDs and retry missing host snapshots
- b22e66e fix(multiplayer): validate host transitions, freeze deadlines and settle answers once per player
- e416f17 fix(realtime): scope room events and snapshots, redact answer keys and reset on exit
- f642a8c feat(multiplayer): reconcile confirmed answers, scores and room state on reconnect
- f6912ec fix(lobby): handle departures, rejected joins and offline host controls
- 6b483f2 fix(elo): separate simulated duels from ranked settlement and deduplicate battle rewards
- ee03b9a fix(chat): reconcile pending sends, membership and retries without simulated delivery
- 3a84040 fix(inbox): scope drafts, read receipts and history pagination to the visible conversation
- 7af63f1 fix(media): validate chat uploads and renew scoped preview URLs
- fdebfc7 fix(community): await post writes, roll back failures and merge engagement per actor
- 05b9405 fix(stories): await publishing, enforce scoped engagement and pause playback in background
- 6b3a113 fix(friends): bind relationship changes to the viewer and invalidate blocked profiles
- 3c03f56 fix(rls): guard social transitions, direct membership and unverified score writes
- bb61abb fix(notifications): isolate receipts and route verified native responses without duplicate alerts
- 77ac16c fix(auth): reject stale bootstrap, metadata roles and outdated admin verification
- 87c9e08 fix(social): order profile writes, cancel stale search and confirm moderation reports
- 4fba11d fix(realtime): discard reordered events and verify two-client recovery and replay
- 87eb083 fix(profile): isolate progress snapshots and keep tier and rating server-owned
- 3ebf77a fix(chat): surface connectivity and recover interrupted sends across account switches
- e1b3209 fix(rooms): serialize admission and release unanswered PIN subscriptions
- 18de5c8 fix(stories): drop revoked slides and expire open viewers without restarting on read
- f293e3b fix(friends): roll back rejected edges and reuse withdrawn request identities
- e3442c2 fix(rooms): preserve typed host names through the admission guard
- 2b95c86 fix(privacy): fail closed on indeterminate reply permission
- 85a1f77 test(e2e): specify isolated two-device fixtures and eight acceptance flows
- 93d93bd fix(leaderboard): reject malformed rankings before revision changes and scope results by PIN

## Tệp thay đổi so với dev

```text
docs/reports/social-multiplayer-stability.md
e2e/social-multiplayer-staging.md
src/__tests__/papyrusV30SocialPlatform.test.ts
src/app/_layout.tsx
src/app/admin.tsx
src/app/battle.tsx
src/app/community.tsx
src/app/index.tsx
src/app/landing.tsx
src/app/messages.tsx
src/app/multiplayer/host/[roomCode].tsx
src/app/multiplayer/join.tsx
src/app/multiplayer/leaderboard/[roomCode].tsx
src/app/multiplayer/lobby/[roomCode].tsx
src/app/multiplayer/question/[roomCode].tsx
src/app/multiplayer/results/[roomCode].tsx
src/app/post/[postId].tsx
src/app/profile.tsx
src/app/user/[userId].tsx
src/composition/platform.ts
src/composition/social.ts
src/core/state/authIsolation.test.ts
src/core/state/useAuthStore.ts
src/core/state/usePapyrusStore.ts
src/features/auth/data/adminAccess.ts
src/features/auth/data/authRepository.ts
src/features/community/data/communityRealtimeAndSearch.ts
src/features/community/presentation/StoryModalViewer.tsx
src/features/community/state/useCommunityStore.ts
src/features/membership/state/useMembershipStore.ts
src/features/multiplayer/data/kahootRealtimeBridge.ts
src/features/multiplayer/domain/models.ts
src/features/multiplayer/domain/shapes.ts
src/features/multiplayer/services/game.api.ts
src/features/multiplayer/services/kahootSync.test.ts
src/features/multiplayer/services/realtimeMatch.test.ts
src/features/multiplayer/services/room.api.ts
src/features/multiplayer/services/socket.ts
src/features/multiplayer/state/useMultiplayerStore.ts
src/features/notifications/data/pushNotifier.ts
src/features/notifications/notificationRoute.test.ts
src/features/notifications/notificationRoute.ts
src/features/notifications/presentation/NotificationBell.tsx
src/features/notifications/state/useNotificationStore.ts
src/features/profile/data/profileCloudSync.ts
src/features/room-battle/components/RankedDuelArena.tsx
src/features/social/__tests__/fullPostEditAndStoryRing.test.ts
src/features/social/data/chatMedia.test.ts
src/features/social/data/chatMedia.ts
src/features/social/data/socialCloudRepository.ts
src/features/social/domain/models.ts
src/features/social/domain/rankingAndPermissions.ts
src/features/social/presentation/AdvancedThreadComposerModal.tsx
src/features/social/state/useSocialStore.ts
src/features/streak/state/useStreakStore.ts
supabase/migrations/20261217152000_scoped_post_engagement.sql
supabase/migrations/20261217153000_social_relationship_guards.sql
supabase/migrations/20261217154000_progress_membership_boundary.sql
supabase/tests/platform_and_rag.sql
supabase/tests/social_multiplayer_permissions.sql
```

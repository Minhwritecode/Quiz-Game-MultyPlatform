# Papyrus · Social & Multiplayer

## Kiến trúc tại dev 7320911

- Auth xác định tài khoản. Layout gắn phiên với Zustand, subscription và bộ nhớ local. Social v3 chứa hồ sơ, feed, quan hệ và chat. Community v1 chứa story, bài cũ và nhóm. Hai store cùng giữ nội dung, cần phân vùng theo người xem.
- Supabase cung cấp snapshot và RPC. Trạng thái local có thể lạc hậu sau lỗi, thay đổi quyền hoặc đổi tài khoản. Broadcast cộng đồng cần tránh đưa nội dung riêng lên kênh dùng chung.
- Multiplayer PIN trong services/room.api.ts và game.api.ts do host quản lý, truyền sự kiện qua Realtime và có snapshot trên máy. Trước đợt này có fallback bộ câu hỏi, chấm theo nickname, thời gian resume cố định và cờ connected mặc định đúng.
- Room Battle có luồng RPC riêng. RankedDuelArena có ghép cặp nhưng điểm đối thủ được mô phỏng ở client. Không thể coi kết quả này là bằng chứng xếp hạng.
- Baseline cục bộ qua TypeScript, lint, Jest 189/189, release 4/4 và kiến trúc 5/5. Không giả định migration đợt 1 đã triển khai.

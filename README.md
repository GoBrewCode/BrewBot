# BrewBot

BrewBot là bảng điều phối công việc cho nhóm agent SLPC (Supervisor → Lead → Peer → QC), chạy cục bộ trên Linux với giao diện web.

Mục tiêu: một yêu cầu từ người dùng trở thành một work item có ID, được giao đúng vai, theo dõi trạng thái thật và nhận kết quả gắn về yêu cầu gốc. Không phải bản sao OpenBot — BrewBot được viết bằng mã riêng, lấy cảm hứng từ các ý tưởng điều phối nhóm agent.

## Lát đầu (mvp-v1)
- Tiếp nhận yêu cầu → work item có ID
- Đọc trạng thái từ nguồn sự thật duy nhất
- Giao đúng một người giữ việc, nhận kết quả

## Chạy
Sắp có ở lát đầu tiên.

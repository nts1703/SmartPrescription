# Đặc tả Yêu cầu API cho Frontend (SmartPrescription)

Tài liệu này mô tả các hợp đồng dữ liệu và hành vi lỗi mà lớp dịch vụ Frontend (`src/services/frontend/*` và `src/services/api-client.ts`) kỳ vọng khi chuyển từ chế độ mô phỏng (`NEXT_PUBLIC_USE_MOCK_API=true`) sang chế độ API thật (`NEXT_PUBLIC_USE_MOCK_API=false`).

## 1. Nguyên tắc chung & Mã lỗi HTTP
- Frontend chuẩn hóa các mã lỗi: `400`, `401`, `403`, `404`, `409`, `413`, `415`, `429`, `500`, `503`.
- Khi gặp `409` (xung đột phiên bản / chưa xác nhận / revision cũ), giao diện yêu cầu người dùng tải lại và xác nhận lại đơn thuốc trước khi phân tích.
- Mọi kết quả phân tích cần kèm thông báo tham khảo y khoa (không thay thế tư vấn bác sĩ/dược sĩ), phân biệt trạng thái xác minh (`VERIFIED` / `CANDIDATE` / `PENDING_REVIEW` / `UNKNOWN`), và không suy diễn kết luận an toàn tuyệt đối khi thiếu dữ liệu hoặc không có cặp tương tác.

## 2. Nhóm Endpoint Luồng Đơn Thuốc & Phân Tích
- `POST /api/prescriptions` (tải ảnh / tạo đơn thuốc / chạy OCR)
- `GET /api/prescriptions` & `GET /api/prescriptions/:id` (lấy chi tiết đơn thuốc + `revision` + trạng thái xác nhận)
- `PATCH /api/prescriptions/:id/draft` (lưu bản nháp chỉnh sửa, tăng `revision`, hủy xác nhận cũ nếu đã xác nhận trước đó)
- `POST /api/prescriptions/:id/confirm` (xác nhận thông tin đơn ở `revision` hiện tại)
- `POST /api/prescriptions/:id/analyze` & `GET /api/prescriptions/:id/analysis` (chạy và lấy kết quả phân tích tương tác, trùng hoạt chất, kiểm tra liều dùng, danh sách mục `UNKNOWN`)

## 3. Nhóm Endpoint Tra Cứu Thuốc, Hồ Sơ & Phiên Khách
- `GET /api/drugs` & `GET /api/drugs/:id` (tìm kiếm theo tên thuốc, hoạt chất, SĐK; lọc dạng bào chế, nhà sản xuất; chi tiết & thuốc cùng hoạt chất)
- `POST /api/guest/session` (khởi tạo/làm mới phiên khách sau khi xác nhận điều khoản; trả `401` khi hết hạn)
- `GET /api/profiles` & `POST /api/profiles` (hồ sơ sức khỏe thành viên)
- `GET /api/medications` & `PATCH /api/medications/:id` (thuốc đang theo dõi)

## 4. Nhóm Endpoint Quản Trị Dữ Liệu Dược (`/admin/*`)
- Phân quyền thực tế do Backend kiểm soát (`401`/`403`).
- Dữ liệu quản trị dược lý (`drugs`, `ingredients`, `aliases`, `drug-ingredients`, `interactions`, `dosage-rules`, `data-sources`, `drug-documents`, `imports`, `reviews`, `data-versions`, `audit-logs`, `feedbacks`) không trả về dữ liệu bệnh án/sức khỏe cá nhân của người dùng.

# SMARTPRESCRIPTION OCR – ROUND 1 HANDOVER

## 1. Thông tin bàn giao

- Dự án: SmartPrescription OCR
- Phạm vi: OCR, Parsing và Drug Matching
- Nhánh phát triển: `fix/ocr`
- Phiên bản làm việc: V5.5 – Round 1 Remediation
- Ngày cập nhật: 13/12/2026
- Baseline: `4f342fe` – V5.4.9
- Trạng thái: Đã hoàn thành Regression và Production Build, chờ nghiệm thu các hạng mục còn tồn tại.

## 2. Mục tiêu cải tiến

- Nâng cao khả năng chuẩn hóa văn bản OCR.
- Khắc phục lỗi nhận diện tiền tố và ký tự nhiễu.
- Bảo toàn dữ liệu OCR gốc.
- Cải thiện xử lý thông tin nhiều dòng.
- Phát hiện dữ liệu mâu thuẫn.
- Khôi phục Normalized Exact Matching.
- Kiểm soát Fuzzy Matching theo bằng chứng.
- Tăng cường kiểm tra chất lượng ảnh.
- Kiểm soát độ tin cậy OCR.
- Duy trì cơ chế xác nhận thủ công.

## 3. Các cải tiến đã triển khai

### 3.1. Source Code Ownership

- Loại bỏ các thay đổi ngoài phạm vi được phân công.
- Bảo toàn lịch sử Git.
- Tạo checkpoint trước khi thực hiện Round 1.
- Ghi nhận các yêu cầu phối hợp trong `INTEGRATION_REQUESTS.md`.

### 3.2. OCR Parser

- Chuẩn hóa ký tự nhiễu đầu dòng.
- Loại bỏ số thứ tự đúng ngữ cảnh.
- Bảo toàn tiền tố số và dấu thập phân.
- Phân biệt dữ liệu RAW và CLEAN.
- Hạn chế nhận diện nhầm thông tin hành chính thành tên thuốc.
- Bảo toàn thứ tự, số dòng và nội dung OCR gốc.
- Không tự động gộp các bản ghi trùng nhau.

### 3.3. Multiline Evidence

- Bảo toàn nội dung các dòng bổ sung được liên kết.
- Ngăn liên kết chéo giữa các bản ghi.
- Tôn trọng ranh giới dòng trống và phân đoạn.
- Tích hợp dữ liệu nhiều dòng vào quá trình phân tích trường.
- Giữ nguyên bằng chứng nguồn phục vụ kiểm tra thủ công.

### 3.4. Structured Field Parser

- Phát hiện các giá trị mâu thuẫn.
- Không kết hợp tùy tiện các dòng dữ liệu không hoàn chỉnh.
- Không tự suy diễn giá trị còn thiếu.
- Duy trì giá trị null đối với trường chưa xác định.
- Không tạo độ tin cậy giả cho từng trường.

### 3.5. Matching Policy

- Khôi phục Exact Matching và Normalized Exact Matching.
- Loại bỏ ứng viên có điểm không hợp lệ.
- Loại bỏ ứng viên có thuộc tính không tương thích.
- Giới hạn tối đa ba ứng viên.
- Loại bỏ ứng viên trùng lặp.
- Duy trì trạng thái AMBIGUOUS khi có nhiều ứng viên.
- Kiểm soát Fuzzy Matching theo điều kiện bằng chứng.
- Không tự động xác nhận kết quả đối sánh.

### 3.6. Image Quality và OCR Worker

- Kiểm tra kích thước ảnh.
- Kiểm tra độ sáng và độ tương phản.
- Bổ sung kiểm tra tính hợp lệ của thông số ảnh.
- Chuẩn hóa giá trị OCR Confidence.
- Cải tiến xử lý lỗi và timeout của OCR Worker.
- Không chuyển độ tin cậy không hợp lệ thành kết quả xác nhận.

## 4. Kết quả Final Regression

| Test suite | Total | Passed | Failed |
|---|---:|---:|---:|
| Backend Regression | 378 | 378 | 0 |
| OCR Regression | 203 | 203 | 0 |
| Matching Regression | 102 | 102 | 0 |
| Tổng lượt kiểm thử | 683 | 683 | 0 |

- Số lượt kiểm thử trùng giữa các bộ: 68.
- Số test không tính trùng giữa ba bộ: 615.
- Tỷ lệ thành công: 100%.
- TypeScript Typecheck: PASS.
- Production Build: PASS.
- Static Page Generation: 47/47.
- Build Exit Code: 0.

Các bộ Confidence và Image Quality mở rộng được thống kê riêng sau khi đối chiếu log cuối cùng.

## 5. Kiểm thử API thực tế

Môi trường: Local Development.

Dữ liệu: Ảnh kiểm thử tổng hợp, không sử dụng thông tin bệnh nhân thật.

| Tiêu chí | Kết quả |
|---|---|
| OCR HTTP Status | 200 |
| OCR Status | COMPLETED |
| Số bản ghi nhận diện | 3/3 |
| Tổng số ứng viên | 7 |
| Số ứng viên tối đa mỗi bản ghi | 3 |
| OCR Confidence tổng thể | 90% |
| Backend Processing Time | 1837 ms |
| Matching Policy | ADAPTIVE_V550_4 |
| Requires Review | true |
| Automatic Confirmation | false |
| Prescription Status | DRAFT |
| Error Code | null |

Kết quả xác nhận khả năng hoạt động của Exact Matching, bảo toàn dữ liệu nguồn và cơ chế kiểm tra thủ công trên mẫu kiểm thử này.

Thời gian xử lý của một mẫu không đại diện cho benchmark hiệu năng tổng thể.

## 6. RX-REAL-04 Synthetic Regression

- Tổng số test: 12.
- Thành công: 12.
- Thất bại: 0.

Phạm vi kiểm thử:

- Loại bỏ ký tự nhiễu đầu tên.
- Bảo toàn nội dung OCR gốc.
- Chuẩn hóa tên tìm kiếm.
- Bảo toàn tiền tố số.
- Bảo toàn dữ liệu nhiều dòng.
- Không tự sinh dữ liệu còn thiếu.
- Không tạo Confidence giả.
- Yêu cầu xác nhận thủ công.

Đây là kiểm thử giả lập, chưa thay thế nghiệm thu trên ảnh RX-REAL-04 thực tế đã được ẩn danh.

## 7. Commit History

| Commit | Nội dung |
|---|---|
| 3f01cfb | Remove out-of-scope changes and document integration requests |
| e166163 | Restore normalized exact matching |
| 43354fd | Isolate fuzzy thresholds and add matching benchmarks |
| 4cf7bf3 | Normalize line prefixes and preserve numeric names |
| 439bcd4 | Preserve multiline raw evidence and numeric parser prefixes |

Các commit bổ sung sẽ được cập nhật sau khi hoàn tất kiểm tra phạm vi staging.

## 8. Remaining Issues and Limitations

| Hạng mục | Trạng thái |
|---|---|
| Exact Matching | Đã kiểm thử |
| Fuzzy Matching trên API thực tế | Chưa nghiệm thu đầy đủ |
| HTTP 429 | Đã quan sát phục hồi sau khi khởi động lại, chưa xác định nguyên nhân gốc |
| Timeout Recovery | Chưa có đầy đủ bằng chứng kiểm thử |
| Image Pixel Limit | Đã đồng nhất 25 MP; 37/37 test PASS; chờ phê duyệt chính sách |
| RX-REAL-04 thực tế | Chờ dữ liệu kiểm thử phù hợp |
| Benchmark hiệu năng | Chưa hoàn tất trên tập mẫu đại diện |
| Production End-to-End | Chưa nghiệm thu đầy đủ |
| Database Environment | Cần xác nhận đúng database và role trước khi tích hợp |
| BUG01–BUG10, OCR-R01–R20 | Chờ đối chiếu từng tiêu chí nghiệm thu |

Không sử dụng kết quả Regression để thay thế nghiệm thu các hạng mục chưa được kiểm chứng.

## 9. Integration Requirements

- Phối hợp với thành viên B về Backend, Authentication, Rate Limit và Database.
- Phối hợp với thành viên C về giao diện OCR Review, thông báo lỗi và hiển thị bằng chứng.
- Tham chiếu `INTEGRATION_REQUESTS.md`.
- Không tự ý thay đổi các module ngoài phạm vi được phân công.
- Không merge vào develop khi chưa được phê duyệt.

## 10. Safety Constraints

- OCR chỉ hỗ trợ nhập liệu và kiểm tra thông tin.
- Matching chỉ cung cấp ứng viên để kiểm tra.
- Không tự động xác nhận thuốc.
- Không suy diễn thông tin còn thiếu.
- Không sử dụng dữ liệu bệnh nhân thật trong tập kiểm thử.
- Không công bố thông tin xác thực hoặc cấu hình bí mật.
- Kết quả kiểm thử phần mềm không phải bằng chứng xác nhận lâm sàng.

## 11. Conclusion

Round 1 đã đạt các kết quả tích cực về OCR Parser, bảo toàn dữ liệu, Exact Matching, Structured Field Parsing và kiểm soát xác nhận thủ công.

Ba bộ Final Regression đạt 683/683 lượt kiểm thử, tương ứng 615 test không tính trùng. TypeScript và Production Build đều thành công.

Phiên bản hiện tại sẵn sàng để nhóm trưởng tiếp tục review kỹ thuật. Các hạng mục còn thiếu bằng chứng phải được kiểm thử bổ sung trước khi xác nhận nghiệm thu toàn bộ Round 1.
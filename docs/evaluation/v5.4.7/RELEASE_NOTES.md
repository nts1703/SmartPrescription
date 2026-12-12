# SmartPrescription OCR – Release V5.4.7

## 1. Mục tiêu phiên bản

Nâng cao chất lượng nhận diện văn bản OCR, cải thiện khả năng trích xuất dữ liệu có cấu trúc, kiểm soát chất lượng ảnh đầu vào và xây dựng bộ công cụ đánh giá thực nghiệm có khả năng tái lập.

## 2. Các cải tiến chính

- Kiểm tra chất lượng ảnh trước khi thực hiện OCR.
- Áp dụng phương pháp Adaptive OCR V534.
- Tách tên khỏi các thông tin khác trong dòng văn bản.
- Phân biệt ngữ cảnh số lượng và hàm lượng.
- Kiểm tra tính nhất quán giữa giá trị số lượng và đơn vị.
- Bảo toàn văn bản OCR gốc.
- Duy trì yêu cầu xác nhận thủ công.
- Xây dựng các chương trình Benchmark và Regression Test.

## 3. Kết quả thực nghiệm đã xác nhận

| Chỉ số | Kết quả |
|---|---:|
| Dataset ảnh tổng hợp | 50 ảnh |
| Điều kiện hình ảnh | 5 |
| Tổng lượt đánh giá OCR | 150 |
| Quality Gate Expectation Match | 100% |
| Raw OCR Parser F1-score | 88,15% |
| Preprocessed OCR Parser F1-score | 87,64% |
| Adaptive OCR Parser F1-score | 99,33% |
| Adaptive OCR Parser F1 trên ảnh hợp lệ | 100% |
| Structured Field Dataset | 100 mẫu |
| Tổng lượt đánh giá trường | 900 |
| Field Accuracy trước tối ưu | 99,33% |
| Field Accuracy sau tối ưu | 100% |
| Exact Record Rate sau tối ưu | 100% |
| Raw Text Preservation | 100% |
| Review Coverage | 100% |

## 4. Các nội dung chờ xác nhận cuối cùng

- Kết quả CER và WER.
- Báo cáo đánh giá tích hợp Offline Replay.
- Kiểm thử hồi quy toàn bộ Backend.
- Production Build.
- Kiểm thử chức năng website.
- Git Commit và Version Tag.

## 5. Giới hạn của hệ thống

Kết quả thực nghiệm được thu thập trên dữ liệu tổng hợp và không đại diện cho toàn bộ đơn thuốc thực tế, đặc biệt là đơn thuốc viết tay.

Một số trường dữ liệu chưa có đủ mẫu dương để đánh giá toàn diện khả năng trích xuất.

Hệ thống hỗ trợ số hóa và rà soát thông tin, không thay thế chuyên môn của bác sĩ hoặc dược sĩ.

## 6. Hướng phát triển

- Mở rộng Dataset kiểm thử.
- Đánh giá trên nhiều kiểu bố cục và chất lượng ảnh.
- Bổ sung mẫu kiểm thử có cấu trúc đa dạng.
- Cải thiện khả năng nhận diện chữ viết tay.
- Tăng cường kiểm thử tích hợp API và giao diện.
- Nâng cao khả năng truy xuất nguồn gốc dữ liệu.
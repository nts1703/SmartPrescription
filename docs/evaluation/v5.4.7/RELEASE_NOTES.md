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

## 4. Kết quả đánh giá tích hợp và so sánh OCR

### 4.1. Đánh giá tích hợp Offline Replay

- Tổng số ảnh kiểm thử: 50.
- Số ảnh được chấp nhận: 40.
- Số ảnh bị từ chối đúng chính sách: 10.
- Tỷ lệ kết quả đúng kỳ vọng: 100%.
- Số tên được trích xuất chính xác trên ảnh hợp lệ: 120/120.
- Precision, Recall và F1-score trên ảnh hợp lệ: 100%.
- Số trường phát sinh ngoài kỳ vọng: 0.
- Thời gian xử lý trung bình ước tính: 426,27 ms.
- P95 thời gian xử lý ước tính: 620,03 ms.

### 4.2. So sánh các phương pháp OCR

| Phương pháp | CER (%) | WER (%) | F1-score (%) | Thời gian TB (ms) |
|---|---:|---:|---:|---:|
| Raw OCR | 23,0371 | 34,2274 | 88,1481 | 301,32 |
| Preprocessed OCR | 24,1672 | 33,5277 | 87,6404 | 329,68 |
| Adaptive OCR V534 | 3,5550 | 16,3265 | 99,3333 | 570,14 |

So với Raw OCR, Adaptive OCR giảm tương đối khoảng 84,57% tỷ lệ lỗi ký tự và 52,30% tỷ lệ lỗi từ.

### 4.3. Giới hạn thực nghiệm

Đánh giá tích hợp sử dụng kết quả của các công đoạn đã lưu, không phải phép đo trực tiếp toàn bộ luồng API. Các kết quả chỉ phản ánh hiệu năng trên bộ dữ liệu tổng hợp.

### 4.4. Trạng thái nghiệm thu

### Final Verification and Acceptance

| Verification Item | Result |
|---|---|
| TypeScript Typecheck | PASS |
| Backend Regression Tests | PASS |
| Image Quality Benchmark | PASS |
| OCR Parser Benchmark | PASS |
| Structured Fields Benchmark | PASS |
| End-to-End Offline Replay | PASS |
| Production Build | PASS |
| Static Page Generation | 47/47 |
| Development Authentication | PASS (4/4 recovery checks) |
| Development Website Acceptance Test | PASS (12/12) |
| Production API Health | PASS |
| Production Authentication | BLOCKED — AUTH_DEMO_ONLY |
| Production Website Acceptance Test | Not completed |
| Target Version Tag | v5.4.7 |

### Development Acceptance Test

| Test ID | Test Description | Result |
|---|---|---|
| DEV-01 | Clear image OCR | PASS |
| DEV-02 | Rotated image OCR | PASS |
| DEV-03 | Blurred image OCR | PASS |
| DEV-04 | Dark image OCR | PASS |
| DEV-05 | Low-resolution image rejection | PASS |
| DEV-06 | Observed name extraction | PASS |
| DEV-07 | Raw OCR text preservation | PASS |
| DEV-08 | Missing field preservation | PASS |
| DEV-09 | Mandatory manual confirmation | PASS |
| DEV-10 | Catalog candidate display | PASS |
| DEV-11 | Test record persistence and retrieval | PASS |
| DEV-12 | No observed critical system errors | PASS |

Total: 12

Passed: 12

Failed: 0

Pass Rate: 100%

### Known Limitations

- Production authentication remains intentionally restricted by the existing AUTH_DEMO_ONLY policy.
- Production build and API health checks passed, but full production website acceptance could not be completed.
- Functional website acceptance was performed in Development Mode using synthetic data.
- Structured field benchmark results are limited by the distribution and coverage of the current synthetic dataset, including null-valued fields.
- Offline replay does not constitute full live end-to-end integration testing.
- OCR outputs and catalog candidates require explicit human review.
- Benchmark results do not establish clinical accuracy, clinical safety, or readiness for real-world medical deployment.

### Release Conclusion

V5.4.7 satisfies the current OCR development and synthetic-data evaluation objectives. Production authentication, deployment readiness, and broader validation remain separate future development tasks.
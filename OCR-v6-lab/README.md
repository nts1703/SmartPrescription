# Thử nghiệm OCR V6
Chạy từ thư mục dự án có sẵn tsx, sharp, tesseract.js và hai mô hình vie, eng trong data/ocr-cache.

    node --import tsx OCR-v6-lab/run.mjs smoke

Thay smoke bằng validate để kiểm tra tệp và nhãn văn bản, dev để đo trên 240 ảnh hoặc holdout để đánh giá cuối trên 60 ảnh. Smoke dùng 10 ảnh đầu của dev. Mỗi văn bản có năm biến thể trong cùng tập. Hai tập dùng chung cấu trúc câu. Chưa đánh giá ảnh đơn thực tế.

Exact đếm ảnh đúng cả 8 trường, gồm hàm lượng, số lượng và đơn vị, liều mỗi lần và đơn vị, số lần mỗi ngày, số ngày, đường dùng. Miss, wrong, extra đếm trường thiếu, sai, thừa. Empty đếm ảnh trống cả 8 trường. Guards đếm lỗi cờ duyệt và confidence. AmbiguousFilled đếm ảnh có lịch mơ hồ nhưng vẫn điền trường liều hoặc tần suất.

Segmented dùng lại adaptive nếu tách lỗi hoặc đọc dòng trống. Agreement chỉ chấm các giá trị trùng nhau, bỏ trống mọi trường khi fallback. Hai cách có thể cùng sai. Thời gian ước tính không gồm khởi tạo worker và parser. JSON chỉ ghi số liệu và tên trường lỗi. Không dùng cho xác nhận thuốc.

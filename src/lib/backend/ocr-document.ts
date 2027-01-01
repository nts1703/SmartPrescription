import { fold } from './catalog';
import { ApiError } from './http';

export function unclearPrescription() {
  return new ApiError(
    422, 'OCR_PRESCRIPTION_UNCLEAR',
    'Chưa nhận diện được đơn thuốc. Vui lòng chụp rõ toàn bộ đơn, gồm tiêu đề và các dòng thuốc.'
  );
}

// Screen whole uploads only. Leave search queries, manual entries and raw evidence untouched.
export function requirePrescriptionDocument(raw: string): void {
  const lines = fold(raw).split(/[\r\n]+/u).map(line =>
    line.replace(/[^a-z0-9₫µμ]+/gu, ' ').trim()
  ).filter(Boolean);
  const has = (pattern: RegExp) => lines.some(line => pattern.test(line));
  const title = has(/^(?:don thuoc|toa thuoc|don ke thuoc|prescription|rx)\b/u);

  // A pharmacy receipt may list real medicines. Treat the document heading as
  // stronger evidence than drug names. Tesseract sometimes reads Đ as B.
  const invoice = has(/^(?:hoa [db]on|phieu (?:thu|tinh tien|thanh toan|ban hang)|bien lai|receipt|invoice|tax invoice)\b/u);
  const saleTitle = has(/\b(?:hoa [db]on ban (?:le|hang)|phieu ban hang|sales receipt)\b/u);
  const store = has(/^(?:sieu thi|cua hang|nha sach|minimart|supermarket)\b/u);
  const payment = has(/\b(?:tong tien|tong cong|thanh toan|tien khach|tien thua|thanh tien|don gia|tien mat|subtotal|cash)\b/u);
  const prices = lines.filter(line => /\d *(?:₫|(?:d|vnd|dong)\b)/u.test(line)).length;
  const sale = invoice || saleTitle || (store && payment) ||
    (prices > 0 && (store || payment || prices > 1));
  const otherTitle = has(/^(?:thoi khoa bieu|thuc don|bang diem|bang gia|can cuoc|phieu (?:ket qua|xet nghiem|hen)|ket qua xet nghiem|giay ra vien|giay hen|bao cao|danh sach mua sam)\b/u);

  if (sale || otherTitle) {
    if (title) throw unclearPrescription(); // Mixed pages need a clearer crop.
    throw new ApiError(
      422, 'OCR_NOT_PRESCRIPTION',
      'Ảnh này không phải là đơn thuốc. Vui lòng tải lên ảnh đơn thuốc để tiếp tục.'
    );
  }

  // Cropped forms may lack a title. Require a medication table or corroborating
  // clinical, dispensing or schedule evidence. A list or package size alone is insufficient.
  const drugTable = has(/\bten thuoc\b.*\b(?:ham luong|dvt|so luong|lieu dung)\b/u);
  if (title || drugTable) return;

  const clinical = has(/\b(?:chan doan|bac si ke don|bac si dieu tri|benh nhan)\b/u);
  const strength = has(/\d *(?:mg|mcg|[µμ]g|ui|iu)\b/u);
  const units = has(/\b(?:\d+ *(?:vien|ong|goi|giot)|(?:vien|ong|goi) +\d+)\b/u);
  const dispensing = has(/\b(?:sl|so luong) \d+\b|^\d{1,3} [a-z]/u);
  const directions = has(/\b(?:duong dung|cach dung|lieu dung|moi lan|ngay \d+ lan|lan ngay|(?:sang|trua|chieu|toi|uong) \d+|uong (?:sang|sau|truoc))\b/u);

  if (directions && (units || strength || clinical)) return;
  if (clinical && (strength || units)) return;
  if (strength && units && dispensing) return;
  throw unclearPrescription();
}

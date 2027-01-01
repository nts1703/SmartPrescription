import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, endpoint, ok } from '../src/lib/backend/http';
import { requirePrescriptionDocument } from '../src/lib/backend/ocr-document';

const receipt = [
  'SIÊU THỊ WINMART', 'HÓA ĐƠN BÁN LẺ', '1. Gạo ST25 túi 5kg',
  '1x175.000 G 175.000đ', '2. Sữa tươi 1 lít', '3. Nước 500 ml'
].join('\n');

function rejected(text: string, code: string) {
  assert.throws(() => requirePrescriptionDocument(text), e =>
    e instanceof ApiError && e.status === 422 && e.code === code
  );
}

test('The OCR endpoint returns an actionable message without echoing receipt text', async () => {
  const response = await endpoint(async () => {
    requirePrescriptionDocument(receipt);
    return ok({});
  });
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: {
      code: 'OCR_NOT_PRESCRIPTION',
      message: 'Ảnh này không phải là đơn thuốc. Vui lòng tải lên ảnh đơn thuốc để tiếp tục.'
    }
  });
});

for (const [label, text] of [
  ['supermarket without accents', 'SIEU THI\r\nHOA DON BAN LE\r\n1. Gao ST25'],
  ['OCR confusion', 'HOA BON BAN LE\n1. Sua 500 ml'],
  ['torn receipt', '1. Mẫu 10 mg   10.000₫\n2. Mẫu 20 mg   20.000đ'],
  ['receipt without heading', 'SIÊU THỊ MẪU\n1. Gạo 5kg\nTổng tiền 150000'],
  ['pharmacy invoice', 'Hóa đơn bán hàng\nTên thuốc ĐVT Số lượng\n1. Alpha 10mg Viên 20\nSáng 1 viên'],
  ['numbered timetable', 'THỜI KHÓA BIỂU\n1. Đại số\n2. Văn học'],
  ['lab result', 'Phiếu kết quả xét nghiệm\nBệnh nhân mẫu\n1. Glucose 90 mg/dL']
]) {
  test('Reject ' + label, () => rejected(text, 'OCR_NOT_PRESCRIPTION'));
}

test('Uncertain uploads need a clearer photo, not a definitive negative', () => {
  for (const text of [
    '', '  \n | ??? ', 'BHYT (80%)', '1. Alpha\n2. Beta', '1. Chai nước 500 ml',
    'Alpha 500mg\nHộp 20 viên', 'ĐƠN THUỐC\n1. Alpha 50mg\n' + receipt
  ]) rejected(text, 'OCR_PRESCRIPTION_UNCLEAR');
});

for (const [label, text] of [
  ['single drug', 'ĐƠN THUỐC\n1. Mẫu A'],
  ['unaccented heading', 'TOA THUOC\n1. Mẫu B'],
  ['BHYT and table', 'BHYT (80%)\nSTT Tên thuốc/hàm lượng ĐVT Số lượng\n1 A Viên 30\n2 B Viên 10'],
  ['missing title', '1. Alpha 500mg\nNgày 2 lần, mỗi lần 1 viên'],
  ['noisy numbering', '1. Alpha\n2) Beta\n3. Gamma\n4,, [KDNT] Mẫu D (Mẫu 30 mg) x 10 ngày = 20 Viên\nSáng: 1 Chiều: | Tối \\\n5, Delta\n6; Epsilon'],
  ['non-commercial mention', 'Đơn thuốc\n1. Alpha 5mg\nLời dặn: giữ lại hóa đơn khi tái khám'],
  ['clinic with one price', 'Đơn thuốc\n1. Alpha 5mg\nPhí khám: 100.000 đ'],
  ['clinical and dosage evidence', 'Chẩn đoán: Mẫu\n1. Alpha 500mg'],
  ['labelled quantity', 'Mẫu A 100 mg\nSL: 12 viên']
]) {
  test('Keep for review: ' + label, () => assert.doesNotThrow(() => requirePrescriptionDocument(text)));
}

import { MOCK_DRUGS } from "@/mocks/drugs";
import { ServiceResult, VerificationBadgeStatus } from "./types";

const delay = (ms = 160) => new Promise((resolve) => setTimeout(resolve, ms));

export interface AdminManagedItem {
  id: string;
  name: string;
  category: string;
  detail: string;
  verificationStatus: VerificationBadgeStatus;
  updatedAt: string;
  isMock: true;
}

const CATALOG_STORE: Record<string, AdminManagedItem[]> = {
  drugs: MOCK_DRUGS.map((d) => ({
    id: d.id,
    name: d.name,
    category: "Danh mục thuốc",
    detail: `SĐK: ${d.registrationNumber} · ${d.strength} · ${d.dosageForm}`,
    verificationStatus: d.verificationStatus,
    updatedAt: "2026-11-28",
    isMock: true,
  })),
  ingredients: [
    { id: "ing-1", name: "Paracetamol (Mô phỏng)", category: "Hoạt chất", detail: "Hoạt chất giảm đau hạ sốt tham khảo", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
    { id: "ing-2", name: "Caffeine (Mô phỏng)", category: "Hoạt chất", detail: "Tá dược/hoạt chất phối hợp tham khảo", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
    { id: "ing-3", name: "Amoxicillin (Mô phỏng)", category: "Hoạt chất", detail: "Kháng sinh nhóm Penicillin tham khảo", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  aliases: [
    { id: "als-1", name: "Acetaminophen -> Paracetamol", category: "Tên đồng nghĩa", detail: "Ánh xạ tên đồng nghĩa hoạt chất (mô phỏng)", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  "drug-ingredients": [
    { id: "di-1", name: "Panadol Extra (Mô phỏng) + Paracetamol", category: "Ánh xạ hoạt chất", detail: "Hàm lượng 500 mg (dữ liệu mô phỏng)", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  interactions: [
    { id: "int-1", name: "Paracetamol + Rượu/bia (Mô phỏng)", category: "Tương tác thuốc", detail: "Mức độ: HIGH · Cảnh báo tham khảo về gan", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  "dosage-rules": [
    { id: "dos-1", name: "Quy tắc liều Paracetamol người lớn (Mô phỏng)", category: "Quy tắc liều dùng", detail: "Dữ liệu tham chiếu mô phỏng (chưa áp dụng tự động chẩn đoán)", verificationStatus: "PENDING_REVIEW", updatedAt: "2026-11-28", isMock: true },
  ],
  "data-sources": [
    { id: "src-1", name: "Nguồn dược thư mô phỏng Frontend", category: "Nguồn dữ liệu", detail: "Độ tin cậy: MOCK_REFERENCE · Cập nhật 2026-11", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  "drug-documents": [
    { id: "doc-1", name: "Tờ hướng dẫn sử dụng mẫu (Mô phỏng)", category: "Tài liệu thuốc", detail: "Gắn với thuốc mô phỏng Panadol Extra", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  imports: [
    { id: "imp-1", name: "Lô nhập dữ liệu dược lý #MOCK-01", category: "Nhập dữ liệu", detail: "Trạng thái: Đã kiểm tra khô (Dry-run mô phỏng)", verificationStatus: "PENDING_REVIEW", updatedAt: "2026-11-28", isMock: true },
  ],
  reviews: [
    { id: "rev-1", name: "Mục rà soát ứng viên #REV-102", category: "Rà soát & Xác minh", detail: "Chờ dược sĩ/quản trị viên xác minh nguồn", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  "data-versions": [
    { id: "ver-1", name: "Phiên bản dữ liệu mock-v1.0", category: "Phiên bản dữ liệu", detail: "Đang kích hoạt ở chế độ Mock UI", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  "audit-logs": [
    { id: "aud-1", name: "Sự kiện quản trị #AUDIT-01 (Ẩn PII)", category: "Nhật ký thao tác", detail: "Cập nhật mục dữ liệu dược mô phỏng (không chứa dữ liệu bệnh án cá nhân)", verificationStatus: "CANDIDATE", updatedAt: "2026-11-28", isMock: true },
  ],
  feedbacks: [
    { id: "fb-1", name: "Phản hồi góp ý giao diện #FB-01", category: "Phản hồi người dùng", detail: "Góp ý về hiển thị nhãn trạng thái xác minh trên thẻ kết quả", verificationStatus: "PENDING_REVIEW", updatedAt: "2026-11-28", isMock: true },
  ],
};

export const adminService = {
  async listSection(sectionKey: string): Promise<ServiceResult<AdminManagedItem[]>> {
    await delay(160);
    const items = CATALOG_STORE[sectionKey] ?? CATALOG_STORE.drugs;
    return { sourceMode: "MOCK", data: items.map((x) => ({ ...x })) };
  },

  async updateVerification(
    sectionKey: string,
    id: string,
    status: VerificationBadgeStatus
  ): Promise<ServiceResult<AdminManagedItem[]>> {
    await delay(160);
    const list = CATALOG_STORE[sectionKey] ?? CATALOG_STORE.drugs;
    CATALOG_STORE[sectionKey] = list.map((item) =>
      item.id === id ? { ...item, verificationStatus: status, updatedAt: "2026-11-30" } : item
    );
    return {
      sourceMode: "MOCK",
      data: CATALOG_STORE[sectionKey].map((x) => ({ ...x })),
      message: `Đã cập nhật trạng thái dữ liệu mô phỏng thành ${status}.`,
    };
  },
};

import { DrugDetail, DrugSummary } from "../services/frontend/types";

export interface MockDrugItem extends DrugDetail {
  summary: string;
  warnings: string[];
}

export const MOCK_DOSAGE_FORMS: string[] = [
  "Viên nén bao phim",
  "Viên nang",
  "Hỗn dịch uống",
];

export const MOCK_MANUFACTURERS: string[] = [
  "Haleon / GSK",
  "Dược Hậu Giang",
  "GlaxoSmithKline",
];

const PANADOL_ITEM: MockDrugItem = {
  id: "drug-mock-001",
  name: "Panadol Extra (Dữ liệu mô phỏng)",
  registrationNumber: "VN-19842-16",
  strength: "500 mg / 65 mg",
  activeIngredients: ["Paracetamol", "Caffeine"],
  dosageForm: "Viên nén bao phim",
  manufacturer: "Haleon / GSK",
  country: "Việt Nam",
  packaging: "Hộp 15 vỉ x 12 viên",
  dataVersion: "MOCK-2026.1",
  verificationStatus: "VERIFIED",
  isMock: true,
  dataSourceName: "Dữ liệu mô phỏng tham khảo",
  summary:
    "Thuốc giảm đau hạ sốt mô phỏng chứa Paracetamol và Caffeine; cần lưu ý tổng liều Paracetamol khi dùng kèm thuốc khác.",
  warnings: [
    "Không vượt quá liều Paracetamol khuyến cáo trong 24 giờ.",
    "Thận trọng ở người có bệnh lý gan hoặc sử dụng rượu bia.",
  ],
  sameIngredientDrugs: [],
};

const HAPACOL_ITEM: MockDrugItem = {
  id: "drug-mock-002",
  name: "Hapacol 650 (Dữ liệu mô phỏng)",
  registrationNumber: "VD-24561-16",
  strength: "650 mg",
  activeIngredients: ["Paracetamol"],
  dosageForm: "Viên nén bao phim",
  manufacturer: "Dược Hậu Giang",
  country: "Việt Nam",
  packaging: "Hộp 10 vỉ x 10 viên",
  dataVersion: "MOCK-2026.1",
  verificationStatus: "VERIFIED",
  isMock: true,
  dataSourceName: "Dữ liệu mô phỏng tham khảo",
  summary:
    "Chế phẩm Paracetamol hàm lượng 650 mg (dữ liệu mô phỏng); dễ trùng hoạt chất nếu phối hợp nhiều thuốc giảm đau hạ sốt.",
  warnings: [
    "Kiểm tra trùng hoạt chất Paracetamol với các thuốc khác trong cùng đơn.",
    "Tuân thủ khoảng cách giữa các lần uống theo hướng dẫn chuyên môn.",
  ],
  sameIngredientDrugs: [],
};

const AUGMENTIN_ITEM: MockDrugItem = {
  id: "drug-mock-003",
  name: "Augmentin 1g (Dữ liệu mô phỏng)",
  registrationNumber: "VN-21588-18",
  strength: "875 mg / 125 mg",
  activeIngredients: ["Amoxicillin", "Clavulanic acid"],
  dosageForm: "Viên nén bao phim",
  manufacturer: "GlaxoSmithKline",
  country: "Vương quốc Anh",
  packaging: "Hộp 2 vỉ x 7 viên",
  dataVersion: "MOCK-2026.1",
  verificationStatus: "CANDIDATE",
  isMock: true,
  dataSourceName: "Dữ liệu mô phỏng tham khảo",
  summary:
    "Kháng sinh phối hợp Amoxicillin và Clavulanic acid (dữ liệu mô phỏng); ví dụ mục ứng viên cần rà soát kỹ thông tin.",
  warnings: [
    "Hỏi ý kiến bác sĩ hoặc dược sĩ trước khi sử dụng kháng sinh.",
    "Kiểm tra tiền sử dị ứng penicillin / beta-lactam.",
  ],
  sameIngredientDrugs: [],
};

function toSummary(item: MockDrugItem): DrugSummary {
  return {
    id: item.id,
    name: item.name,
    registrationNumber: item.registrationNumber,
    strength: item.strength,
    activeIngredients: item.activeIngredients,
    dosageForm: item.dosageForm,
    manufacturer: item.manufacturer,
    country: item.country,
    packaging: item.packaging,
    dataVersion: item.dataVersion,
    verificationStatus: item.verificationStatus,
    isMock: item.isMock,
  };
}

PANADOL_ITEM.sameIngredientDrugs = [toSummary(HAPACOL_ITEM)];
HAPACOL_ITEM.sameIngredientDrugs = [toSummary(PANADOL_ITEM)];

export const MOCK_DRUGS: MockDrugItem[] = [
  PANADOL_ITEM,
  HAPACOL_ITEM,
  AUGMENTIN_ITEM,
];
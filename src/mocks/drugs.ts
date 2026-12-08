export interface MockDrugItem {
  id: string;
  name: string;
  registrationNumber: string;
  strength: string;
  activeIngredients: string[];
  dosageForm: string;
  manufacturer: string;
  verificationStatus: "VERIFIED" | "CANDIDATE";
  country: string;
  packaging: string;
  dataVersion: string;
  isMock: true;
  dataSourceName: string;
  sameIngredientDrugs: MockDrugItem[];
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

export const MOCK_DRUGS: MockDrugItem[] = [
  {
    id: "drug-mock-001",
    name: "Panadol Extra (Dữ liệu mô phỏng)",
    registrationNumber: "VN-19842-16",
    strength: "500 mg / 65 mg",
    activeIngredients: ["Paracetamol", "Caffeine"],
    dosageForm: "Viên nén bao phim",
    manufacturer: "Haleon / GSK",
    verificationStatus: "CANDIDATE",
    country: "Chua xac minh",
    packaging: "Chua xac minh",
    dataVersion: "mock-v1",
    isMock: true,
    dataSourceName: "Frontend mock data",
    sameIngredientDrugs: [],
    summary:
      "Thuốc giảm đau hạ sốt mô phỏng chứa Paracetamol và Caffeine; cần lưu ý tổng liều Paracetamol khi dùng kèm thuốc khác.",
    warnings: [
      "Không vượt quá liều Paracetamol khuyến cáo trong 24 giờ.",
      "Thận trọng ở người có bệnh lý gan hoặc sử dụng rượu bia.",
    ],
  },
  {
    id: "drug-mock-002",
    name: "Hapacol 650 (Dữ liệu mô phỏng)",
    registrationNumber: "VD-24561-16",
    strength: "650 mg",
    activeIngredients: ["Paracetamol"],
    dosageForm: "Viên nén bao phim",
    manufacturer: "Dược Hậu Giang",
    verificationStatus: "CANDIDATE",
    country: "Chua xac minh",
    packaging: "Chua xac minh",
    dataVersion: "mock-v1",
    isMock: true,
    dataSourceName: "Frontend mock data",
    sameIngredientDrugs: [],
    summary:
      "Chế phẩm Paracetamol hàm lượng 650 mg (dữ liệu mô phỏng); dễ trùng hoạt chất nếu phối hợp nhiều thuốc giảm đau hạ sốt.",
    warnings: [
      "Kiểm tra trùng hoạt chất Paracetamol với các thuốc khác trong cùng đơn.",
      "Tuân thủ khoảng cách giữa các lần uống theo hướng dẫn chuyên môn.",
    ],
  },
  {
    id: "drug-mock-003",
    name: "Augmentin 1g (Dữ liệu mô phỏng)",
    registrationNumber: "VN-21588-18",
    strength: "875 mg / 125 mg",
    activeIngredients: ["Amoxicillin", "Clavulanic acid"],
    dosageForm: "Viên nén bao phim",
    manufacturer: "GlaxoSmithKline",
    verificationStatus: "CANDIDATE",
    country: "Chua xac minh",
    packaging: "Chua xac minh",
    dataVersion: "mock-v1",
    isMock: true,
    dataSourceName: "Frontend mock data",
    sameIngredientDrugs: [],
    summary:
      "Kháng sinh phối hợp Amoxicillin và Clavulanic acid (dữ liệu mô phỏng); ví dụ mục ứng viên cần rà soát kỹ thông tin.",
    warnings: [
      "Hỏi ý kiến bác sĩ hoặc dược sĩ trước khi sử dụng kháng sinh.",
      "Kiểm tra tiền sử dị ứng penicillin / beta-lactam.",
    ],
  },
];
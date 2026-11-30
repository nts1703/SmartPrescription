﻿import { MOCK_PRESCRIPTIONS, MOCK_PROFILES } from "@/mocks/prescriptions";
import { PrescriptionRecord, ServiceResult } from "./types";

const delay = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

export interface GuestSessionState {
  active: boolean;
  acceptedTerms: boolean;
  expired: boolean;
  sessionId: string | null;
  expiresAtLabel: string | null;
}

export interface HealthProfileRecord {
  id: string;
  fullName: string;
  relationship: string;
  birthYear: string;
  allergiesNote: string;
  chronicConditionsNote: string;
}

export interface ActiveMedicationRecord {
  id: string;
  profileName: string;
  drugName: string;
  dosageText: string;
  status: "ACTIVE" | "PAUSED" | "UNKNOWN";
  note: string;
}

let guestState: GuestSessionState = {
  active: false,
  acceptedTerms: false,
  expired: false,
  sessionId: null,
  expiresAtLabel: null,
};

let profilesState: HealthProfileRecord[] = MOCK_PROFILES.map((p, i) => ({
  id: p.id,
  fullName: p.fullName,
  relationship: p.relationship,
  birthYear: i === 0 ? "1998" : "1965",
  allergiesNote: "Chưa ghi nhận dị ứng mô phỏng (cần kiểm tra thực tế).",
  chronicConditionsNote: i === 1 ? "Tăng huyết áp (mô phỏng)" : "Không ghi nhận bệnh nền mô phỏng.",
}));

let activeMedsState: ActiveMedicationRecord[] = [
  {
    id: "med-001",
    profileName: "Hồ sơ cá nhân (Mô phỏng)",
    drugName: "Panadol Extra (Dữ liệu mô phỏng)",
    dosageText: "1 viên x 2 lần/ngày sau ăn",
    status: "ACTIVE",
    note: "Đang theo dõi trên bản mô phỏng.",
  },
  {
    id: "med-002",
    profileName: "Hồ sơ người thân (Mô phỏng)",
    drugName: "Thuốc huyết áp (Chưa rõ tên cụ thể)",
    dosageText: "Chưa rõ hàm lượng",
    status: "UNKNOWN",
    note: "Thiếu thông tin chi tiết (UNKNOWN) — cần đối chiếu đơn gốc.",
  },
];

export const accountService = {
  async getGuestSession(): Promise<ServiceResult<GuestSessionState>> {
    await delay(100);
    return { sourceMode: "MOCK", data: { ...guestState } };
  },

  async startGuestSession(acceptedTerms: boolean): Promise<ServiceResult<GuestSessionState>> {
    await delay(180);
    if (!acceptedTerms) {
      throw new Error("Bạn cần xác nhận đã đọc điều khoản và lưu ý tham khảo y khoa trước khi bắt đầu phiên khách.");
    }
    guestState = {
      active: true,
      acceptedTerms: true,
      expired: false,
      sessionId: `guest-${Date.now().toString().slice(-6)}`,
      expiresAtLabel: "Sau 30 phút không hoạt động (Mô phỏng)",
    };
    return { sourceMode: "MOCK", data: { ...guestState }, message: "Đã khởi tạo phiên khách mô phỏng." };
  },

  async simulateGuestExpired(): Promise<ServiceResult<GuestSessionState>> {
    await delay(100);
    guestState = { ...guestState, expired: true, active: false };
    return { sourceMode: "MOCK", data: { ...guestState } };
  },

  async listPrescriptions(): Promise<ServiceResult<PrescriptionRecord[]>> {
    await delay(180);
    return { sourceMode: "MOCK", data: Object.values(MOCK_PRESCRIPTIONS) };
  },

  async listProfiles(): Promise<ServiceResult<HealthProfileRecord[]>> {
    await delay(150);
    return { sourceMode: "MOCK", data: profilesState.map((p) => ({ ...p })) };
  },

  async addProfile(input: Omit<HealthProfileRecord, "id">): Promise<ServiceResult<HealthProfileRecord[]>> {
    await delay(180);
    profilesState = [...profilesState, { ...input, id: `profile-${Date.now()}` }];
    return { sourceMode: "MOCK", data: profilesState.map((p) => ({ ...p })) };
  },

  async listActiveMedications(): Promise<ServiceResult<ActiveMedicationRecord[]>> {
    await delay(150);
    return { sourceMode: "MOCK", data: activeMedsState.map((m) => ({ ...m })) };
  },

  async toggleMedicationStatus(id: string): Promise<ServiceResult<ActiveMedicationRecord[]>> {
    await delay(150);
    activeMedsState = activeMedsState.map((m) => {
      if (m.id !== id) return m;
      const nextStatus = m.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
      return { ...m, status: nextStatus };
    });
    return { sourceMode: "MOCK", data: activeMedsState.map((m) => ({ ...m })) };
  },
};

// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PrescriptionAnalysisView } from "@/features/prescriptions/PrescriptionAnalysisView";
import type { Analysis, Rx } from "@/services/frontend/rx-live";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

vi.mock("@/services/frontend/rx-live", () => ({
  getRx: vi.fn(),
  latest: vi.fn(),
}));

import { getRx, latest } from "@/services/frontend/rx-live";

const rx = {
  id: "rx-analysis",
  profileId: "profile-1",
  title: "Đơn khám tháng 6",
  prescriptionDate: "2026-06-10T00:00:00.000Z",
  hospitalName: null,
  doctorName: null,
  imageUrl: null,
  status: "ANALYZED",
  revision: 4,
  confirmedAt: "2026-06-10T00:00:00.000Z",
  confirmedRevision: 4,
  updatedAt: "2026-06-10T00:00:00.000Z",
  ocr: null,
  items: [
    {
      id: "new-1",
      drugId: "drug-1",
      drugName: "Paracetamol",
      drugNameRaw: null,
      strengthText: "500mg",
      dosageForm: "Viên nén",
      route: null,
      dosePerIntake: null,
      doseUnit: null,
      frequencyPerDay: null,
      durationDays: null,
      quantity: null,
      quantityUnit: null,
      usageText: null,
      matchStatus: "MATCHED",
      matchScore: 1,
      isConfirmed: true,
      usageStatus: "ACTIVE",
      sortOrder: 0,
    },
    {
      id: "new-2",
      drugId: "drug-2",
      drugName: "Amoxicillin",
      drugNameRaw: null,
      strengthText: "500mg",
      dosageForm: "Viên nang",
      route: null,
      dosePerIntake: null,
      doseUnit: null,
      frequencyPerDay: null,
      durationDays: null,
      quantity: null,
      quantityUnit: null,
      usageText: null,
      matchStatus: "MATCHED",
      matchScore: 1,
      isConfirmed: true,
      usageStatus: "ACTIVE",
      sortOrder: 1,
    },
  ],
} as Rx;

const analysis = {
  id: "analysis-1",
  prescriptionId: rx.id,
  prescriptionRevision: 4,
  createdAt: "2026-06-10T00:00:00.000Z",
  stale: false,
  highestLevel: "RED",
  highestVerifiedLevel: "RED",
  totalPairs: 3,
  evaluatedPairs: 1,
  unknownPairs: 2,
  summary: "Có cặp cần xem xét.",
  assessmentSource: "VERIFIED",
  scopeSummary: {
    newMedicationCount: 2,
    existingMedicationCount: 1,
    newMedications: [
      { itemId: "new-1", name: "Paracetamol", strengthText: "500mg", ingredients: ["Paracetamol"] },
      { itemId: "new-2", name: "Amoxicillin", strengthText: "500mg", ingredients: ["Amoxicillin"] },
    ],
    existingMedications: [
      {
        itemId: "old-1",
        name: "Acetaminophen",
        strengthText: "500mg",
        ingredients: ["Acetaminophen"],
        prescriptionId: "rx-old",
        prescribedAt: "2026-05-01T00:00:00.000Z",
      },
    ],
  },
  checkedPairs: [
    {
      ingredientAName: "Paracetamol",
      ingredientBName: "Acetaminophen",
      itemAId: "new-1",
      itemBId: "old-1",
      comparisonType: "NEW_VS_EXISTING",
      level: "RED",
      sources: [
        { source: "NEW", itemId: "new-1", medicationName: "Paracetamol", strengthText: "500mg" },
        { source: "EXISTING", itemId: "old-1", medicationName: "Acetaminophen", strengthText: "500mg" },
      ],
    },
    {
      ingredientAName: "Paracetamol",
      ingredientBName: "Amoxicillin",
      itemAId: "new-1",
      itemBId: "new-2",
      comparisonType: "WITHIN_NEW",
      level: "UNKNOWN",
    },
    {
      ingredientAName: "Amoxicillin",
      ingredientBName: "Acetaminophen",
      itemAId: "new-2",
      itemBId: "old-1",
      comparisonType: "NEW_VS_EXISTING",
      level: "UNKNOWN",
    },
  ],
  verifiedAssessment: { highestLevel: "RED", totalPairs: 3, verifiedPairs: 1, unknownPairs: 2 },
  dataVersion: { version: "catalog-v1", status: "PUBLISHED" },
  alerts: [
    {
      id: "alert-1",
      type: "INTERACTION",
      level: "RED",
      title: "Paracetamol và Acetaminophen",
      description: "Có nguy cơ tăng tác dụng không mong muốn.",
      recommendation: "Trao đổi với bác sĩ trước khi phối hợp.",
      affectedItems: ["new-1", "old-1"],
      comparisonType: "NEW_VS_EXISTING",
      sources: [
        { source: "NEW", itemId: "new-1", medicationName: "Paracetamol", strengthText: "500mg" },
        { source: "EXISTING", itemId: "old-1", medicationName: "Acetaminophen", strengthText: "500mg", prescriptionId: "rx-old" },
      ],
      evidenceSnapshot: {
        clinicalVerified: true,
        source: { name: "DDInter" },
        sourceSeverity: "Major",
        sourceLocator: "DDInter:A:B",
        mechanism: "Shared active ingredient.",
      },
    },
    {
      id: "alert-2",
      type: "INSUFFICIENT_DATA",
      level: "UNKNOWN",
      title: "2 cặp chưa đủ dữ liệu xác minh",
      description: null,
      recommendation: null,
      affectedItems: ["new-1", "new-2", "old-1"],
      comparisonType: "NEW_VS_EXISTING",
      sources: [],
      evidenceSnapshot: { clinicalVerified: false },
    },
  ],
  resultSnapshot: { demo: false, clinicalVerified: false, dosageAssessment: { status: "UNKNOWN" } },
} as Analysis;

const getRxMock = vi.mocked(getRx);
const latestMock = vi.mocked(latest);

beforeEach(() => {
  vi.clearAllMocks();
  getRxMock.mockResolvedValue(rx);
  latestMock.mockResolvedValue(analysis);
});

afterEach(() => cleanup());

describe("PrescriptionAnalysisView concise verified result", () => {
  it("shows the actual conclusion, collapsible medication scope and sourced alert chips", async () => {
    render(<PrescriptionAnalysisView prescriptionId={rx.id} isGuest={false} />);

    expect(await screen.findByText("Phát hiện 1 cảnh báo nguy cơ cao")).toBeTruthy();
    expect(screen.getByText("Dữ liệu đã kiểm chứng")).toBeTruthy();
    expect(screen.getByText("3 cặp đã kiểm tra")).toBeTruthy();
    expect(screen.getByText("2 chưa có dữ liệu")).toBeTruthy();
    expect(screen.getAllByText("Đơn mới × Thuốc cũ").length).toBeGreaterThan(0);

    expect(screen.queryByText("Acetaminophen", { selector: "li p" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Xem danh sách/ }));
    expect(screen.getByText(/Acetaminophen.*500mg/, { selector: "p" })).toBeTruthy();
    expect(screen.getByText("Thuốc cũ đang dùng của hồ sơ")).toBeTruthy();

    expect(screen.getByText("NGUY HIỂM")).toBeTruthy();
    expect(
      screen
        .getAllByText(/Acetaminophen/)
        .some((element) => element.textContent?.includes("Đang dùng") && element.textContent.includes("500mg")),
    ).toBe(true);
    expect(
      screen
        .getAllByText(/Paracetamol/)
        .some((element) => element.textContent?.includes("Đơn mới") && element.textContent.includes("500mg")),
    ).toBe(true);
    fireEvent.click(screen.getAllByText("Chi tiết bằng chứng")[0]);
    expect(screen.getByText(/DDInter:A:B/)).toBeTruthy();
  });

  it("keeps the pair table closed until requested and filters by comparison type", async () => {
    render(<PrescriptionAnalysisView prescriptionId={rx.id} isGuest={false} />);

    const expand = await screen.findByRole("button", {
      name: "Chi tiết 3 cặp hoạt chất đã kiểm tra",
    });
    expect(screen.queryByText("Amoxicillin", { selector: "li p" })).toBeNull();
    fireEvent.click(expand);
    expect(screen.getAllByText(/Paracetamol/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Trong đơn mới" }));
    expect(
      screen
        .getAllByText(/Paracetamol/)
        .some((element) => element.textContent?.includes("Amoxicillin") && element.textContent.includes("↔")),
    ).toBe(true);
    expect(screen.queryByText(/Amoxicillin.*Acetaminophen/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Có cảnh báo" }));
    expect(
      screen
        .getAllByText(/Paracetamol/)
        .some((element) => element.textContent?.includes("Acetaminophen") && element.textContent.includes("↔")),
    ).toBe(true);
  });

  it("falls back cleanly when an older API omits scope and pair metadata", async () => {
    latestMock.mockResolvedValue({
      ...analysis,
      assessmentSource: undefined,
      scopeSummary: undefined,
      checkedPairs: undefined,
      verifiedAssessment: undefined,
      resultSnapshot: { demo: true, clinicalVerified: false },
      alerts: [],
      totalPairs: 0,
      unknownPairs: 0,
      highestLevel: "UNKNOWN",
    });
    render(<PrescriptionAnalysisView prescriptionId={rx.id} isGuest />);

    expect(await screen.findByText("Chế độ tham khảo")).toBeTruthy();
    expect(screen.getByText("Đã đối chiếu: 2 thuốc đơn mới × — thuốc đang dùng")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Xem danh sách/ }));
    expect(screen.getByText("API chưa cung cấp danh sách thuốc cũ.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Quét đơn mới/ }).getAttribute("href")).toBe(
      "/prescriptions/new?guest=1",
    );
  });
});

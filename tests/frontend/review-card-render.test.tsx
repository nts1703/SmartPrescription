import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewMedicationCard } from "../../src/features/prescriptions/ReviewMedicationCard";
import type { Item, OcrSuggestion } from "../../src/services/frontend/rx-live";

const noop = () => {};

describe("ReviewMedicationCard SSR rendering (C1 & C2)", () => {
  it("renders raw OCR evidence, max 3 deduped candidates, long combination strength, neutral empty state, and collapsed details badge", () => {
    const item: Item = {
      id: "item-1",
      drugId: null,
      drugName: "Thuốc phối hợp",
      drugNameRaw: "1. Thuốc phối hợp 100mg + 25mg + 150mg + 50mg",
      strengthText: "100mg + 25mg + 150mg + 50mg",
      dosageForm: "Viên nén",
      route: null,
      dosePerIntake: 1,
      doseUnit: "viên",
      frequencyPerDay: 2,
      durationDays: 5,
      quantity: null,
      quantityUnit: null,
      usageText: "Uống sau ăn",
      matchStatus: "UNMATCHED",
      matchScore: null,
      isConfirmed: false,
      usageStatus: "UNKNOWN",
      sortOrder: 0,
    };

    const suggestion: OcrSuggestion = {
      lineNumber: 1,
      raw: item.drugNameRaw!,
      includedAsDraft: true,
      candidates: [
        {
          id: "c1",
          name: "Ứng viên 1",
          strengthText: "100mg + 25mg",
          registrationNumber: "VD-1",
          matchScore: 0.9,
        },
        {
          id: "c1",
          name: "Ứng viên 1 trùng",
          strengthText: "100mg + 25mg",
          registrationNumber: "VD-1",
          matchScore: 0.85,
        },
        {
          id: "c2",
          name: "Ứng viên 2",
          strengthText: "500mg",
          registrationNumber: "VD-2",
          matchScore: 0.8,
        },
        {
          id: "c3",
          name: "Ứng viên 3",
          strengthText: "250mg",
          registrationNumber: "VD-3",
          matchScore: 0.75,
        },
        {
          id: "c4",
          name: "Ứng viên 4 vượt giới hạn",
          strengthText: "125mg",
          registrationNumber: "VD-4",
          matchScore: 0.7,
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ReviewMedicationCard, {
        item,
        index: 0,
        isGuest: false,
        locked: false,
        isManualOrigin: false,
        suggestion,
        onEdit: noop,
        onRemove: noop,
        onSearchCatalog: noop,
        onClearSearch: noop,
        onChooseCandidate: vi.fn(),
      }),
    );

    expect(html).toContain("#1");
    expect(html).toContain("Chưa đối sánh");
    expect(html).toContain("Từ OCR");
    expect(html).toContain("1. Thuốc phối hợp 100mg + 25mg + 150mg + 50mg");
    expect(html).toContain("100mg + 25mg + 150mg + 50mg");
    expect(html).toContain("Ứng viên 1");
    expect(html).toContain("Ứng viên 2");
    expect(html).toContain("Ứng viên 3");
    expect(html).not.toContain("Ứng viên 4 vượt giới hạn");
    expect(html).toContain("Xem thêm chi tiết");
    expect(html).toContain("2/6 trường có dữ liệu");
    // Secondary fields collapsed by default
    expect(html).not.toContain("Dạng bào chế");
  });

  it("collapses OCR candidates after a catalog match and offers a compact change action", () => {
    const item: Item = {
      id: "item-matched",
      drugId: "catalog-1",
      drugName: "Paracetamol",
      drugNameRaw: "Paracetamol 500mg",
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
      matchScore: 0.98,
      isConfirmed: false,
      usageStatus: "UNKNOWN",
      sortOrder: 0,
    };
    const suggestion: OcrSuggestion = {
      lineNumber: 1,
      raw: "Paracetamol 500mg",
      includedAsDraft: true,
      candidates: [{ id: "catalog-1", name: "Paracetamol 500 mg", strengthText: "500mg", registrationNumber: "VD-1", matchScore: 0.98 }],
    };
    const html = renderToStaticMarkup(
      React.createElement(ReviewMedicationCard, {
        item,
        index: 0,
        isGuest: false,
        locked: false,
        isManualOrigin: false,
        suggestion,
        onEdit: noop,
        onRemove: noop,
        onSearchCatalog: noop,
        onClearSearch: noop,
        onChooseCandidate: vi.fn(),
      }),
    );

    expect(html).toContain("Đã chọn thuốc trong danh mục");
    expect(html).toContain("Đổi thuốc khác");
    expect(html).not.toContain("Ứng viên gợi ý từ OCR");
    expect(html).toContain("Tìm trong danh mục");
  });
});

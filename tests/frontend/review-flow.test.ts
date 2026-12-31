import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createItemFromSuggestion,
  dedupeCandidates,
  isRevisionConflictError,
  mapSuggestionsToItems,
  saveAndConfirmRx,
  type Item,
  type OcrSuggestion,
  type Rx,
} from "../../src/services/frontend/rx-live";
import { ApiClientError } from "../../src/services/api-client";

const okJson = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const errJson = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ ok: false, error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function makeItem(n: number, overrides: Partial<Item> = {}): Item {
  return {
    id: `item-${n}`,
    drugId: null,
    drugName: `Thuốc ${n}`,
    drugNameRaw: `${n}. Thuốc ${n} 500mg`,
    strengthText: n === 1 ? "100mg + 25mg + 150mg + 50mg" : "500mg",
    dosageForm: null,
    route: null,
    dosePerIntake: 1,
    doseUnit: "viên",
    frequencyPerDay: 2,
    durationDays: null,
    quantity: null,
    quantityUnit: null,
    usageText: "Uống sau ăn",
    matchStatus: "UNMATCHED",
    matchScore: null,
    isConfirmed: false,
    usageStatus: "UNKNOWN",
    sortOrder: n - 1,
    ...overrides,
  };
}

function makeSixItemRx(): Rx {
  const items = [1, 2, 3, 4, 5, 6].map((n) => makeItem(n));
  const suggestions: OcrSuggestion[] = [
    ...items.map((item, idx) => ({
      lineNumber: idx + 1,
      raw: item.drugNameRaw!,
      includedAsDraft: true,
      candidates: [
        {
          id: `cand-${idx + 1}-a`,
          name: `${item.drugName} A`,
          registrationNumber: `VD-00${idx + 1}`,
          strengthText: item.strengthText,
          matchScore: 0.95,
        },
      ],
    })),
    {
      lineNumber: 7,
      raw: "Vitamin B1 + B6 + B12 100mg",
      includedAsDraft: false,
      candidates: [],
    },
    {
      lineNumber: 8,
      raw: "Oresol gói pha uống",
      includedAsDraft: false,
      candidates: [],
    },
  ];

  return {
    id: "rx-6",
    profileId: "prof-1",
    title: "Đơn kiểm thử 6 thuốc",
    prescriptionDate: "2026-12-28T00:00:00.000Z",
    hospitalName: "BV Đa khoa",
    doctorName: "BS. Nguyễn Văn A",
    imageUrl: null,
    status: "DRAFT",
    revision: 1,
    confirmedAt: null,
    confirmedRevision: null,
    updatedAt: "2026-12-28T08:00:00.000Z",
    items,
    ocr: {
      rawText: "1. Thuốc 1...\n2. Thuốc 2...\n...\nOresol gói pha uống",
      confidence: 88.5,
      extractedFields: {
        prescriptionRevision: 1,
        suggestions,
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("C1 & C2 helpers in rx-live", () => {
  it("deduplicates identical candidates while preserving distinct strength/registration variants up to 3", () => {
    const deduped = dedupeCandidates([
      {
        id: "d1",
        name: "Paracetamol",
        strengthText: "500mg",
        registrationNumber: "VD-1",
        matchScore: 0.9,
      },
      {
        id: "d1",
        name: "Paracetamol",
        strengthText: "500mg",
        registrationNumber: "VD-1",
        matchScore: 0.85,
      },
      {
        id: "d1",
        name: "Paracetamol",
        strengthText: "650mg",
        registrationNumber: "VD-2",
        matchScore: 0.82,
      },
      {
        id: "d2",
        name: "Hapacol",
        strengthText: "500mg",
        registrationNumber: "VD-3",
        matchScore: 0.8,
      },
      {
        id: "d3",
        name: "Efferalgan",
        strengthText: "500mg",
        registrationNumber: "VD-4",
        matchScore: 0.75,
      },
    ]);

    expect(deduped).toHaveLength(3);
    expect(deduped.map((c) => `${c.id}:${c.strengthText}`)).toEqual([
      "d1:500mg",
      "d1:650mg",
      "d2:500mg",
    ]);
  });

  it("maps duplicate raw lines 1-to-1 and separates includedAsDraft === false", () => {
    const items = [makeItem(1, { drugNameRaw: "Paracetamol 500mg" })];
    const suggestions: OcrSuggestion[] = [
      {
        lineNumber: 1,
        raw: "Paracetamol 500mg",
        includedAsDraft: true,
        candidates: [
          {
            id: "c1",
            name: "Para A",
            registrationNumber: "1",
            strengthText: "500mg",
            matchScore: 1,
          },
        ],
      },
      {
        lineNumber: 2,
        raw: "Paracetamol 500mg",
        includedAsDraft: false,
        candidates: [
          {
            id: "c2",
            name: "Para B",
            registrationNumber: "2",
            strengthText: "500mg",
            matchScore: 0.9,
          },
        ],
      },
      {
        lineNumber: 3,
        raw: "Paracetamol 500mg",
        includedAsDraft: false,
        candidates: [
          {
            id: "c3",
            name: "Para C",
            registrationNumber: "3",
            strengthText: "500mg",
            matchScore: 0.8,
          },
        ],
      },
    ];

    const mapped = mapSuggestionsToItems(items, suggestions);
    expect(mapped.itemToSuggestion["item-1"]?.candidates[0].id).toBe("c1");
    expect(mapped.unaddedSuggestions).toHaveLength(2);
    expect(mapped.unaddedSuggestions.map((u) => u.suggestion.lineNumber)).toEqual([
      2, 3,
    ]);

    // After user adds line 2 explicitly, line 2 maps to new item and line 3 stays unadded
    const addedItem = makeItem(2, {
      id: "added-2",
      drugNameRaw: "Paracetamol 500mg",
    });
    const afterAdd = mapSuggestionsToItems(
      [...items, addedItem],
      suggestions,
      { "added-2": mapped.unaddedSuggestions[0].key },
    );
    expect(afterAdd.itemToSuggestion["added-2"]?.candidates[0].id).toBe("c2");
    expect(afterAdd.unaddedSuggestions).toHaveLength(1);
    expect(afterAdd.unaddedSuggestions[0].suggestion.lineNumber).toBe(3);
  });

  it("createItemFromSuggestion never auto-selects drugId and preserves raw OCR", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "uuid-ocr-7" });
    const item = createItemFromSuggestion({
      lineNumber: 7,
      raw: "7. Vitamin C 500mg",
      includedAsDraft: false,
      candidates: [
        {
          id: "should-not-select",
          name: "Vitamin C",
          registrationNumber: "VD-99",
          strengthText: "500mg",
          matchScore: 0.99,
        },
      ],
      parsedFields: {
        strengthText: { value: "500mg", raw: "500mg" },
        dosePerIntake: { value: 1, raw: "1 viên" },
        doseUnit: { value: "viên", raw: "1 viên" },
      },
    });

    expect(item.id).toBe("uuid-ocr-7");
    expect(item.drugId).toBeNull();
    expect(item.matchStatus).toBe("UNMATCHED");
    expect(item.drugNameRaw).toBe("7. Vitamin C 500mg");
    expect(item.drugName).toBe("Vitamin C 500mg");
    expect(item.strengthText).toBe("500mg");
    expect(item.dosePerIntake).toBe(1);
    expect(item.dosageForm).toBeNull();
  });

  it("saveAndConfirmRx runs PATCH -> fresh revision -> POST /confirm when dirty", async () => {
    const base = makeSixItemRx();
    const patched: Rx = { ...base, revision: 2, status: "DRAFT" };
    const confirmed: Rx = {
      ...patched,
      status: "CONFIRMED",
      confirmedRevision: 2,
    };

    const fetcher = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(async (url) => {
      if (url.endsWith("/confirm")) return okJson(confirmed);
      return okJson(patched);
    });
    vi.stubGlobal("fetch", fetcher);

    const onDraftSaved = vi.fn();
    const outcome = await saveAndConfirmRx({
      rx: base,
      items: base.items,
      isDirty: true,
      isGuest: false,
      reviewed: true,
      onDraftSaved,
    });

    expect(outcome.status).toBe("CONFIRMED");
    expect(onDraftSaved).toHaveBeenCalledWith(patched);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][0]).toBe("/api/prescriptions/rx-6");
    expect(
      JSON.parse(String(fetcher.mock.calls[0][1]?.body)).revision,
    ).toBe(1);
    expect(fetcher.mock.calls[1][0]).toBe("/api/prescriptions/rx-6/confirm");
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      revision: 2,
      reviewed: true,
    });
  });

  it("saveAndConfirmRx skips PATCH when not dirty and uses current revision", async () => {
    const base = makeSixItemRx();
    const confirmed: Rx = {
      ...base,
      status: "CONFIRMED",
      confirmedRevision: 1,
    };
    const fetcher = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(async () => okJson(confirmed));
    vi.stubGlobal("fetch", fetcher);

    const outcome = await saveAndConfirmRx({
      rx: base,
      items: base.items,
      isDirty: false,
      isGuest: true,
      reviewed: true,
    });

    expect(outcome.status).toBe("CONFIRMED");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(
      "/api/guest/prescriptions/rx-6/confirm",
    );
  });

  it("saveAndConfirmRx stops before confirm if PATCH fails or returns missing revision", async () => {
    const base = makeSixItemRx();
    const fetcher = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(async () => errJson(409, "REVISION_CONFLICT", "Đơn đã thay đổi"));
    vi.stubGlobal("fetch", fetcher);

    await expect(
      saveAndConfirmRx({
        rx: base,
        items: base.items,
        isDirty: true,
        isGuest: false,
        reviewed: true,
      }),
    ).rejects.toMatchObject({ status: 409, code: "REVISION_CONFLICT" });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(
      isRevisionConflictError(
        new ApiClientError({
          status: 409,
          code: "REVISION_CONFLICT",
          message: "conflict",
        }),
      ),
    ).toBe(true);

    // Missing/invalid revision from PATCH should also stop before /confirm
    const badPatchFetcher = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(async () => okJson({ ...base, revision: undefined, status: "DRAFT" }));
    vi.stubGlobal("fetch", badPatchFetcher);

    await expect(
      saveAndConfirmRx({
        rx: base,
        items: base.items,
        isDirty: true,
        isGuest: false,
        reviewed: true,
      }),
    ).rejects.toThrow();
    expect(badPatchFetcher).toHaveBeenCalledTimes(1);
  });

  it("saveAndConfirmRx preserves patched draft when PATCH succeeds but confirm fails", async () => {
    const base = makeSixItemRx();
    const patched: Rx = { ...base, revision: 2, status: "DRAFT" };
    const fetcher = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(async (url) => {
      if (url.endsWith("/confirm")) {
        return errJson(500, "SERVER_ERROR", "Lỗi tạm thời");
      }
      return okJson(patched);
    });
    vi.stubGlobal("fetch", fetcher);

    const outcome = await saveAndConfirmRx({
      rx: base,
      items: base.items,
      isDirty: true,
      isGuest: false,
      reviewed: true,
    });

    expect(outcome.status).toBe("DRAFT_SAVED_CONFIRM_FAILED");
    if (outcome.status === "DRAFT_SAVED_CONFIRM_FAILED") {
      expect(outcome.patchedRx.revision).toBe(2);
    }
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { drugService } from "../../src/services/frontend/drug.service";

const response = (data: unknown, status = 200) => new Response(
  JSON.stringify(data),
  { status, headers: { "Content-Type": "application/json" } },
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("drugService grouped search", () => {
  it("uses grouped API data when the endpoint supports it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({
      ok: true,
      data: {
        items: [{
          groupKey: "paracetamol",
          displayName: "Paracetamol",
          activeIngredients: ["Paracetamol"],
          strengths: ["500mg", "650mg"],
          dosageForms: ["Viên nén"],
          variantCount: 2,
          sampleManufacturers: ["Nhà sản xuất A"],
          representativeDrugId: "drug-1",
        }],
        totalGroups: 1,
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        catalog: { version: "v1", status: "PUBLISHED", demo: false, clinicalVerified: true },
      },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await drugService.searchDrugs({ query: "paracetamol", grouped: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("grouped=1");
    expect(result.data.grouped).toBe(true);
    expect(result.data.groups[0].variantCount).toBe(2);
  });

  it("groups the legacy flat response when the grouped endpoint is unavailable", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ ok: false, error: { message: "Not found" } }, 404))
      .mockResolvedValueOnce(response({
        ok: true,
        data: {
          items: [
            { id: "drug-1", name: "Paracetamol 500mg", strengthText: "500mg", dosageForm: "Viên nén", manufacturer: "Nhà sản xuất A", ingredientTextRaw: "Paracetamol" },
            { id: "drug-2", name: "Paracetamol 650mg", strengthText: "650mg", dosageForm: "Viên nén", manufacturer: "Nhà sản xuất B", ingredientTextRaw: "Paracetamol" },
          ],
          pagination: { page: 1, limit: 50, total: 2, totalPages: 1 },
          catalog: { version: "v1", status: "PUBLISHED", demo: false, clinicalVerified: true },
        },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await drugService.searchDrugs({ query: "paracetamol", grouped: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.data.grouped).toBe(true);
    expect(result.data.groups).toHaveLength(1);
    expect(result.data.groups[0].strengths).toEqual(["500mg", "650mg"]);
    expect(result.data.groups[0].variantCount).toBe(2);
  });
});

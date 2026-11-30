import { MOCK_DOSAGE_FORMS, MOCK_DRUGS, MOCK_MANUFACTURERS } from "../../mocks/drugs";
import { DrugDetail, DrugSummary, ServiceResult } from "./types";

const delay = (ms = 220) => new Promise((resolve) => setTimeout(resolve, ms));

export interface DrugSearchFilter {
  query?: string;
  dosageForm?: string;
  manufacturer?: string;
  page?: number;
  pageSize?: number;
}

export interface DrugSearchPage {
  items: DrugSummary[];
  total: number;
  page: number;
  totalPages: number;
  dosageForms: string[];
  manufacturers: string[];
}

export const drugService = {
  async searchDrugs(filter: DrugSearchFilter = {}): Promise<ServiceResult<DrugSearchPage>> {
    await delay(220);
    const q = (filter.query ?? "").trim().toLowerCase();
    const form = (filter.dosageForm ?? "").trim();
    const mfg = (filter.manufacturer ?? "").trim();
    const pageSize = filter.pageSize ?? 6;
    const page = Math.max(1, filter.page ?? 1);

    const matched = MOCK_DRUGS.filter((d) => {
      const okQuery =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.registrationNumber.toLowerCase().includes(q) ||
        d.activeIngredients.some((a) => a.toLowerCase().includes(q));
      const okForm = !form || d.dosageForm === form;
      const okMfg = !mfg || d.manufacturer === mfg;
      return okQuery && okForm && okMfg;
    });

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      sourceMode: "MOCK",
      data: {
        items: matched.slice(start, start + pageSize),
        total,
        page: safePage,
        totalPages,
        dosageForms: MOCK_DOSAGE_FORMS,
        manufacturers: MOCK_MANUFACTURERS,
      },
    };
  },

  async getDrugById(id: string): Promise<ServiceResult<DrugDetail | null>> {
    await delay(200);
    const found = MOCK_DRUGS.find((d) => d.id === id) ?? null;
    return {
      sourceMode: "MOCK",
      data: found,
    };
  },
};


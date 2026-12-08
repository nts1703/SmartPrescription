import type {
  DrugDetail,
  DrugSummary,
  ServiceResult,
} from "./types";

import {
  mapHttpStatusToError,
} from "../api-client";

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

type Catalog = {
  version: string;
  status: string;
  demo: boolean;
  clinicalVerified: boolean;
};

type DrugRow = {
  id: string;
  name: string;
  registrationNumber?: string | null;
  strengthText?: string | null;
  dosageForm?: string | null;
  manufacturer?: string | null;
  country?: string | null;
  packaging?: string | null;
  route?: string | null;
  ingredientTextRaw?: string | null;
  ingredientMappingStatus?: string | null;
};

type SearchResponse = {
  items: DrugRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  catalog: Catalog;
};

type DetailResponse = DrugRow & {
  documents?: NonNullable<DrugDetail["documents"]>;
  catalog: Catalog;
  source: {
    name: string;
  };
  ingredients?: {
    ingredientNameRaw?: string | null;
  }[];
};

async function request<T>(
  url: string
): Promise<T> {

  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
  });

  const body = await response.json()
    .catch(() => null);

  if (!response.ok) {
    throw mapHttpStatusToError(
      response.status,
      body?.error?.message
    );
  }

  if (body?.ok !== true || body.data == null) {
    throw new Error(
      "Invalid Backend API response"
    );
  }

  return body.data as T;
}

function unique(values: string[]): string[] {
  return [...new Set(
    values.filter(v => v.trim())
  )].sort();
}

function mapDrug(
  row: DrugRow,
  catalog: Catalog
): DrugSummary {

  return {
    id: row.id,
    name: row.name,
    registrationNumber:
      row.registrationNumber ?? "",
    strength: row.strengthText ?? "",
    dosageForm: row.dosageForm ?? "",
    manufacturer: row.manufacturer ?? "",
    country: row.country ?? "",
    packaging: row.packaging ?? "",

    activeIngredients:
      row.ingredientTextRaw
        ? [row.ingredientTextRaw]
        : [],

    verificationStatus:
      catalog.clinicalVerified &&
      catalog.status === "PUBLISHED" &&
      row.ingredientMappingStatus === "VERIFIED"
        ? "VERIFIED"
        : row.ingredientMappingStatus === "NEEDS_REVIEW"
          ? "CANDIDATE"
          : "UNKNOWN",

    dataVersion: catalog.version,
    isMock: false,
  };
}

export const drugService = {

  async searchDrugs(
    filter: DrugSearchFilter = {}
  ): Promise<ServiceResult<DrugSearchPage>> {

    const params = new URLSearchParams({
      q: filter.query ?? "",
      dosageForm: filter.dosageForm ?? "",
      manufacturer: filter.manufacturer ?? "",
      page: String(filter.page ?? 1),
      limit: String(filter.pageSize ?? 6),
    });

    const result = await request<SearchResponse>(
      `/api/drugs?${params}`
    );

    const items = result.items.map(
      row => mapDrug(row, result.catalog)
    );

    return {
      sourceMode: "API",
      data: {
        items,
        total: result.pagination.total,
        page: result.pagination.page,
        totalPages: Math.min(
          1000,
          Math.max(1, result.pagination.totalPages)
        ),

        dosageForms: unique([
          filter.dosageForm ?? "",
          ...items.map(x => x.dosageForm),
        ]),

        manufacturers: unique([
          filter.manufacturer ?? "",
          ...items.map(x => x.manufacturer),
        ]),
      },
    };
  },

  async getDrugById(
    id: string
  ): Promise<ServiceResult<DrugDetail | null>> {

    try {

      const row = await request<DetailResponse>(
        `/api/drugs/${encodeURIComponent(id)}`
      );

      const ingredients = unique(
        (row.ingredients ?? []).map(
          x => x.ingredientNameRaw ?? ""
        )
      );

      const data: DrugDetail = {
        ...mapDrug(row, row.catalog),

        activeIngredients: ingredients.length
          ? ingredients
          : row.ingredientTextRaw
            ? [row.ingredientTextRaw]
            : [],

        route: row.route ?? undefined,
        dataSourceName: row.source.name,
        sameIngredientDrugs: [],
        documents: row.documents ?? [],
      };

      return {
        sourceMode: "API",
        data,
      };

    } catch (error) {

      if (
        typeof error === "object" &&
        error !== null &&
        "status" in error &&
        error.status === 404
      ) {
        return {
          sourceMode: "API",
          data: null,
        };
      }

      throw error;
    }
  },
};

import type { DrugDetail, DrugSummary, ServiceResult } from "./types";
import { mapHttpStatusToError } from "../api-client";

export interface DrugSearchFilter {
  query?: string;
  dosageForm?: string;
  strength?: string;
  manufacturer?: string;
  page?: number;
  pageSize?: number;
  grouped?: boolean;
}

export interface DrugGroupSummary {
  groupKey: string;
  displayName: string;
  activeIngredients: string[];
  strengths: string[];
  dosageForms: string[];
  variantCount: number;
  sampleManufacturers: string[];
  representativeDrugId: string;
  variants?: DrugSummary[];
}

export interface DrugSearchPage {
  items: DrugSummary[];
  groups: DrugGroupSummary[];
  grouped: boolean;
  total: number;
  page: number;
  totalPages: number;
  dosageForms: string[];
  manufacturers: string[];
}

export interface DrugVariantPage {
  items: DrugSummary[];
  total: number;
  page: number;
  totalPages: number;
}

type Catalog = {
  version: string;
  status: string;
  demo: boolean;
  clinicalVerified: boolean;
};
type FacetItem = string | { value: string; count: number };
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
  pagination: { page: number; limit: number; total: number; totalPages: number };
  catalog: Catalog;
};
type GroupRow = Omit<DrugGroupSummary, "variants">;
type GroupedSearchResponse = {
  items: GroupRow[];
  totalGroups: number;
  pagination: { page: number; limit: number; total: number; totalPages: number };
  facets?: { dosageForms?: FacetItem[]; manufacturers?: FacetItem[] };
  catalog: Catalog;
};
type DetailResponse = DrugRow & {
  documents?: NonNullable<DrugDetail["documents"]>;
  catalog: Catalog;
  source: { name: string };
  ingredients?: { ingredientNameRaw?: string | null }[];
};

async function request<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw mapHttpStatusToError(response.status, body?.error?.message);
  }
  if (body?.ok !== true || body.data == null) {
    throw new Error("Phản hồi API thuốc không hợp lệ");
  }
  return body.data as T;
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
}

function mapDrug(row: DrugRow, catalog: Catalog): DrugSummary {
  return {
    id: row.id,
    name: row.name,
    registrationNumber: row.registrationNumber ?? "",
    strength: row.strengthText ?? "",
    dosageForm: row.dosageForm ?? "",
    manufacturer: row.manufacturer ?? "",
    country: row.country ?? "",
    packaging: row.packaging ?? "",
    activeIngredients: row.ingredientTextRaw ? [row.ingredientTextRaw] : [],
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

function facetValues(values?: FacetItem[]): string[] {
  return unique((values ?? []).map((item) =>
    typeof item === "string" ? item : item.value,
  ));
}

function normalizeGroupName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:mcg|mg|g|ml|iu|%)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function groupFlatItems(items: DrugSummary[]): DrugGroupSummary[] {
  const grouped = new Map<string, DrugSummary[]>();
  for (const item of items) {
    const key = normalizeGroupName(item.name) || item.name.toLowerCase().trim();
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  }
  return [...grouped.entries()].map(([groupKey, variants]) => ({
    groupKey,
    displayName: variants[0]?.name ?? groupKey,
    activeIngredients: unique(variants.flatMap((item) => item.activeIngredients)),
    strengths: unique(variants.map((item) => item.strength)),
    dosageForms: unique(variants.map((item) => item.dosageForm)),
    variantCount: variants.length,
    sampleManufacturers: unique(variants.map((item) => item.manufacturer)).slice(0, 3),
    representativeDrugId: variants[0]?.id ?? "",
    variants,
  }));
}

function isGroupResponse(value: unknown): value is GroupedSearchResponse {
  if (!value || typeof value !== "object") return false;
  const response = value as Partial<GroupedSearchResponse>;
  return typeof response.totalGroups === "number" &&
    Array.isArray(response.items) && !!response.catalog;
}

function searchParams(filter: DrugSearchFilter, pageSize = filter.pageSize ?? 20) {
  return new URLSearchParams({
    q: filter.query ?? "",
    dosageForm: filter.dosageForm ?? "",
    strength: filter.strength ?? "",
    manufacturer: filter.manufacturer ?? "",
    page: String(filter.page ?? 1),
    limit: String(pageSize),
  });
}

export const drugService = {
  async searchDrugs(filter: DrugSearchFilter = {}): Promise<ServiceResult<DrugSearchPage>> {
    const grouped = filter.grouped ?? false;
    if (grouped) {
      const params = searchParams(filter);
      params.set("grouped", "1");
      try {
        const result = await request<unknown>("/api/drugs/search?" + params.toString());
        if (isGroupResponse(result)) {
          return {
            sourceMode: "API",
            data: {
              items: [],
              groups: result.items,
              grouped: true,
              total: result.totalGroups,
              page: result.pagination.page,
              totalPages: Math.max(1, result.pagination.totalPages),
              dosageForms: facetValues(result.facets?.dosageForms),
              manufacturers: facetValues(result.facets?.manufacturers),
            },
          };
        }
      } catch {
        // Older deployments may not have the grouped endpoint; use the flat route below.
      }
    }

    const params = searchParams(
      filter,
      grouped ? Math.max(filter.pageSize ?? 20, 50) : filter.pageSize ?? 6,
    );
    const result = await request<SearchResponse>("/api/drugs?" + params.toString());
    const flatItems = result.items.map((row) => mapDrug(row, result.catalog));
    const groups = grouped ? groupFlatItems(flatItems) : [];
    return {
      sourceMode: "API",
      data: {
        items: grouped ? [] : flatItems,
        groups,
        grouped,
        total: grouped ? groups.length : result.pagination.total,
        page: grouped ? 1 : result.pagination.page,
        totalPages: grouped ? 1 : Math.min(1000, Math.max(1, result.pagination.totalPages)),
        dosageForms: unique([filter.dosageForm ?? "", ...flatItems.map((item) => item.dosageForm)]),
        manufacturers: unique([filter.manufacturer ?? "", ...flatItems.map((item) => item.manufacturer)]),
      },
    };
  },

  async listGroupVariants(
    name: string,
    filters: Pick<DrugSearchFilter, "manufacturer" | "strength" | "dosageForm"> = {},
    page = 1,
    pageSize = 20,
  ): Promise<ServiceResult<DrugVariantPage>> {
    const params = new URLSearchParams({
      name,
      manufacturer: filters.manufacturer ?? "",
      strength: filters.strength ?? "",
      dosageForm: filters.dosageForm ?? "",
      page: String(page),
      limit: String(pageSize),
    });
    try {
      const result = await request<SearchResponse>(
        "/api/drugs/groups/variants?" + params.toString(),
      );
      return {
        sourceMode: "API",
        data: {
          items: result.items.map((row) => mapDrug(row, result.catalog)),
          total: result.pagination.total,
          page: result.pagination.page,
          totalPages: Math.max(1, result.pagination.totalPages),
        },
      };
    } catch {
      const fallback = await this.searchDrugs({
        query: name,
        manufacturer: filters.manufacturer,
        strength: filters.strength,
        dosageForm: filters.dosageForm,
        page: 1,
        pageSize: 50,
        grouped: false,
      });
      const key = normalizeGroupName(name);
      const matched = fallback.data.items.filter(
        (item) => normalizeGroupName(item.name) === key ||
          item.name.toLowerCase().trim() === name.toLowerCase().trim(),
      );
      return {
        sourceMode: fallback.sourceMode,
        data: { items: matched, total: matched.length, page: 1, totalPages: 1 },
      };
    }
  },

  async getDrugById(id: string): Promise<ServiceResult<DrugDetail | null>> {
    try {
      const row = await request<DetailResponse>("/api/drugs/" + encodeURIComponent(id));
      const ingredients = unique((row.ingredients ?? []).map((item) => item.ingredientNameRaw ?? ""));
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
      return { sourceMode: "API", data };
    } catch (error) {
      if (typeof error === "object" && error !== null && "status" in error && error.status === 404) {
        return { sourceMode: "API", data: null };
      }
      throw error;
    }
  },
};

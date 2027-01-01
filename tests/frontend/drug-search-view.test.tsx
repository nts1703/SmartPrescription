// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { drugService } from "@/services/frontend/drug.service";
import type { DrugGroupSummary } from "@/services/frontend/drug.service";
import { DrugSearchView } from "@/features/drugs/DrugSearchView";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/services/frontend/drug.service", () => ({
  drugService: {
    searchDrugs: vi.fn(),
    listGroupVariants: vi.fn(),
  },
}));

const groups: DrugGroupSummary[] = Array.from({ length: 15 }, (_, index) => ({
  groupKey: `medicine-${index + 1}`,
  displayName: `Thuốc mẫu ${index + 1}`,
  activeIngredients: [`Hoạt chất ${index + 1}`],
  strengths: ["500mg"],
  dosageForms: ["Viên nén"],
  variantCount: index + 1,
  sampleManufacturers: [`Nhà sản xuất ${index + 1}`],
  representativeDrugId: `drug-${index + 1}`,
}));

const searchMock = vi.mocked(drugService.searchDrugs);

afterEach(() => cleanup());

function groupHeadingCount() {
  return screen.getAllByRole("heading", { level: 2 }).length;
}

describe("DrugSearchView grouped result density", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/drugs");
    vi.clearAllMocks();
    searchMock.mockImplementation(async (filter = {}) => ({
      sourceMode: "API",
      data: filter.grouped
        ? {
            items: [],
            groups: groups.slice(((filter.page ?? 1) - 1) * (filter.pageSize ?? 20), (filter.page ?? 1) * (filter.pageSize ?? 20)),
            grouped: true,
            total: groups.length,
            page: filter.page ?? 1,
            totalPages: Math.ceil(groups.length / (filter.pageSize ?? 20)),
            dosageForms: ["Viên nén"],
            manufacturers: ["Nhà sản xuất 1"],
          }
        : {
            items: [],
            groups: [],
            grouped: false,
            total: 123,
            page: filter.page ?? 1,
            totalPages: 21,
            dosageForms: ["Viên nén"],
            manufacturers: ["Nhà sản xuất 1"],
          },
    }));
    vi.mocked(drugService.listGroupVariants).mockResolvedValue({
      sourceMode: "API",
      data: { items: [], total: 0, page: 1, totalPages: 1 },
    });
  });

  it("shows six groups by default and expands to twelve per page", async () => {
    render(<DrugSearchView />);

    await screen.findByRole("heading", { name: "Thuốc mẫu 1" });
    await waitFor(() => expect(groupHeadingCount()).toBe(6));
    expect(screen.getByRole("button", { name: "Xem tất cả (15 loại thuốc · 123 SĐK)" })).toBeTruthy();
    expect(screen.queryByText(/Trang 1 \/ 2/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả (15 loại thuốc · 123 SĐK)" }));
    await waitFor(() => expect(groupHeadingCount()).toBe(12));
    expect(screen.getByRole("button", { name: "Thu gọn (chỉ xem 6 loại tiêu biểu)" })).toBeTruthy();
    expect(screen.getByText("Trang 1 / 2")).toBeTruthy();
    expect(searchMock).toHaveBeenCalledWith(expect.objectContaining({ grouped: true, pageSize: 12 }));

    fireEvent.click(screen.getByRole("button", { name: "Thu gọn (chỉ xem 6 loại tiêu biểu)" }));
    await waitFor(() => expect(groupHeadingCount()).toBe(6));
    expect(screen.queryByText("Trang 1 / 2")).toBeNull();
  });

  it("collapses expanded results when the query or a filter changes", async () => {
    render(<DrugSearchView />);
    await screen.findByRole("heading", { name: "Thuốc mẫu 1" });
    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả (15 loại thuốc · 123 SĐK)" }));
    await waitFor(() => expect(groupHeadingCount()).toBe(12));

    fireEvent.change(screen.getByLabelText("Từ khóa"), { target: { value: "para" } });
    await waitFor(() => expect(groupHeadingCount()).toBe(6));
    expect(screen.queryByRole("button", { name: "Thu gọn (chỉ xem 6 loại tiêu biểu)" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả (15 loại thuốc · 123 SĐK)" }));
    await waitFor(() => expect(groupHeadingCount()).toBe(12));
    fireEvent.change(screen.getByLabelText("Dạng bào chế"), { target: { value: "Viên nén" } });
    await waitFor(() => expect(groupHeadingCount()).toBe(6));
    expect(screen.queryByRole("button", { name: "Thu gọn (chỉ xem 6 loại tiêu biểu)" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả (15 loại thuốc · 123 SĐK)" }));
    await waitFor(() => expect(groupHeadingCount()).toBe(12));
    fireEvent.change(screen.getByLabelText("Nhà sản xuất"), { target: { value: "Nhà sản xuất 1" } });
    await waitFor(() => expect(groupHeadingCount()).toBe(6));
    expect(screen.queryByRole("button", { name: "Thu gọn (chỉ xem 6 loại tiêu biểu)" })).toBeNull();
  });

  it("resets to six groups when returning from the all-registration tab", async () => {
    const view = render(<DrugSearchView />);
    await screen.findByRole("heading", { name: "Thuốc mẫu 1" });
    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả (15 loại thuốc · 123 SĐK)" }));
    await waitFor(() => expect(groupHeadingCount()).toBe(12));

    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả SĐK" }));
    await screen.findByText("Trang 1 / 21");
    fireEvent.click(screen.getByRole("button", { name: "Gom theo tên thuốc" }));
    view.unmount();
    const returnedView = render(<DrugSearchView key={window.location.search} />);
    void returnedView;
    await waitFor(() => expect(groupHeadingCount()).toBe(6));
    expect(screen.queryByText(/Trang 1 \/ 2/)).toBeNull();
  });
});

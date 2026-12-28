"use client";
import { useEndpoint } from "@/services/frontend/use-resource";
import { Button } from "@/components/ui/Button";
const labels = {
  users: "Người dùng",
  drugs: "Thuốc",
  ingredients: "Hoạt chất",
  interactions: "Tương tác",
  prescriptions: "Đơn thuốc",
  verifiedLinks: "Ánh xạ đã xác minh",
};
export function AdminStatistics() {
  const { data, error, reload } = useEndpoint<Record<string, number>>(
    "/api/admin/statistics",
  );
  return (
    <section>
      <h2 className="font-bold">Thống kê hệ thống</h2>
      {error ? (
        <p role="alert">
          {error} <Button onClick={reload}>Tải lại</Button>
        </p>
      ) : data ? (
        <dl className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.entries(labels).map(([key, label]) => (
            <div key={key} className="bg-white rounded border p-4">
              <dt>{label}</dt>
              <dd className="text-2xl font-bold">{data[key]}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>Đang tải thống kê...</p>
      )}
    </section>
  );
}

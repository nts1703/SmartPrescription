"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import {
  profiles,
  message,
  rxLink,
  type Profile,
} from "@/services/frontend/live-api";
import { listRx, activeMeds, type Med } from "@/services/frontend/rx-live";
export function DashboardView() {
  const [p, setP] = useState<Profile[]>([]),
    [total, setTotal] = useState<number | null>(null),
    [meds, setMeds] = useState<(Med & { profileName: string })[]>([]),
    [err, setErr] = useState(""),
    [truncated, setTruncated] = useState(false),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [p, r] = await Promise.all([profiles(), listRx()]);
        const m = await Promise.all(
          p.map(async (x) => ({
            profile: x.name,
            ...(await activeMeds(x.id)),
          })),
        );
        if (active) {
          setP(p);
          setTotal(r.pagination.total);
          setMeds(
            m.flatMap((x) =>
              x.items.map((i) => ({ ...i, profileName: x.profile })),
            ),
          );
          setTruncated(m.some((x) => x.truncated));
        }
      } catch (e) {
        if (active) setErr(message(e));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Tổng quan cá nhân & hồ sơ</h1>
      {err ? (
        <Alert tone="danger" title="Không thể tải dữ liệu">
          {err} <Link href="/login">Đăng nhập</Link>
        </Alert>
      ) : loading ? (
        <p>Đang tải...</p>
      ) : (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            {[
              ["Đơn thuốc", total],
              ["Hồ sơ", p.length],
              ["Thuốc đang dùng trả về", meds.length],
            ].map(([label, n]) => (
              <Card key={label} className="p-5">
                <p>{label}</p>
                <p className="text-2xl font-bold">{n}</p>
              </Card>
            ))}
          </div>
          <div className="flex gap-2">
            <Link href="/profiles">
              <Button variant="outline">Quản lý hồ sơ</Button>
            </Link>
            <Link href="/prescriptions/new">
              <Button>Tạo đơn</Button>
            </Link>
          </div>
          <Card className="p-5 space-y-2">
            <h2 className="font-bold">Thuốc đang sử dụng</h2>
            {truncated && (
              <Alert tone="warning" title="Danh sách giới hạn">
                Một hoặc nhiều hồ sơ có hơn 100 dòng thuốc đang dùng.
              </Alert>
            )}
            {!meds.length && <p>Chưa có thuốc được đánh dấu đang dùng.</p>}
            {meds.map((m) => (
              <div key={m.id} className="border rounded-lg p-3">
                <p className="font-bold">
                  {m.drugName} · {m.strengthText}
                </p>
                <p>
                  {m.profileName} · {m.usageStatus}
                </p>
                <Link
                  className="text-teal-700 underline"
                  href={rxLink(m.prescriptionId, "review", false)}
                >
                  Rà soát đơn để cập nhật trạng thái (cần xác nhận lại)
                </Link>
              </div>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}

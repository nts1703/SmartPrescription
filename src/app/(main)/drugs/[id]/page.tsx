"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

import {
  drugService,
} from "@/services/frontend/drug.service";

import type {
  DrugDetail,
} from "@/services/frontend/types";

export default function DrugDetailPage() {

  const params = useParams<{ id: string }>();
  const id = params.id;

  const [drug, setDrug] =
    useState<DrugDetail | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setDrug(null);

    drugService.getDrugById(id)
      .then(result => {
        if (active) setDrug(result.data);
      })
      .catch(err => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Kh\u00F4ng th\u1EC3 t\u1EA3i d\u1EEF li\u1EC7u"
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">

      <Link
        href="/drugs"
        className="text-teal-700 hover:underline"
      >
        {"\u2190 Quay l\u1EA1i tra c\u1EE9u thu\u1ED1c"}
      </Link>

      {loading ? (
        <p className="mt-6">
          {"\u0110ang t\u1EA3i d\u1EEF li\u1EC7u..."}
        </p>
      ) : error ? (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
          {error}
        </div>
      ) : !drug ? (
        <p className="mt-6">
          {"Kh\u00F4ng t\u00ECm th\u1EA5y thu\u1ED1c."}
        </p>
      ) : (
        <>
          <section className="mt-6 rounded-xl border bg-white p-6">

            <h1 className="text-2xl font-bold">
              {drug.name}
            </h1>

            <div className="mt-3 text-sm text-amber-800">
              {drug.verificationStatus}
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2">

              {[
                ["S\u1ED1 \u0111\u0103ng k\u00FD", drug.registrationNumber],
                ["Ho\u1EA1t ch\u1EA5t", drug.activeIngredients.join("; ")],
                ["H\u00E0m l\u01B0\u1EE3ng", drug.strength],
                ["D\u1EA1ng b\u00E0o ch\u1EBF", drug.dosageForm],
                ["\u0110\u01B0\u1EDDng d\u00F9ng", drug.route],
                ["Nh\u00E0 s\u1EA3n xu\u1EA5t", drug.manufacturer],
                ["Qu\u1ED1c gia", drug.country],
                ["\u0110\u00F3ng g\u00F3i", drug.packaging],
                ["Ngu\u1ED3n d\u1EEF li\u1EC7u", drug.dataSourceName],
                ["Phi\u00EAn b\u1EA3n d\u1EEF li\u1EC7u", drug.dataVersion],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-sm text-slate-500">
                    {label}
                  </p>
                  <p className="mt-1 font-medium">
                    {value || "Ch\u01B0a c\u00F3 d\u1EEF li\u1EC7u"}
                  </p>
                </div>
              ))}

            </div>
          </section>

          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="font-bold">Tài liệu thuốc từ nguồn đăng ký</h2>
            {!drug.documents?.length && <p>Chưa có tài liệu trong danh mục.</p>}
            {drug.documents?.map(d=><div key={d.id} className="border-b border-slate-100 pb-2"><p>{d.title||d.documentType}</p>{d.url&&/^https?:\/\//i.test(d.url)?<a href={d.url} target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">Mở tài liệu nguồn</a>:<p className="text-xs text-slate-500">Chưa có liên kết công khai.</p>}</div>)}
            <p className="text-xs text-slate-500">Tài liệu nguồn không đồng nghĩa thông tin đã được xác minh lâm sàng.</p>
          </section>
          <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            {"D\u1EEF li\u1EC7u danh m\u1EE5c ch\u01B0a \u0111\u01B0\u1EE3c x\u00E1c minh l\u00E2m s\u00E0ng. Kh\u00F4ng s\u1EED d\u1EE5ng \u0111\u1EC3 t\u1EF1 thay \u0111\u1ED5i \u0111i\u1EC1u tr\u1ECB."}
          </section>
        </>
      )}
    </main>
  );
}

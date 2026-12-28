import React from "react";
import { DrugSearchView } from "@/features/drugs/DrugSearchView";

export default function DrugsPage() {
return <React.Suspense fallback={<p>Đang tải tra cứu...</p>}><DrugSearchView /></React.Suspense>;
}

import React from "react";
import { PrescriptionHistoryView } from "../../../features/account/PrescriptionHistoryView";
export default async function PrescriptionsHistoryPage({ searchParams }: { searchParams: Promise<{ profileId?: string }> }) {
  const { profileId } = await searchParams;
  return <PrescriptionHistoryView initialProfileId={profileId} />;
}

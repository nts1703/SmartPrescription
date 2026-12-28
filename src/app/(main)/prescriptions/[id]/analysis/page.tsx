import { PrescriptionAnalysisView } from "@/features/prescriptions/PrescriptionAnalysisView";
export default async function Page({searchParams,params}:{searchParams:Promise<{guest?:string}>;params:Promise<{id:string}>}) {
 const isGuest=(await searchParams).guest==="1";
 return <PrescriptionAnalysisView key={String(isGuest)} isGuest={isGuest} prescriptionId={(await params).id}/>;
}
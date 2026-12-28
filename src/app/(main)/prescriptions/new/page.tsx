import { NewPrescriptionView } from "@/features/prescriptions/NewPrescriptionView";
export default async function Page({searchParams}:{searchParams:Promise<{guest?:string}>}) {
 const isGuest=(await searchParams).guest==="1";
 return <NewPrescriptionView key={String(isGuest)} isGuest={isGuest} />;
}
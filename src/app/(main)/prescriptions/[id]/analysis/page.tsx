import { PrescriptionAnalysisView } from '@/features/prescriptions/PrescriptionAnalysisView';
export default async function Page({params}:{params:Promise<{id:string}>}){return <PrescriptionAnalysisView prescriptionId={(await params).id}/>;}

import { PrescriptionReviewView } from '@/features/prescriptions/PrescriptionReviewView';
export default async function Page({params}:{params:Promise<{id:string}>}){return <PrescriptionReviewView prescriptionId={(await params).id}/>;}

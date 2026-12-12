"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {Input} from '@/components/ui/Input';
import {Select} from '@/components/ui/Select';
import {Alert} from '@/components/ui/Alert';
import {Badge} from '@/components/ui/Badge';
import {Checkbox} from '@/components/ui/Checkbox';
import {drugService} from '@/services/frontend/drug.service';
import {getRx,patchRx,confirmRx,analyzeRx,activeMeds,emptyItem,type Rx,type Item,type Med,type Candidate,type Usage} from '@/services/frontend/rx-live';
import {guestMode,rxLink,message} from '@/services/frontend/live-api';
import type {DrugSummary} from '@/services/frontend/types';
export function PrescriptionReviewView({prescriptionId}:{prescriptionId:string}){
 const router=useRouter();const [rx,setRx]=useState<Rx|null>(null),[items,setItems]=useState<Item[]>([]),[dirty,setDirty]=useState(false),[reviewed,setReviewed]=useState(false),[ack,setAck]=useState(false),[err,setErr]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[isGuest,setGuest]=useState(false),[search,setSearch]=useState<Record<string,DrugSummary[]>>({}),[meds,setMeds]=useState<Med[]>([]),[context,setContext]=useState<string[]>([]),[medNote,setMedNote]=useState(''),[loading,setLoading]=useState(true);
 function accept(r:Rx){setRx(r);setItems(r.items);setDirty(false);setReviewed(false);setSearch({});}
 async function load(){setLoading(true);setErr('');try{const g=guestMode();setGuest(g);const r=await getRx(prescriptionId,g);accept(r);setContext([]);setMeds([]);setMedNote('');if(!g&&r.profileId){try{const m=await activeMeds(r.profileId);setMeds(m.items.filter(i=>i.prescriptionId!==r.id));if(m.truncated)setMedNote('Danh sách thuốc đang dùng được giới hạn 100 dòng.');}catch(e){setMedNote(message(e));}}}catch(e){setErr(message(e));}finally{setLoading(false);}}
 useEffect(()=>{void load();},[prescriptionId]);
 function edit(id:string,part:Partial<Item>){setItems(prev=>prev.map(i=>i.id===id?{...i,...part}:i));setDirty(true);setReviewed(false);setNotice('');}
 function add(){setItems(prev=>[...prev,emptyItem()]);setDirty(true);setReviewed(false);}
 async function run(action:'save'|'confirm'|'analyze'){if(!rx||busy)return;setBusy(true);setErr('');setNotice('');try{if(action==='save'){accept(await patchRx(rx,items,isGuest));setNotice('Đã lưu bản nháp. Hãy kiểm tra lại và xác nhận revision mới.');}else if(action==='confirm'){if(dirty||!reviewed||rx.status!=='DRAFT')throw new Error('Lưu bản nháp trước, rồi xác nhận đã rà soát toàn bộ dòng thuốc.');accept(await confirmRx(rx,isGuest));setNotice('Đã xác nhận đơn thuốc.');}else{if(dirty||!ack||rx.status==='DRAFT'||rx.confirmedRevision!==rx.revision)throw new Error('Đơn chưa được xác nhận ở revision hiện tại hoặc chưa đồng ý phạm vi phân tích.');await analyzeRx(rx,context,isGuest);router.push(rxLink(rx.id,'analysis',isGuest));}}catch(e){setErr(message(e));}finally{setBusy(false);}}
 async function find(i:Item){if(!i.drugName.trim())return;setErr('');try{const r=await drugService.searchDrugs({query:i.drugName.trim(),pageSize:20});setSearch(p=>({...p,[i.id]:r.data.items}));}catch(e){setErr(message(e));}}
 function choose(i:Item,c:Pick<Candidate,'id'|'name'>){edit(i.id,{drugId:c.id,drugName:c.name,matchStatus:'MANUAL'});}
 const locked=busy||loading;
 if(loading)return <p>Đang tải đơn thuốc...</p>;
 if(!rx)return <div className="space-y-3"><Alert tone="danger" title="Không thể tải đơn">{err}</Alert><Button onClick={load}>Thử lại</Button> <Link href="/guest">Phiên khách</Link> <Link href="/login">Đăng nhập</Link></div>;
 const confirmed=!dirty&&rx.status!=='DRAFT'&&rx.confirmedRevision===rx.revision;
 const suggestions=rx.ocr?.extractedFields?.prescriptionRevision===rx.revision?rx.ocr.extractedFields.suggestions??[]:[];
 // V543.3 - Retrieve OCR continuation evidence.
function getOcrContinuation(i: Item): string[] {
    if (!i.drugNameRaw) {
        return [];
    }

    const matches = suggestions.filter(
        s =>
            s.includedAsDraft &&
            s.raw === i.drugNameRaw
    );

    if (matches.length !== 1) {
        return [];
    }

    const suggestion = matches[0];

    if (
        suggestion.continuationRequiresReview !== true ||
        !Array.isArray(suggestion.continuationLines)
    ) {
        return [];
    }

    return suggestion.continuationLines.filter(
        (line): line is string =>
            typeof line === 'string' &&
            line.trim().length > 0
    );
}
 return <div className="space-y-5"><div className="flex flex-wrap justify-between gap-4"><div><h1 className="text-2xl font-bold">{rx.title??'Đơn thuốc'}</h1><div className="flex gap-2 mt-2"><Badge tone="info">Revision #{rx.revision}</Badge><Badge tone={confirmed?'success':'warning'}>{confirmed?'Đã xác nhận':'Chưa xác nhận'}</Badge></div></div><Button variant="outline" disabled={locked} onClick={()=>{if(!dirty||window.confirm('Bỏ thay đổi chưa lưu và tải lại?'))void load();}}>Tải lại</Button></div>{err&&<Alert tone="danger" title="Lỗi">{err}</Alert>}{notice&&<Alert tone="success" title="Thông báo">{notice}</Alert>}<Alert tone="warning" title="Bắt buộc rà soát">Không tự chọn thuốc từ OCR. Đối chiếu tên, hàm lượng và liều trên đơn gốc; mọi lần lưu thay đổi đều tạo revision mới và hủy xác nhận cũ.</Alert><div className="grid lg:grid-cols-12 gap-5"><Card className="lg:col-span-4 p-4 space-y-3 h-fit"><h2 className="font-bold">Ảnh & văn bản OCR</h2>{rx.imageUrl&&<img src={rx.imageUrl} alt="Ảnh đơn thuốc" className="w-full max-h-72 object-contain"/>}<p className="text-xs">Độ tin cậy tổng thể OCR: {rx.ocr?.confidence==null?'Chưa có':`${rx.ocr.confidence.toFixed(1)}%`}. Không phải độ chính xác từng trường.</p><pre className="whitespace-pre-wrap break-words text-xs bg-slate-50 p-3">{rx.ocr?.rawText??'Không có văn bản OCR'}</pre></Card><div className="lg:col-span-8 space-y-4"><Button disabled={locked||items.length>=100} onClick={add}>+ Thêm dòng thuốc</Button>{items.map((i,n)=><Card key={i.id} className="p-5 space-y-3"><div className="flex justify-between gap-2"><h3 className="font-bold">Thuốc #{n+1} · {i.drugId?'Đã chọn từ danh mục':'Chưa đối sánh'}</h3><Button variant="danger" size="sm" disabled={locked} onClick={()=>{setItems(x=>x.filter(a=>a.id!==i.id));setDirty(true);setReviewed(false);}}>Xóa dòng</Button></div>
{i.drugNameRaw && (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">

        <p className="text-xs font-semibold text-slate-600">
            OCR gốc
        </p>

        <p className="text-sm whitespace-pre-wrap break-words">
            {i.drugNameRaw}
        </p>

        {getOcrContinuation(i).length > 0 && (
            <div className="border-t border-slate-200 pt-2 space-y-2">

                <p className="text-xs font-semibold text-amber-700">
                    Nội dung OCR nối dòng
                </p>

                <pre className="text-sm whitespace-pre-wrap break-words font-sans">
                    {getOcrContinuation(i).join('\n')}
                </pre>

                <p className="text-xs text-amber-700">
                    Nội dung nối dòng chưa được xác minh.
                    Cần đối chiếu với ảnh đơn gốc trước khi xác nhận.
                </p>

            </div>
        )}

    </div>
)}
<Input label="Tên thuốc / tên tìm kiếm" value={i.drugName} disabled={locked} onChange={e=>edit(i.id,{drugName:e.target.value,drugId:null,matchStatus:'UNMATCHED'})}/><div className="flex gap-2"><Button size="sm" variant="outline" disabled={locked} onClick={()=>find(i)}>Tìm trong danh mục thật</Button>{i.drugId&&<Button size="sm" variant="outline" disabled={locked} onClick={()=>edit(i.id,{drugId:null,matchStatus:'UNMATCHED'})}>Bỏ đối sánh</Button>}</div>{suggestions.filter(s=>s.includedAsDraft&&s.raw===i.drugNameRaw).flatMap(s=>s.candidates).map((c,j)=><button type="button" key={`${c.id}-${j}`} disabled={locked} className="block text-left text-sm border rounded p-2 w-full" onClick={()=>choose(i,c)}>OCR ứng viên: {c.name} · {c.strengthText??'Chưa rõ hàm lượng'} · {c.registrationNumber??'Chưa rõ SĐK'}</button>)}{search[i.id]?.map(c=><button type="button" key={c.id} disabled={locked} className="block text-left text-sm border rounded p-2 w-full" onClick={()=>choose(i,c)}>{c.name} · {c.strength} · {c.registrationNumber} · {c.manufacturer}</button>)}{search[i.id]?.length===0&&<p>Không tìm thấy kết quả phù hợp.</p>}<div className="grid sm:grid-cols-2 gap-3">{([['strengthText','Hàm lượng'],['dosageForm','Dạng bào chế'],['route','Đường dùng'],['dosePerIntake','Liều mỗi lần (số)'],['doseUnit','Đơn vị liều'],['frequencyPerDay','Số lần/ngày (số)'],['quantity','Số lượng cấp (số)'],['quantityUnit','Đơn vị số lượng'],['usageText','Cách dùng / ghi chú']] as const).map(([key,label])=><Input key={key} label={label} disabled={locked} value={i[key]??''} onChange={e=>edit(i.id,{[key]:e.target.value||null})}/>)}<Input label="Số ngày dùng" type="number" min={1} max={3650} step={1} value={i.durationDays??''} disabled={locked} onChange={e=>edit(i.id,{durationDays:e.target.value?Number(e.target.value):null})}/>{!isGuest&&<Select label="Trạng thái sử dụng do người dùng xác nhận" disabled={locked} value={i.usageStatus} onChange={e=>edit(i.id,{usageStatus:e.target.value as Usage})} options={[{value:'UNKNOWN',label:'Chưa rõ'},{value:'ACTIVE',label:'Đang dùng'},{value:'STOPPED',label:'Đã ngừng'},{value:'COMPLETED',label:'Đã hoàn thành'}]}/>}</div></Card>)}</div></div><Card className="p-5 space-y-3"><h2 className="font-bold">Lưu và xác nhận</h2><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={locked||!dirty} onClick={()=>run('save')}>Lưu bản nháp</Button><Checkbox label="Tôi đã đối chiếu toàn bộ dòng thuốc với đơn gốc." checked={reviewed} disabled={locked||dirty||rx.status!=='DRAFT'} onChange={e=>setReviewed(e.target.checked)}/><Button variant="secondary" disabled={locked||dirty||!reviewed||!items.length||rx.status!=='DRAFT'} onClick={()=>run('confirm')}>Xác nhận thông tin đơn</Button></div>{!isGuest&&<><h3 className="font-bold">Thuốc đang dùng từ hồ sơ này (tùy chọn)</h3>{medNote&&<p>{medNote}</p>}{meds.map(m=><Checkbox key={m.id} label={`${m.drugName} · ${m.strengthText??'Chưa rõ'} · ${m.prescription.title??m.prescriptionId}`} checked={context.includes(m.id)} disabled={locked} onChange={e=>setContext(a=>e.target.checked?[...a,m.id]:a.filter(x=>x!==m.id))}/>)}{!meds.length&&<p className="text-sm">Không có thuốc đang dùng được trả về.</p>}</>}<Checkbox label="Tôi hiểu đây là sàng lọc ứng viên chưa xác minh lâm sàng, không thay đổi điều trị dựa trên kết quả." checked={ack} disabled={locked} onChange={e=>setAck(e.target.checked)}/><Button isLoading={busy} disabled={!confirmed||!ack||locked} onClick={()=>run('analyze')}>Phân tích đơn thuốc</Button></Card></div>;
}

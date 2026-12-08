"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {Input} from '@/components/ui/Input';
import {Alert} from '@/components/ui/Alert';
import {live,json,profiles,message,type Profile} from '@/services/frontend/live-api';
export function ProfilesView(){
 const [items,setItems]=useState<Profile[]>([]),[name,setName]=useState(''),[relation,setRelation]=useState(''),[birthDate,setBirthDate]=useState(''),[editing,setEditing]=useState<string|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
 async function load(){try{setItems(await profiles());setReady(true);}catch(e){setErr(message(e));}}
 useEffect(()=>{void load();},[]);
 function reset(){setEditing(null);setName('');setRelation('');setBirthDate('');}
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setErr('');try{await live('/api/profiles'+(editing?'/'+encodeURIComponent(editing):''),json(editing?'PATCH':'POST',{name:name.trim(),relation:relation.trim()||null,birthDate:birthDate||null}));reset();await load();}catch(e){setErr(message(e));}finally{setBusy(false);}}
 async function remove(p:Profile){if(!window.confirm('Xóa hồ sơ '+p.name+' và toàn bộ đơn thuốc thuộc hồ sơ này?'))return;setBusy(true);setErr('');try{await live('/api/profiles/'+encodeURIComponent(p.id),{method:'DELETE'});reset();await load();}catch(e){setErr(message(e));}finally{setBusy(false);}}
 return <div className="space-y-5"><h1 className="text-2xl font-bold">Hồ sơ sức khỏe thành viên</h1>{err&&<Alert tone="danger" title="Thông báo">{err}</Alert>}{!ready?<Link href="/login">Đăng nhập để quản lý hồ sơ</Link>:<div className="grid lg:grid-cols-2 gap-5"><Card className="p-5 h-fit"><form onSubmit={save} className="space-y-3"><h2 className="font-bold">{editing?'Sửa hồ sơ':'Thêm hồ sơ'}</h2><Input label="Tên hồ sơ" required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/><Input label="Mối quan hệ" maxLength={60} value={relation} onChange={e=>setRelation(e.target.value)}/><Input label="Ngày sinh (tùy chọn)" type="date" value={birthDate} onChange={e=>setBirthDate(e.target.value)}/><p className="text-xs text-slate-500">Backend hiện chưa có trường dị ứng hoặc bệnh nền; không thu thập các thông tin này.</p><Button type="submit" isLoading={busy}>Lưu hồ sơ</Button>{editing&&<Button variant="outline" onClick={reset}>Hủy</Button>}</form></Card><div className="space-y-3">{items.map(p=><Card key={p.id} className="p-5 space-y-2"><h3 className="font-bold">{p.name}</h3><p>{p.relation??'Chưa rõ'} · {p.birthDate?.slice(0,10)??'Chưa có ngày sinh'}</p><Button variant="outline" disabled={busy} onClick={()=>{setEditing(p.id);setName(p.name);setRelation(p.relation??'');setBirthDate(p.birthDate?.slice(0,10)??'');}}>Sửa</Button> <Button variant="danger" disabled={busy} onClick={()=>remove(p)}>Xóa</Button></Card>)}</div></div>}</div>;
}

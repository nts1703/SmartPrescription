import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import T from 'tesseract.js'
import * as p from '../src/lib/backend/ocr-field-parser.ts'
import {adaptiveRecognize,languageOptions} from '../scripts/ocr-adaptive-v534.mjs'
import {normalizeOcrConfidence} from '../scripts/ocr-confidence.mjs'
process.env.OCR_OFFLINE='1'
process.env.OCR_TABLES='0'
const parse=p.parseOcrFields??p.default.parseOcrFields
const read=f=>fs.readFileSync(new URL(f,import.meta.url))
const rows=JSON.parse(read('labels.json'))
const keys='strengthText quantity quantityUnit dosePerIntake doseUnit frequencyPerDay durationDays route'.split(' ')
function canonical(k,v){
 if(k!=='strengthText'||typeof v!=='string')return v
 const m=/^([0-9]+(?:[.,][0-9]+)?)[ \t]*mg$/.exec(v)
 return m?m[1]+' mg':v
}
function score(r,text,other){
 const fields=parse(text)
 if(other!==undefined){
  const second=parse(other)
  for(const key of keys)if(!other||fields[key]?.value!==second[key]?.value)fields[key]=null
 }
 const errors={},strictErrors={}
 let guards=Number(fields.requiresReview!==true)
 for(const key of keys){
  const v=fields[key]?.value??null,w=r.expected[key]??null
  if(v!==w) strictErrors[key]=v===null?'miss':w===null?'extra':'wrong'
  if(canonical(key,v)!==canonical(key,w)) errors[key]=v===null?'miss':w===null?'extra':'wrong'
  if(v!==null&&(fields[key].requiresReview!==true||fields[key].confidence!==null))guards++
 }
 return {errors,strictErrors,guards,ambiguousFilled:Number(r.ambiguous&&keys.slice(3,6).some(k=>fields[k]?.value!=null)),empty:Number(!keys.some(k=>fields[k]?.value!=null))}
}
async function split(b){
 const {data,info:{width,height}}=await sharp(b).removeAlpha().greyscale().normalise().raw().toBuffer({resolveWithObject:true})
 const runs=[]
 for(let y=0;y<height;y++){
  let n=0
  for(let x=0;x<width;x++)if(data[y*width+x]<200)n++
  if(n<3)continue
  if(!runs.length||y-runs.at(-1).end>Math.round(width/90))runs.push({start:y,end:y})
  else runs.at(-1).end=y
 }
 if(runs.length<2||runs.length>8||runs.some(r=>r.end-r.start<width/55))return []
 return Promise.all(runs.map(({start,end},j)=>{
  const top=j?Math.floor((runs[j-1].end+start)/2):0
  const bottom=runs[j+1]?Math.floor((end+runs[j+1].start)/2):height
  return sharp(data,{raw:{width,height,channels:1}}).extract({left:0,top,width,height:bottom-top}).resize(900).png().toBuffer()
 }))
}
const mode=process.argv[2]??'smoke'
if(!['smoke','dev','holdout','validate'].includes(mode))throw Error('Use smoke, dev, holdout or validate')
if(rows.length!==300||new Set(rows.map(r=>r.hash)).size!==300)throw Error('Dataset size')
let failed=0
for(const r of rows){
 const b=read('images/'+r.id+'.png')
 if(createHash('sha256').update(b).digest('hex')!==r.hash)throw Error('Image '+r.id)
 const s=score(r,r.text)
 if(Object.keys(s.strictErrors).length||s.guards){if(++failed<=3)console.log(r.id,s)}
}
console.log('PNG 300 | text failures',failed)
if(failed)process.exit(1)
if(mode==='validate')process.exit(0)
const batch=mode==='smoke'?rows.slice(0,10):rows.filter(r=>r.split===mode)
const opts=await languageOptions(path.resolve('data/ocr-cache'))
const make=()=>T.createWorker('vie+eng',T.OEM.LSTM_ONLY,opts)

// Synthetic benchmark only. Preserve all digits, units and line boundaries.
function trial(text){
 const lines=text.normalize('NFC').split('\n')
 const pattern=/^Ngày[ \t]+\d+[ \t]+l[ầa]n,[ \t]+m[ỗôo][iĩ][ \t]+l[ầa]n[ \t]+\d+(?:[.,]\d+)?[ \t]+(?:viên|gói|ống|ml)$/iu
 const ids=lines.flatMap((line,i)=>pattern.test(line)?[i]:[])
 if(ids.length!==1)return text
 const i=ids[0]
 if(lines.some((x,j)=>i!==j&&/(?:sáng|trưa|chiều|tối|lần|lan\b|liều|mỗi|ngày\s+\d)/iu.test(x)))return text
 lines[i]=lines[i].replace(/lan/giu,'lần').replace(/m[ỗôo][iĩ]/iu,'mỗi')
 return lines.join('\n')
}
for(const x of ['Ngày 2 lan, môĩ lan 1 viên\nTối 2 viên','Ngày 2 lan, môĩ lan ? viên','Ngày 2 lan, môĩ lan 1 viên hoặc 2 viên','Ngày 2 lan, môĩ lan 1 viên\nNgày 1 lần, mỗi lần 2 viên'])
 if(trial(x)!==x)throw Error('Guard test')
const l=await make(),results=[]
try{
 await l.setParameters({tessedit_pageseg_mode:T.PSM.SINGLE_LINE,user_defined_dpi:'300'})
 for(const r of batch){
  const b=read('images/'+r.id+'.png')
  const t=performance.now()
  const crops=await split(b),lines=[]
  for(const c of crops)lines.push((await l.recognize(c)).data.text.trim())
  const fallback=!lines.length||lines.some(x=>!x)
  const text=fallback?'':lines.join('\n'),alt=trial(text)
  const ms=performance.now()-t
  results.push({id:r.id,style:r.style,fallback,changed:text!==alt,base:{...score(r,text),ms},trial:{...score(r,alt),ms}})
  if(results.length%20===0)console.log(results.length,'/',batch.length)
 }
}finally{await l.terminate()}
const ok=x=>!Object.keys(x.errors).length
console.table(['clear','small','blur','tilted','faded'].map(style=>{
 const a=results.filter(x=>x.style===style)
 return {style,n:a.length,gain:a.filter(x=>!ok(x.base)&&ok(x.trial)).length,loss:a.filter(x=>ok(x.base)&&!ok(x.trial)).length,changed:a.filter(x=>x.changed).length}
}))
const report=['base','trial'].map(mode=>{
 const s={mode,strict:0,exact:0,spacing:0,miss:0,wrong:0,extra:0,empty:0,guards:0,ambiguousFilled:0,avgMs:0}
 for(const r of results){
  const x=r[mode]
  if(!Object.keys(x.strictErrors).length)s.strict++
  if(x.strictErrors.strengthText&&!x.errors.strengthText)s.spacing++
  if(!Object.keys(x.errors).length)s.exact++
  for(const e of Object.values(x.errors))s[e]++
  for(const k of ['empty','guards','ambiguousFilled'])s[k]+=x[k]
  s.avgMs+=x.ms/results.length
 }
 s.avgMs=Math.round(s.avgMs)
 return s
})
console.table(report)
console.table(report.flatMap(({mode})=>keys.map(field=>{
 const counts={mode,field,miss:0,wrong:0,extra:0}
 for(const r of results){const e=r[mode].errors[field];if(e)counts[e]++}
 return counts
}).filter(x=>x.miss+x.wrong+x.extra)))
const file='data/evaluation/results/v62_'+mode+'_'+Date.now()+'.json'
fs.mkdirSync(path.dirname(file),{recursive:true})
fs.writeFileSync(file,JSON.stringify({mode,report,results},null,2))
console.log('FALLBACK',results.filter(r=>r.fallback).length,file)

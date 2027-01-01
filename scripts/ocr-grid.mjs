import sharp from 'sharp';
import T from 'tesseract.js';
// Detect full, axis-aligned rules. Reject partial grids and outside content.
function bands(counts,span) {
 const result=[];
 counts.forEach((count,i)=>{
  if(count<span*.65)return;
  const last=result.at(-1);
  if(last && last.end===i-1)last.end=i;
  else result.push({start:i,end:i});
 });
 return result;
}
export async function table(page,worker,stats){
 const {data:p,info:{width:w,height:h}}=await sharp(page,{limitInputPixels:25000000})
  .rotate().flatten({background:'white'}).greyscale().raw().toBuffer({resolveWithObject:true});
 const cols=new Uint32Array(w),rows=new Uint32Array(h);
 for(let i=0;i<p.length;i++)if(p[i]<110){cols[i%w]++;rows[Math.floor(i/w)]++}
 const X=bands(cols,h),Y=bands(rows,w);
 if(X.length<3||Y.length<3||(X.length-1)*(Y.length-1)>16)return null;
 const left=X[0].start,right=X.at(-1).end,top=Y[0].start,bottom=Y.at(-1).end;
 for(let i=0;i<p.length;i++)if(p[i]<190){
  const x=i%w,y=Math.floor(i/w);
  if(x<left-1||x>right+1||y<top-1||y>bottom+1)return null;
 }
 for(const line of X){
  const x=Math.floor((line.start+line.end)/2);
  for(let y=Y[0].end+1;y<Y.at(-1).start;y++)if(p[y*w+x]>150)return null;
 }
 for(const line of Y){
  const y=Math.floor((line.start+line.end)/2);
  for(let x=X[0].end+1;x<X.at(-1).start;x++)if(p[y*w+x]>150)return null;
 }
 const cells=[];
 try{
  await worker.setParameters({tessedit_pageseg_mode:T.PSM.SINGLE_LINE});
  for(let i=1;i<Y.length;i++){
   const row=[];
   for(let j=1;j<X.length;j++){
    const x=X[j-1].end+2,y=Y[i-1].end+2;
    const width=X[j].start-x-1,height=Y[i].start-y-1;
    if(width<40||height<30)return null;
    const cell=sharp(p,{raw:{width:w,height:h,channels:1}}).extract({left:x,top:y,width,height});
    const pixels=await cell.clone().greyscale().raw().toBuffer();
    if(pixels.every(v=>v>=245)){row.push(null);continue}
    stats.calls++;
    const {data}=await worker.recognize(await cell.withMetadata({density:300}).png().toBuffer());
    const value=data.text.trim();
    if(!value||value.includes("|")||/[\r\n]/.test(value)||!Number.isFinite(data.confidence)||data.confidence<60)return null;
    row.push(value);
   }
   cells.push(row);
  }
 }finally{await worker.setParameters({tessedit_pageseg_mode:T.PSM.AUTO})}
 if(cells.some(row=>row.every(v=>v===null)))return null;
 return cells;
}

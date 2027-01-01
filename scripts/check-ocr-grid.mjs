import {normalizeOcrConfidence} from './ocr-confidence.mjs';
import {languageOptions,adaptiveRecognize} from './ocr-adaptive-v534.mjs';
import sharp from 'sharp';
import T from 'tesseract.js';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.OCR_TABLES='1';
process.env.OCR_OFFLINE='1';
let worker;
try{
 const cache=path.resolve('data/ocr-cache');
 const options=await languageOptions(cache);
 assert.equal(options.langPath,cache);
 assert.equal(options.cacheMethod,'readOnly');
 worker=await T.createWorker('vie+eng',T.OEM.LSTM_ONLY,{...options,logger:()=>{},errorHandler:()=>{}});
 console.log('OFFLINE LOCAL vie+eng OK');
 const results=[];
 for(const mode of ['regular','uneven','blank','outside','broken','no_grid']){
  const rows=[['ALPHA','125','MONDAY'],['BRAVO',mode==='blank'?null:'360','FRIDAY'],['DELTA','750','SUNDAY']];
  const xs=mode==='uneven'?[45,490,730,1230]:[40,440,760,1240],ys=mode==='uneven'?[70,230,490,665]:[60,260,460,660];
  const grid=xs.map(x=>`<path d="M${x} ${ys[0]} V${ys[3]}"/>`).join('')+
   ys.map(y=>`<path d="M${xs[0]} ${y} H${xs[3]}"/>`).join('');
  const text=rows.flatMap((row,i)=>row.map((v,j)=>v?`<text x="${xs[j]+38}" y="${(ys[i]+ys[i+1])/2+17}">${v}</text>`:'')).join('');
  const svg=`<svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg"><rect width="1280" height="720" fill="white"/>
   <g stroke="black" stroke-width="4">${mode==='no_grid'?'':grid}</g>
   <g font-family="sans-serif" font-size="49">${text}${mode==='outside'?'<text x="60" y="48">HEADER</text>':''}</g>
   ${mode==='broken'?'<rect x="430" y="300" width="20" height="60" fill="white"/>':''}</svg>`;
  const page=await sharp(Buffer.from(svg)).png().toBuffer();
  const result=await adaptiveRecognize(page,worker,normalizeOcrConfidence);
  const actual=result.details.selected==='GRID_CELLS'
    ? result.data.text.split('\n').map(line=>line.split(' | ').map(x=>x||null)):null;
  const fallback=['outside','broken','no_grid'].includes(mode);
  const ok=fallback?actual===null && !!result.data.text.trim():JSON.stringify(actual)===JSON.stringify(rows);
  results.push({mode,decision:actual?'CELLS':'FALLBACK',ok});
 }
 console.table(results);
 const passed=results.filter(r=>r.ok).length;
 console.log('TABLE V2',passed+'/6');
 if(passed!==6)process.exitCode=1;
}catch{console.error(worker?'OCR test failed':'Check local vie.traineddata and eng.traineddata');process.exitCode=1}
finally{await worker?.terminate()}

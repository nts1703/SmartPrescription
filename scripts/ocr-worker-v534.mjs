import {adaptiveRecognize,languageOptions} from './ocr-adaptive-v534.mjs';
import { performance } from 'node:perf_hooks';
import { normalizeOcrConfidence } from './ocr-confidence.mjs';
// SMARTPRESCRIPTION_ADAPTIVE_V534

// Isolated Node process avoids Next.js bundling native Sharp/Tesseract worker paths.
import sharp from 'sharp';
import Tesseract from 'tesseract.js';
const { createWorker, OEM, PSM } = Tesseract;
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
const key=process.argv[2];const dir=path.resolve('data/private/prescription-images');
if(!key||path.dirname(path.resolve(key))!==dir||!/^[a-f0-9-]{36}\.jpg$/.test(path.basename(key)))throw new Error('Invalid image destination');
let worker;
try{
  const chunks=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;if(size>8*1024*1024)throw new Error('Input too large');chunks.push(chunk);}const input=Buffer.concat(chunks);
  const options={limitInputPixels:25000000,failOn:'error'};
  const meta=await sharp(input,options).metadata();if(!['jpeg','png','webp'].includes(meta.format)||!meta.width||!meta.height||meta.width<100||meta.height<100||(meta.pages??1)>1)throw new Error('Invalid image');
  const {data:preview,info}=await sharp(input,options).rotate().flatten({background:'#ffffff'}).resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).jpeg({quality:90}).toBuffer({resolveWithObject:true});
  // Adaptive OCR operates on the original input.
  const cachePath=path.resolve('data/ocr-cache');await mkdir(cachePath,{recursive:true});
  worker=await createWorker('vie+eng',OEM.LSTM_ONLY,{...await languageOptions(cachePath),logger:()=>{},errorHandler:()=>{}});
  await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO});
  const adaptive=await adaptiveRecognize(input,worker,normalizeOcrConfidence);const data=adaptive.data;
  const text=String(data.text??'').trim();if(!text)throw new Error('OCR returned empty text');if(text.length>40000)throw new Error('OCR output exceeds limit');
  const engineVersion=JSON.parse(await readFile(path.resolve('node_modules/tesseract.js/package.json'),'utf8')).version;
  await worker.terminate();worker=undefined;
  await mkdir(dir,{recursive:true});await writeFile(key,preview,{flag:'wx',mode:0o600});
  process.stdout.write(JSON.stringify({text,confidence:normalizeOcrConfidence(data.confidence),width:info.width,height:info.height,engineVersion,adaptive:adaptive.details}));
}catch{process.stderr.write('OCR worker failed; check language cache, image format and dependencies.\n');process.exitCode=1;}finally{if(worker)await worker.terminate().catch(()=>{});}

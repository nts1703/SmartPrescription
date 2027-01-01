import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {correctLight,languageOptions,adaptiveRecognize} from './ocr-adaptive-v534.mjs';

const page = (shade=false) => {
  const pixels=Buffer.alloc(1200*600,240);
  if(shade) for(let i=0;i<pixels.length;i++) pixels[i]=100+Math.floor(i%1200/9);
  return sharp(pixels,{raw:{width:1200,height:600,channels:1}}).png().toBuffer();
};
test('Uniform lighting needs no correction',async()=>{
  assert.equal(await correctLight(await page()),null);
});
test('Correct uneven paper illumination',async()=>{
  const corrected=await correctLight(await page(true));
  assert.ok(corrected);
  const {channels}=await sharp(corrected).stats();
  assert.ok(channels[0].stdev<10);
});
test('Offline mode rejects missing language data',async()=>{
  const old=process.env.OCR_OFFLINE;
  try{
    process.env.OCR_OFFLINE='1';
    await assert.rejects(languageOptions('nonexistent-test-cache'),/Missing OCR/);
  }finally{
    if(old===undefined) delete process.env.OCR_OFFLINE;
    else process.env.OCR_OFFLINE=old;
  }
});
test('Strong recovery after normalization avoids angle sweep',async()=>{
  let calls=0;
  const worker={setParameters:async()=>{},recognize:async()=>({data:{
    text:'abcdefghij'.repeat(5),confidence:++calls===1?50:95
  }})};
  const {details}=await adaptiveRecognize(await page(),worker,x=>x);
  assert.equal(details.selected,'DESKEW_NORMALIZED_AUTO');
  assert.equal(calls,3);
});

for(const strong of [true,false]) test('Small page, strong='+strong,async()=>{
 const page=await sharp({create:{width:900,height:600,channels:3,background:'white'}}).png().toBuffer();
 let calls=0;
 const worker={setParameters:async()=>{},recognize:async()=>({data:{
  text:'ABCDEFGHIJ'.repeat(5),confidence:++calls===1&&!strong?40:92
 }})};
 const {details}=await adaptiveRecognize(page,worker,x=>x);
 assert.equal(details.selected,strong?'NATIVE_NORMALIZED':'DESKEW_GRAY_AUTO');
 assert.equal(details.recognitionCalls,calls);
 assert.ok(strong?calls===1:calls>1);
 assert.ok(details.attempts<=20);
});

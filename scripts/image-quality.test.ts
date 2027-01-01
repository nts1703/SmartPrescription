import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

import {
  evaluateImageQuality,
  inspectImage
} from '../src/lib/backend/image-quality';

const valid={
  width:1200,
  height:900,
  mean:180,
  standardDeviation:50
};

const cases=[
  ['Valid metrics',{},true,null],

  ['Small image',
    {width:100},false,'IMAGE_TOO_SMALL'],

  ['Insufficient long edge',
    {width:400,height:400},false,'IMAGE_TOO_SMALL'],

  ['Large image',
    {width:10000,height:10000},false,'IMAGE_TOO_LARGE'],

  ['Dark image',
    {mean:5},false,'IMAGE_TOO_DARK'],

  ['Bright blank image',
    {mean:254,standardDeviation:1},
    false,'IMAGE_TOO_BRIGHT'],

  ['Low contrast',
    {standardDeviation:2},
    false,'LOW_CONTRAST'],

  ['Invalid width',
    {width:0},false,'INVALID_IMAGE'],

  ['Invalid mean',
    {mean:NaN},false,'INVALID_IMAGE'],

  ['White paper with visible text',
    {mean:245,standardDeviation:20},
    true,null]

] as const;

cases.forEach(
  ([name,overrides,expected,reason],index)=>{

    test(`UT-IMG-${index+1} | ${name}`,()=>{

      const result=evaluateImageQuality({
        ...valid,...overrides
      });

      assert.equal(
        result.accepted,
        expected
      );

      if(reason){
        assert.ok(
          result.reasons.includes(reason)
        );
      }
    });
  }
);

test('UT-IMG-11 | Reject invalid binary',async()=>{

  const result=await inspectImage(
    Buffer.from('not an image')
  );

  assert.equal(result.accepted,false);
});

test('UT-IMG-12 | Reject actual blank image',async()=>{

  const buffer=await sharp({
    create:{
      width:1000,
      height:800,
      channels:3,
      background:'#ffffff'
    }
  }).png().toBuffer();

  const result=await inspectImage(buffer);

  assert.equal(result.accepted,false);
  assert.ok(
    result.reasons.includes('LOW_CONTRAST')
  );
});

test('UT-IMG-13 | Accept high contrast image',async()=>{

  const svg=Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg"
         width="1000" height="800">
      <rect width="1000" height="800" fill="white"/>
      <rect x="40" y="80" width="900"
            height="40" fill="black"/>
      <rect x="40" y="200" width="700"
            height="40" fill="black"/>
    </svg>
  `);

  const buffer=await sharp(svg)
    .png().toBuffer();

  assert.equal(
    (await inspectImage(buffer)).accepted,
    true
  );
});

async function samplePage(background:number, ink:number, blur=0) {
  const pixels=Buffer.alloc(800*800,background);
  for(let i=0;i<12;i++){
    for(let y=100;y<110;y++){
      const start=y*800+60+i*9;
      pixels.fill(ink,start,start+4);
    }
  }
  const page=sharp(pixels,{raw:{width:800,height:800,channels:1}});
  if(blur) page.blur(blur);
  return inspectImage(await page.png().toBuffer());
}

test('Sparse dark strokes on white paper',async()=>{
  assert.equal((await samplePage(255,10)).accepted,true);
});
test('Sparse low contrast noise stays rejected',async()=>{
  assert.equal((await samplePage(255,240)).accepted,false);
});
test('Very dark page stays rejected',async()=>{
  assert.equal((await samplePage(8,255)).accepted,false);
});
test('Strong blur on sparse strokes stays rejected',async()=>{
  assert.equal((await samplePage(255,10,8)).accepted,false);
});
test('Single speck cannot override blank page rejection',async()=>{
  const pixels=Buffer.alloc(800*800,255);
  pixels[8000]=0;
  const page=await sharp(pixels,{raw:{width:800,height:800,channels:1}}).png().toBuffer();
  assert.equal((await inspectImage(page)).accepted,false);
});
test('Sparse strokes cannot bypass the minimum dimensions',async()=>{
  const pixels=Buffer.alloc(250*800,255);
  for(let y=10;y<20;y++) for(let x=20;x<140;x+=10)
    pixels.fill(0,y*250+x,y*250+x+4);
  const page=await sharp(pixels,{raw:{width:250,height:800,channels:1}}).png().toBuffer();
  assert.ok((await inspectImage(page)).reasons.includes('IMAGE_TOO_SMALL'));
});

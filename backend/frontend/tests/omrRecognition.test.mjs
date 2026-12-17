import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeImage,validateTemplate,attachBlankProfiles} from "../src/services/omrRecognition.js";
const template={questions:[[{x:.2,y:.5,r:.035},{x:.4,y:.5,r:.035},{x:.6,y:.5,r:.035},{x:.8,y:.5,r:.035}]]};
function image(marks=[]){
 const width=400,height=400,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let i=0;i<4;i++){
  const b=template.questions[0][i],d=Math.hypot(x-b.x*width,y-b.y*height);
  if(marks[i]==="faint"&&d<=10){const p=(y*width+x)*4;data[p]=data[p+1]=data[p+2]=220;}
  if((marks[i]==="cross"&&d<=12&&(Math.abs((y-b.y*height)-(x-b.x*width))<=1.5||Math.abs((y-b.y*height)+(x-b.x*width))<=1.5))||(d>=13&&d<=15)||(marks[i]==="solid"&&d<=13)||(marks[i]==="partial"&&d<=13&&x<b.x*width)){
   const p=(y*width+x)*4;data[p]=data[p+1]=data[p+2]=0;
  }
 }
 return {width,height,data};
}
test("detect single filled bubble without auto-verifying",()=>{
 const [o]=analyzeImage(image(["","solid"]),template,1);
 assert.equal(o.kind,"solid");assert.equal(o.option,"B");assert.equal(o.verified,false);
});
test("blank, multiple and partial markings",()=>{
 assert.equal(analyzeImage(image(),template,1)[0].kind,"blank");
 assert.equal(analyzeImage(image(["solid","solid"]),template,1)[0].kind,"multiple");
 assert.equal(analyzeImage(image(["partial"]),template,1)[0].kind,"uncertain");
});
test("reject invalid template",()=>{assert.throws(()=>validateTemplate(template,2));assert.throws(()=>validateTemplate({questions:[[...template.questions[0].slice(0,3),template.questions[0][0]]]},1));});

test("faint residual ink and crossing strokes remain unverified",()=>{
 const faint=analyzeImage(image(["faint"]),template,1)[0];assert.equal(faint.kind,"uncertain");assert.equal(faint.bubbles[0].hint,"faint_or_erased");assert.equal(faint.verified,false);
 const cross=analyzeImage(image(["cross"]),template,1)[0];assert.equal(cross.kind,"uncertain");assert.equal(cross.bubbles[0].hint,"possible_cross");assert.equal(cross.verified,false);
});

test("visible correction-like gaps and overwritten marks require review",()=>{
 const scan=image(["solid"]);
 const b=template.questions[0][0],cx=b.x*scan.width,cy=b.y*scan.height;
 for(let y=cy-5;y<=cy+5;y++)for(let x=cx-5;x<=cx+5;x++){
  if(Math.hypot(x-cx,y-cy)<=5){const i=(y*scan.width+x)*4;scan.data[i]=scan.data[i+1]=scan.data[i+2]=255;}
 }
 const result=analyzeImage(scan,template,1)[0];
 assert.equal(result.kind,"uncertain");assert.equal(result.verified,false);
});
test("a filled option with visible residual ink in another option is not accepted",()=>{
 const result=analyzeImage(image(["solid","faint"]),template,1)[0];
 assert.equal(result.kind,"uncertain");assert.equal(result.verified,false);
});

test("blank reference distinguishes a printed glyph from added ink",()=>{
 const blank=image();
 const b=template.questions[0][0],cx=b.x*blank.width,cy=b.y*blank.height;
 function glyph(scan){
  for(let y=cy-4;y<=cy+4;y++)for(let x=cx-1;x<=cx+1;x++){
   const i=(y*scan.width+x)*4;scan.data[i]=scan.data[i+1]=scan.data[i+2]=0;
  }
  return scan;
 }
 glyph(blank);
 const calibrated=attachBlankProfiles(blank,template,1);
 assert.equal(analyzeImage(blank,calibrated,1)[0].kind,"blank");
 const marked=glyph(image(["","solid"]));
 assert.equal(analyzeImage(marked,calibrated,1)[0].option,"B");
 assert.equal(analyzeImage(marked,calibrated,1)[0].kind,"solid");
 const changed=glyph(image(["","solid"]));
 for(let y=cy-4;y<=cy+4;y++)for(let x=cx+2;x<=cx+5;x++){
  const i=(y*changed.width+x)*4;changed.data[i]=20;changed.data[i+1]=20;changed.data[i+2]=100;
 }
 assert.equal(analyzeImage(changed,calibrated,1)[0].kind,"uncertain");
 assert.throws(()=>attachBlankProfiles(image(["solid"]),template,1));
});

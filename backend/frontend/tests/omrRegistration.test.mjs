import {test} from "node:test";
import assert from "node:assert/strict";
import {buildPerspectiveBlock,hsscBlockAt,HSSC_I_BLOCKS} from "../src/services/omrCalibration.js";
import {registerTemplate,refineTemplateAlignment,analyzeImage} from "../src/services/omrRecognition.js";
const template={aspectRatio:1,questions:Array.from({length:4},(_,q)=>Array.from({length:4},(_,a)=>({x:.2+a*.2,y:.2+q*.2,r:.035})))};
function scan(dx=0,dy=0,blank=false){
 const width=400,height=400,data=new Uint8ClampedArray(width*height*4).fill(255);
 if(!blank)template.questions.forEach((row,q)=>row.forEach((b,a)=>{
  const cx=b.x*width+dx,cy=b.y*height+dy;
  for(let y=Math.floor(cy-16);y<=cy+16;y++)for(let x=Math.floor(cx-16);x<=cx+16;x++){
   const d=Math.hypot(x-cx,y-cy);
   if((d>=13&&d<=15)||(a===q&&d<=13)){
    const i=(y*width+x)*4;data[i]=20;data[i+1]=25;data[i+2]=95;
   }
  }
 }));
 return {width,height,data};
}
test("HSSC-I preset covers all 80 questions in order",()=>{
 let count=0;
 for(const rows of HSSC_I_BLOCKS){assert.deepEqual(hsscBlockAt(count),{start:count+1,end:count+rows,rows});count+=rows;}
 assert.equal(count,80);assert.equal(hsscBlockAt(80),null);assert.throws(()=>hsscBlockAt(12));
});
test("perspective calibration preserves four anchors and rejects crossing corners",()=>{
 const first={x:.15,y:.15},optionEnd={x:.7,y:.17},last={x:.2,y:.75},lastEnd={x:.8,y:.8};
 const rows=buildPerspectiveBlock({first,optionEnd,last,lastEnd,rows:11,r:.01});
 for(const [actual,expected] of [[rows[0][0],first],[rows[0][3],optionEnd],[rows[10][0],last],[rows[10][3],lastEnd]]){
  assert.ok(Math.abs(actual.x-expected.x)<1e-10);assert.ok(Math.abs(actual.y-expected.y)<1e-10);
 }
 assert.throws(()=>buildPerspectiveBlock({first,optionEnd,last:lastEnd,lastEnd:last,rows:11,r:.01}));
});
test("shared outline registration recovers shifted blue ink sheet",()=>{
 const image=scan(4,-3),reg=registerTemplate(image,template);
 assert.equal(reg.confident,true);assert.ok(Math.abs(reg.dx-4)<=1);assert.ok(Math.abs(reg.dy+3)<=1);
 const result=analyzeImage(image,reg.template,4);
 assert.deepEqual(result.map(x=>x.kind),Array(4).fill("solid"));
 assert.deepEqual(result.map(x=>x.option),["A","B","C","D"]);
 assert.ok(result.every(x=>!x.verified));
});
test("missing printed outlines cannot establish registration confidence",()=>{
 const reg=registerTemplate(scan(0,0,true),template);assert.equal(reg.confident,false);assert.equal(reg.template,template);
});

test("multi-region refinement preserves answer identity under mild skew",()=>{
 const width=600,height=600,data=new Uint8ClampedArray(width*height*4).fill(255);
 const t={aspectRatio:1,questions:Array.from({length:16},(_,q)=>Array.from({length:4},(_,a)=>({x:.18+a*.21,y:.12+q*.05,r:.017})))};
 const displacement=b=>({dx:Math.round(2+5*(b.y-.5)),dy:Math.round(-1+4*(b.x-.5))});
 t.questions.forEach((row,q)=>row.forEach((b,a)=>{
  const {dx,dy}=displacement(b),cx=Math.round(b.x*width)+dx,cy=Math.round(b.y*height)+dy,r=b.r*width;
  for(let y=cy-12;y<=cy+12;y++)for(let x=cx-12;x<=cx+12;x++){
   const d=Math.hypot(x-cx,y-cy);
   if(Math.abs(d-r)<=1||(a===q%4&&d<=r)){
    const i=(y*width+x)*4;data[i]=20;data[i+1]=25;data[i+2]=95;
   }
  }
 }));
 const image={width,height,data},reg=refineTemplateAlignment(image,t);
 assert.equal(reg.confident,true);
 assert.equal(reg.mode,"affine");
 const output=analyzeImage(image,reg.template,16);
 assert.deepEqual(output.map(x=>x.kind),Array(16).fill("solid"));
 assert.deepEqual(output.map(x=>x.option),Array.from({length:16},(_,q)=>"ABCD"[q%4]));
 assert.ok(output.every(x=>!x.verified));
});
test("multi-region refinement refuses an image without printed outlines",()=>{
 const t={aspectRatio:1,questions:Array.from({length:16},(_,q)=>Array.from({length:4},(_,a)=>({x:.18+a*.21,y:.12+q*.05,r:.017})))};
 const image={width:600,height:600,data:new Uint8ClampedArray(600*600*4).fill(255)};
 assert.equal(refineTemplateAlignment(image,t).confident,false);
});

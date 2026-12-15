import test from "node:test";
import assert from "node:assert/strict";
import {inspectBubble,analyzeImage} from "../src/services/omrRecognition.js";

function fixture(paint){
 const w=600,h=600,cy=300, xs=[100,220,340,460];
 const data=new Uint8ClampedArray(w*h*4).fill(255);
 for(let i=0;i<xs.length;i++)for(let y=cy-28;y<=cy+28;y++)for(let x=xs[i]-28;x<=xs[i]+28;x++){
  const dx=(x-xs[i])/20,dy=(y-cy)/20,d=Math.hypot(dx,dy);
  const rgb=paint(i,dx,dy,d)??(d>=.96&&d<=1.04?[20,20,20]:null);
  if(rgb)data.set(rgb,(y*w+x)*4);
 }
 return {image:{width:w,height:h,data},template:{questions:[xs.map(x=>({x:x/w,y:cy/h,r:20/w}))]}};
}
test("fully shaded blue bubble remains a candidate requiring verification",()=>{
 const {image,template}=fixture((i,x,y,d)=>i===0&&d<=1?[20,35,170]:null);
 const result=analyzeImage(image,template,1)[0];
 assert.equal(result.kind,"solid");assert.equal(result.option,"A");assert.equal(result.verified,false);
});
test("partial blue shading on dense black printing is not a solid answer",()=>{
 const {image,template}=fixture((i,x,y,d)=>i===0&&d<=1?(x<-.2?[20,35,170]:[20,20,20]):null);
 const b=inspectBubble(image,template.questions[0][0]);
 assert.equal(b.kind,"uncertain");assert.equal(b.hint,"partial_blue_or_correction");
 assert.equal(analyzeImage(image,template,1)[0].kind,"uncertain");
});
test("blue cross and partial shading are never valid solid answers",()=>{
 for(const paint of [(x,y)=>Math.abs(x-y)<.12||Math.abs(x+y)<.12,(x,y)=>x<0]){
  const {image,template}=fixture((i,x,y,d)=>i===0&&d<=.85&&paint(x,y)?[20,35,170]:null);
  assert.equal(analyzeImage(image,template,1)[0].kind,"uncertain");
 }
});
test("two fully blue bubbles are multiple, not a valid answer",()=>{
 const {image,template}=fixture((i,x,y,d)=>i<2&&d<=1?[20,35,170]:null);
 const result=analyzeImage(image,template,1)[0];
 assert.equal(result.kind,"multiple");assert.equal(result.option,null);assert.equal(result.verified,false);
});
test("solid black pen is still supported",()=>{
 const {image,template}=fixture((i,x,y,d)=>i===2&&d<=1?[10,10,10]:null);
 assert.equal(analyzeImage(image,template,1)[0].option,"C");
});

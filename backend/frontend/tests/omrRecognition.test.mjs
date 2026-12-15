import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeImage,validateTemplate} from "../src/services/omrRecognition.js";
const template={questions:[[{x:.2,y:.5,r:.035},{x:.4,y:.5,r:.035},{x:.6,y:.5,r:.035},{x:.8,y:.5,r:.035}]]};
function image(marks=[]){
 const width=400,height=400,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let i=0;i<4;i++){
  const b=template.questions[0][i],d=Math.hypot(x-b.x*width,y-b.y*height);
  if((d>=13&&d<=15)||(marks[i]==="solid"&&d<=13)||(marks[i]==="partial"&&d<=13&&x<b.x*width)){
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

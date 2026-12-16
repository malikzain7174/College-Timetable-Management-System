import {test} from "node:test";
import assert from "node:assert/strict";
import {hsscReference,detectHsscLayout,analyzeHssc,rollFromFileName} from "../src/services/omrHssc.js";
function fixture({blank=false}={}){
 const width=1532,height=2048,data=new Uint8ClampedArray(width*height*4);data.fill(255);
 const template=hsscReference(width,height);
 if(!blank)template.questions.forEach((q,i)=>q.forEach((b,j)=>{
   const x=b.x*width,y=b.y*height,r=b.r*width;
   for(let yy=Math.floor(y-r-2);yy<=y+r+2;yy++)for(let xx=Math.floor(x-r-2);xx<=x+r+2;xx++){
     const d=Math.hypot(xx-x,yy-y)/r;
     if((j===i%4&&d<=1)||Math.abs(d-1)<.09){const p=(yy*width+xx)*4;data[p]=0;data[p+1]=0;data[p+2]=0;}
   }
 }));
 return {width,height,data};
}
test("HSSC automatic template has 80 four-option questions; standard scan finds all answers",()=>{
 const image=fixture(),r=detectHsscLayout(image);
 assert.equal(r.template.questions.length,80);assert.ok(r.supported>=60);
 const obs=analyzeHssc(image,r.template);
 assert.equal(obs.length,80);assert.equal(obs.filter((o,i)=>o.kind==="solid"&&o.option==="ABCD"[i%4]).length,80);
});
test("reject blank or incompatible images rather than guessing a result",()=>{
 assert.throws(()=>detectHsscLayout(fixture({blank:true})),/could not be verified/);
 assert.throws(()=>hsscReference(500,500),/upright/);
});
test("explicit roll filename convention preserves leading zeros and ignores arbitrary numbers",()=>{
 assert.equal(rollFromFileName("OMR_0026112_clear_scan.webp"),"0026112");
 assert.equal(rollFromFileName("IMG_1234567.jpg"),"");
 assert.equal(rollFromFileName("roll-0012345.png"),"0012345");
});

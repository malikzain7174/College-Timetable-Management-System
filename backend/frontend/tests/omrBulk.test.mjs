import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeImage} from "../src/services/omrRecognition.js";
test("250 synthetic HSSC-sized sheets preserve recognition and manual review", {timeout:120000},()=>{
 const width=800,height=800,r=9;
 const questions=Array.from({length:80},(_,q)=>Array.from({length:4},(_,a)=>({x:(50+Math.floor(q/20)*190+a*30)/width,y:(50+(q%20)*35)/height,r:r/width})));
 const template={aspectRatio:1,questions};
 let processed=0;
 for(let s=0;s<250;s++){
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  questions.forEach((row,q)=>row.forEach((b,a)=>{
   const cx=b.x*width,cy=b.y*height;
   for(let y=Math.floor(cy-r-1);y<=cy+r+1;y++)for(let x=Math.floor(cx-r-1);x<=cx+r+1;x++){
    const d=Math.hypot(x-cx,y-cy);
    if(Math.abs(d-r)<=.65||(a===(s+q)%4&&d<=r)){
     const i=(y*width+x)*4;data[i]=18;data[i+1]=22;data[i+2]=90;
    }
   }
  }));
  const result=analyzeImage({width,height,data},template,80);
  assert.equal(result.length,80);
  result.forEach((o,q)=>{assert.equal(o.kind,"solid","sheet "+s+" question "+q);assert.equal(o.option,"ABCD"[(s+q)%4]);assert.equal(o.verified,false);});
  processed+=result.length;
 }
 assert.equal(processed,20000);
});

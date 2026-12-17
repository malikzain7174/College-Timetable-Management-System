import {test} from "node:test";
import assert from "node:assert/strict";
import {buildDigitGrid,recognizeRollNumber,validateDigitGrid} from "../src/services/omrRollNumber.js";
const grid=buildDigitGrid({first:{x:.15,y:.08},lastDigit:{x:.15,y:.89},lastColumn:{x:.75,y:.08},digits:7,r:.018});
function sheet(value,extra){
 const width=800,height=800,data=new Uint8ClampedArray(width*height*4).fill(255);
 grid.forEach((col,i)=>col.forEach((b,j)=>{
  const cx=b.x*width,cy=b.y*height,r=b.r*width;
  for(let y=Math.floor(cy-r*1.05);y<=Math.ceil(cy+r*1.05);y++)for(let x=Math.floor(cx-r*1.05);x<=Math.ceil(cx+r*1.05);x++){
   const d=Math.hypot(x-cx,y-cy)/r;
   if((d>=.95&&d<=1.05)||((String(j)===value[i]||(extra&&extra[0]===i&&extra[1]===j))&&d<=.93)){
    const p=(y*width+x)*4;data[p]=data[p+1]=data[p+2]=0;
   }
  }
 }));
 return {width,height,data};
}
test("preserve leading zeroes and require confirmation",()=>{
 assert.deepEqual(recognizeRollNumber(sheet("0026112"),grid),{candidate:"0026112",complete:true,requiresConfirmation:true});
});
test("multiple digit marks are not guessed",()=>{
 assert.equal(recognizeRollNumber(sheet("0026112",[0,4]),grid).candidate,"?026112");
});
test("blank digits remain unresolved",()=>assert.equal(recognizeRollNumber(sheet("0 26112"),grid).candidate,"0?26112"));
test("reject duplicate coordinates",()=>assert.throws(()=>validateDigitGrid([Array(10).fill(grid[0][0])])));

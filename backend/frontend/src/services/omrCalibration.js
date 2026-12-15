import {validateTemplate} from "./omrRecognition.js";
export function buildBlock({first,last,optionEnd,rows,r}){
 if(!Number.isInteger(rows)||rows<1||rows>300||![first,last,optionEnd].every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("Select valid grid anchors.");
 if(rows>1&&Math.hypot(last.x-first.x,last.y-first.y)<.005)throw Error("First and last rows must differ.");
 if(Math.hypot(optionEnd.x-first.x,optionEnd.y-first.y)<.005)throw Error("First and last options must differ.");
 return Array.from({length:rows},(_,i)=>Array.from({length:4},(_,j)=>{
  const t=rows===1?0:i/(rows-1),u=j/3;
  return {x:first.x+t*(last.x-first.x)+u*(optionEnd.x-first.x),y:first.y+t*(last.y-first.y)+u*(optionEnd.y-first.y),r};
 }));
}
export function makeTemplate(questions,width,height,count){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error("Invalid reference dimensions.");
 const template=validateTemplate({version:1,aspectRatio:width/height,questions},count);
 const points=questions.flat();
 for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
  const a=points[i],b=points[j],d=Math.hypot((a.x-b.x)*width,(a.y-b.y)*height);
  if(d<(a.r+b.r)*Math.min(width,height))throw Error("Overlapping bubbles. Adjust the grid or radius.");
 }
 return template;
}

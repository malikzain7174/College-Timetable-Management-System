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

 // Projective grid mapping. Corners are A/D of first row and A/D of last row.
export function buildPerspectiveBlock({first,optionEnd,last,lastEnd,rows,r}){
 if(!Number.isInteger(rows)||rows<2||rows>300||!Number.isFinite(r)||r<.002||r>.04)throw Error("Invalid perspective grid size.");
 const corners=[first,optionEnd,lastEnd,last];
 if(corners.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1))throw Error("Select four valid grid corners.");
 const turns=corners.map((a,i)=>{const b=corners[(i+1)%4],c=corners[(i+2)%4];return (b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);});
 if(turns.some(v=>Math.abs(v)<1e-6)||!(turns.every(v=>v>0)||turns.every(v=>v<0)))throw Error("Grid corners must form a convex quadrilateral.");
 const [a,b,c,d]=corners;
 const dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x;
 const dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y;
 const det=dx1*dy2-dx2*dy1;
 if(Math.abs(det)<1e-8)throw Error("Degenerate perspective grid.");
 const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 if([1,1+g,1+h,1+g+h].some(v=>v<.15))throw Error("Excessive perspective distortion. Retake the photo.");
 const ax=b.x-a.x+g*b.x,bx=d.x-a.x+h*d.x,ay=b.y-a.y+g*b.y,by=d.y-a.y+h*d.y;
 return Array.from({length:rows},(_,i)=>Array.from({length:4},(_,j)=>{
  const u=j/3,v=i/(rows-1),w=1+g*u+h*v;
  return {x:(a.x+ax*u+bx*v)/w,y:(a.y+ay*u+by*v)/w,r};
 }));
}

export const HSSC_I_BLOCKS=Object.freeze([11,11,11,11,12,4,4,4,4,4,4]);
export function hsscBlockAt(mapped){
 if(!Number.isInteger(mapped)||mapped<0||mapped>80)throw Error("Invalid HSSC-I mapped question count.");
 let start=0;
 for(const rows of HSSC_I_BLOCKS){
  if(mapped===start)return {start:start+1,end:start+rows,rows};
  start+=rows;
 }
 if(mapped===80)return null;
 throw Error("HSSC-I blocks must be mapped in the printed question order.");
}

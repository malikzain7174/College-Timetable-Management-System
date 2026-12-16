import {buildPerspectiveBlock,makeTemplate} from "./omrCalibration.js";
import {inspectBubble} from "./omrRecognition.js";
// Geometry measured from the HSSC-I standard 80-MCQ form. Coordinates contain
// no student data and are normalized to the complete upright reference image.
const W=748,H=1000;
const blocks=[
[11,82,188,170,189,98,562,180,557],
[11,217,190,300,191,225,555,305,552],
[11,344,192,424,191,346,548,424,543],
[11,467,191,545,188,466,541,545,536],
[12,587,188,661,187,591,567,674,560],
[4,273,641,353,636,274,748,353,742],
[4,418,632,497,627,419,739,499,735],
[4,564,623,645,617,569,732,652,727],
[4,274,803,354,798,273,914,354,910],
[4,420,795,502,791,420,910,505,908],
[4,572,789,656,785,576,908,662,904]
];
const point=(x,y)=>({x:x/W,y:y/H});
export const HSSC_ROLL_REGION=Object.freeze({x:48/W,y:88/H,w:174/W,h:33/H});
export function hsscReference(width,height){
 if(Math.abs((width/height)/(W/H)-1)>.045)throw Error("Use an upright full-page HSSC-I scan, or select a custom layout in Advanced settings.");
 const questions=blocks.flatMap(([rows,x,y,dx,dy,lx,ly,ex,ey])=>buildPerspectiveBlock({rows,first:point(x,y),optionEnd:point(dx,dy),last:point(lx,ly),lastEnd:point(ex,ey),r:.0105}));
 // The fifth column has a non-uniform printed row pitch on the production form.
 const rightRows=[[587,188,661,187],[585,224,661,221],[585,259,660,257],[584,295,662,290],[584,330,662,325],[585,363,664,358],[586,397,665,391],[586,431,666,423],[587,464,668,458],[588,498,671,492],[589,533,672,527],[591,567,674,560]];
 rightRows.forEach(([x,y,dx,dy],i)=>{questions[44+i]=Array.from({length:4},(_,j)=>({x:(x+(dx-x)*j/3)/W,y:(y+(dy-y)*j/3)/H,r:.0105}));});
 return makeTemplate(questions,width,height,80);
}
// Detect printed circular outlines. Compare ring against both inside and outside;
// no selected dark bubble can by itself drive a row's translation.
export function detectHsscLayout(image){
 const {width:w,height:h,data}=image;
 const seed=hsscReference(w,h);
 const radius=.0105*Math.min(w,h);
 if(radius<8)throw Error("Scan resolution is too low. Upload a clearer full-page scan.");
 const lum=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w||y>=h)return 255;let i=(y*w+x)*4;return .299*data[i]+.587*data[i+1]+.114*data[i+2];};
 const angles=Array.from({length:16},(_,k)=>[Math.cos(k*Math.PI/8),Math.sin(k*Math.PI/8)]);
 function score(b,dx,dy,r=radius){const x=b.x*w+dx,y=b.y*h+dy;let sum=0;for(const [c,s] of angles){const a=lum(x+c*r*.70,y+s*r*.70),z=lum(x+c*r*1.33,y+s*r*1.33);const rim=Math.min(lum(x+c*r*.92,y+s*r*.92),lum(x+c*r*1.04,y+s*r*1.04));sum+=Math.max(0,Math.min(a,z)-rim);}return sum/angles.length;}
 const step=Math.max(1,Math.round(radius*.20)),range=Math.round(radius*1.6);
 function fit(points,limit,stepSize,initialX=0,initialY=0){let best={dx:initialX,dy:initialY,value:-1};for(let dy=-limit;dy<=limit;dy+=stepSize)for(let dx=-limit;dx<=limit;dx+=stepSize){const x=initialX+dx,y=initialY+dy;const scores=points.map(b=>score(b,x,y)).sort((a,b)=>b-a);const n=Math.max(1,Math.ceil(scores.length*.7));const value=scores.slice(0,n).reduce((a,b)=>a+b,0)/n;if(value>best.value)best={dx:x,dy:y,value};}return best;}
 const global=fit(seed.questions.filter((_,i)=>i%4===0).flat(),range,step);
 const questions=[];let offset=0,supported=0;
 for(const [count] of blocks){const rows=seed.questions.slice(offset,offset+count);offset+=count;const local=fit(rows.filter((_,i)=>i%2===0).flat(),Math.round(radius*.85),step,global.dx,global.dy);
 for(const row of rows){const fitRow=fit(row,Math.round(radius*.60),Math.max(1,Math.floor(step/2)),local.dx,local.dy);const support=row.filter(b=>score(b,fitRow.dx,fitRow.dy)>=5).length;if(support>=2)supported++;questions.push(row.map(b=>({...b,x:b.x+fitRow.dx/w,y:b.y+fitRow.dy/h})));}}
 if(global.value<6||supported<60)throw Error("Standard layout could not be verified. Retake a straight full-page photo or use Advanced layout options.");
 const template=makeTemplate(questions,w,h,80);
 return {template,confident:true,mode:"hssc-standard",rollRegion:{...HSSC_ROLL_REGION,x:HSSC_ROLL_REGION.x+global.dx/w,y:HSSC_ROLL_REGION.y+global.dy/h},supported};
}
// Standard form has printed option letters. Only near-empty neutral glyphs
// are treated as blank; coloured, dark, irregular or faint marks remain pending.
export function analyzeHssc(image,template){
 const d=template.questions.map(q=>q.map(b=>{
  const a=inspectBubble(image,b);const r=b.r*Math.min(image.width,image.height);let bright=0,n=0;
  for(let y=Math.round(b.y*image.height-r);y<=b.y*image.height+r;y++)for(let x=Math.round(b.x*image.width-r);x<=b.x*image.width+r;x++){
   if(Math.hypot(x-b.x*image.width,y-b.y*image.height)>r*.8)continue;
   const p=(y*image.width+x)*4,v=.299*image.data[p]+.587*image.data[p+1]+.114*image.data[p+2];if(v>a.background+21)bright++;n++;
  }
  return {...a,bright:bright/Math.max(1,n)};
 }));
 return d.map(bubbles=>{
  const clean=bubbles.map(b=>{
   if(b.kind==="uncertain"&&b.background>=100&&b.fill<=.21&&b.coverage<=.20&&b.core<=.75&&b.edge<=.26&&b.imbalance<=.35&&b.bright<.065&&["thin_or_irregular","faint_or_erased"].includes(b.hint))return {...b,kind:"blank",hint:null};
   return b;
  }).map(b=>{const c={...b};delete c.faint;delete c.bright;return c;});
  const solid=clean.flatMap((b,i)=>b.kind==="solid"?[i]:[]);
  const kind=clean.some(b=>b.kind==="uncertain")?"uncertain":solid.length>1?"multiple":solid.length===1?"solid":"blank";
  return {kind,option:kind==="solid"?"ABCD"[solid[0]]:null,bubbles:clean,verified:false};
 });
}

// Explicit OMR/roll filenames are accepted as a supplied identifier, not OCR.
export function rollFromFileName(name){const m=String(name).match(/^(?:OMR|ROLL(?:NO)?)[_ -]?(\d{7})(?=[_. -]|$)/i);return m?m[1]:"";}

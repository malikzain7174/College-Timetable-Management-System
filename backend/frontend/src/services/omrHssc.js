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
// Estimate each printed A-D glyph from low-ink examples on this sheet.
// This avoids interpreting the printed A and B strokes as crossed answers.
const GLYPH_SIZE=21;
function glyphPatch(image,b,background){
 const {width:w,height:h,data}=image,r=b.r*Math.min(w,h),grid=[];
 for(let y=0;y<GLYPH_SIZE;y++)for(let x=0;x<GLYPH_SIZE;x++){
  const dx=(x-10)*.09,dy=(y-10)*.09;
  const px=Math.round(b.x*w+dx*r),py=Math.round(b.y*h+dy*r),i=(py*w+px)*4;
  const v=.299*data[i]+.587*data[i+1]+.114*data[i+2];
  grid.push(Math.max(0,Math.min(1,(background-v)/70)));
 }
 return grid;
}
function glyphMatch(p,g){
 if(!g)return 0;let best=0;
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  let dot=0,aa=0,bb=0;
  for(let y=2;y<19;y++)for(let x=2;x<19;x++){
   if(Math.hypot(x-10,y-10)>8)continue;
   const a=p[y*21+x],b=g[(y+dy)*21+x+dx];dot+=a*b;aa+=a*a;bb+=b*b;
  }
  best=Math.max(best,dot/Math.sqrt(aa*bb||1));
 }
 return best;
}
export function analyzeHssc(image,template){
 const d=template.questions.map(q=>q.map(b=>{
  const a=inspectBubble(image,b),r=b.r*Math.min(image.width,image.height);let bright=0,blue=0,blueStrong=0,n=0;
  for(let y=Math.round(b.y*image.height-r);y<=b.y*image.height+r;y++)for(let x=Math.round(b.x*image.width-r);x<=b.x*image.width+r;x++){
   if(Math.hypot(x-b.x*image.width,y-b.y*image.height)>r*.8)continue;
   const p=(y*image.width+x)*4,v=.299*image.data[p]+.587*image.data[p+1]+.114*image.data[p+2];
   const chroma=Math.min(image.data[p+2]-image.data[p],image.data[p+2]-image.data[p+1]);
   if(v>a.background+Math.max(12,a.background*.10))bright++;
   if(chroma>=12&&v<a.background-8)blue++;
   if(chroma>=20&&v<a.background-12)blueStrong++;
   n++;
  }
  return {...a,bright:bright/Math.max(1,n),blue:blue/Math.max(1,n),blueStrong:blueStrong/Math.max(1,n),patch:glyphPatch(image,b,a.background)};
 }));
 const glyphs=Array.from({length:4},(_,j)=>{
  const examples=d.map(q=>q[j]).filter(b=>b.kind!=="solid"&&b.fill<.22&&b.coverage<.20&&b.imbalance<.30&&b.blue<.02&&b.bright<.035&&b.hint!=="possible_cross");
  if(examples.length<12)return null;
  return Array.from({length:GLYPH_SIZE*GLYPH_SIZE},(_,i)=>{
   const values=examples.map(b=>b.patch[i]).sort((a,b)=>a-b);return values[Math.floor(values.length/2)];
  });
 });
 return d.map(bubbles=>{
  const classified=bubbles.map((b,j)=>{
   const match=glyphMatch(b.patch,glyphs[j]);
   // Correction fluid leaves a bright patch and destroys the normal glyph.
   // A dense annular mark with an empty center is not a fully shaded answer.
   // Weak blue ink on an asymmetric stroke is a real extra mark, not print.
   const dense=b.background>=100&&b.fill>=.88&&b.core>=.88&&b.coverage>=.80&&b.blue>=.84&&b.imbalance<.22&&b.bright<.035;
   let invalidReason=null;
   if(b.kind!=="solid"&&!dense&&b.background>=100){
    if(b.fill>=.32&&b.coverage>=.28&&b.core<=.25&&match<.82)invalidReason="hollow";
    else if(b.bright>=.065&&match<.80)invalidReason="correction";
    else if(((b.blue>=.085&&b.blueStrong>=.025&&b.coverage>=.12&&b.imbalance>=.35)||(b.blue>=.075&&b.blueStrong>=.055&&b.coverage>=.05))&&match<.85)invalidReason="partial";
    else if(b.hint==="possible_cross"&&b.coverage>=.28&&b.imbalance>=.25&&match<.80)invalidReason="cross";
    else if(["partial_blue_or_correction","partial_or_asymmetric","irregular_dense"].includes(b.hint)&&b.coverage>=.34&&match<.80)invalidReason="partial";
   }
   const modest=b.fill<=.21&&b.coverage<=.20&&b.core<=.75&&b.edge<=.26&&["thin_or_irregular","faint_or_erased"].includes(b.hint);
   const matched=match>=.88&&b.fill<=.25&&b.coverage<=.23&&b.core<=.82&&b.edge<=.30;
   const likePrint=(modest||matched)&&b.imbalance<=.35&&b.bright<.065&&b.blue<.025;
   const kind=dense?"solid":!invalidReason&&b.kind==="uncertain"&&b.background>=100&&likePrint?"blank":b.kind;
   const {fill,core,edge,coverage,imbalance,background}=b;
   return {metrics:{fill,core,edge,coverage,imbalance,background,kind,hint:kind!=="uncertain"?null:b.hint},invalidReason};
  });
  const clean=classified.map(b=>b.metrics),invalidReason=classified.find(b=>b.invalidReason)?.invalidReason??null;
  const solid=clean.flatMap((b,i)=>b.kind==="solid"?[i]:[]);
  const kind=invalidReason?"uncertain":clean.some(b=>b.kind==="uncertain")?"uncertain":solid.length>1?"multiple":solid.length===1?"solid":"blank";
  return {kind,option:kind==="solid"?"ABCD"[solid[0]]:null,bubbles:clean,invalidReason,verified:false};
 });
}
// Explicit OMR/roll filenames are accepted as a supplied identifier, not OCR.
export function rollFromFileName(name){const m=String(name).match(/^(?:OMR|ROLL(?:NO)?)[_ -]?(\d{7})(?=[_. -]|$)/i);return m?m[1]:"";}

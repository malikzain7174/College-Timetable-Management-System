// Normalized, explicitly calibrated bubble geometry; no assumption about HSSC layout.
export function validateTemplate(t,count){
 if(!t||!Array.isArray(t.questions)||t.questions.length!==count||count<1||count>300)throw Error("Template question count does not match exam.");
 if(t.aspectRatio!==undefined&&(!Number.isFinite(t.aspectRatio)||t.aspectRatio<0.1||t.aspectRatio>10))throw Error("Invalid template aspect ratio.");
 const seen=new Set();
 for(const q of t.questions){
  if(!Array.isArray(q)||q.length!==4)throw Error("Each question needs four bubbles in A–D order.");
  for(const b of q){
   if(!b||![b.x,b.y,b.r].every(Number.isFinite)||b.r<0.002||b.r>0.04||b.x-b.r<0||b.y-b.r<0||b.x+b.r>1||b.y+b.r>1)throw Error("Invalid bubble coordinates.");
   if(b.reference!==undefined&&(!b.reference||!["fill","core","edge","coverage","faint","imbalance"].every(k=>Number.isFinite(b.reference[k])&&b.reference[k]>=0&&b.reference[k]<=1)||b.reference.fill>.38||b.reference.coverage>.38))throw Error("Invalid blank reference profile.");
   const id=b.x+":"+b.y;if(seen.has(id))throw Error("Duplicate bubble location.");seen.add(id);
  }
 }
 return t;
}
export function inspectBubble(image,b,reference=null){
 const {width:w,height:h,data}=image, cx=b.x*w,cy=b.y*h,r=b.r*Math.min(w,h);
 if(r<8||cx-r*1.4<0||cy-r*1.4<0||cx+r*1.4>=w||cy+r*1.4>=h)throw Error("Scan resolution or bubble margins insufficient.");
 const ring=[];
 const pixels=[];
 for(let y=Math.floor(cy-r*1.4);y<=Math.ceil(cy+r*1.4);y++)for(let x=Math.floor(cx-r*1.4);x<=Math.ceil(cx+r*1.4);x++){
  const d=Math.hypot(x-cx,y-cy)/r;if(d>1.4)continue;
  const i=(y*w+x)*4,v=.299*data[i]+.587*data[i+1]+.114*data[i+2];
  const blue=Math.min(data[i+2]-data[i],data[i+2]-data[i+1]);
  if(d>=1.15){ring.push(v);}else if(d<=.88)pixels.push({d,v,blue,x:(x-cx)/r,y:(y-cy)/r});
 }
 ring.sort((a,b)=>a-b);
 const background=ring[Math.floor(ring.length*.65)];
 const threshold=Math.max(28,Math.min(55,background*.27));
 const isInk=p=>p.v<background-threshold||(p.blue>=25&&p.v<background-12);let dark=0,center=0,cn=0,inner=0,inCount=0,outer=0,outCount=0;
 for(const p of pixels){const ink=isInk(p);if(ink)dark++;if(p.d<=.35){cn++;if(ink)center++;}if(p.d<=.72){inCount++;if(ink)inner++;}else{outCount++;if(ink)outer++;}}
 const fill=inner/inCount,core=center/cn,edge=outer/outCount,coverage=dark/pixels.length;
 const faint=pixels.filter(p=>p.d<=.72&&!isInk(p)&&p.v<background-18).length/inCount;
 const inkPixels=pixels.filter(p=>isInk(p)&&p.d<=.72);
 const diagonal=(sign)=>inkPixels.filter(p=>Math.abs(p.y-sign*p.x)<.15).length/Math.max(1,inkPixels.length);
 const pos=diagonal(1),neg=diagonal(-1);
 const cross=coverage<.55&&pos>.32&&neg>.32&&inkPixels.filter(p=>Math.abs(p.x)>.25&&Math.abs(p.y)>.25).length>=8;
 // A thin printed rim can intrude into the sampling edge after subpixel registration.
 // Ignore rim-only ink for blank classification, but never ignore interior ink.
 // Compare printed glyph darkness only against an explicitly calibrated blank.
 // Never suppress blue ink or a substantial change in the printed pattern.
 const rimOnly=fill<=.035&&core===0&&edge<=.22&&faint<.12;

 const sectors=Array.from({length:4},()=>({ink:0,total:0}));
 for(const p of pixels){const s=sectors[(p.x>=0?1:0)+(p.y>=0?2:0)];s.total++;if(isInk(p))s.ink++;}
 const imbalance=Math.max(...sectors.map(s=>s.ink/Math.max(1,s.total)))-Math.min(...sectors.map(s=>s.ink/Math.max(1,s.total)));
 const printedMatch=reference&&pixels.every(p=>p.blue<25)&&fill<=.38&&coverage<=.38&&
 Math.abs(fill-reference.fill)<=.035&&Math.abs(core-reference.core)<=.08&&
 Math.abs(edge-reference.edge)<=.06&&Math.abs(coverage-reference.coverage)<=.035&&
 Math.abs(faint-reference.faint)<=.04&&Math.abs(imbalance-reference.imbalance)<=.12;
 // Colour evidence is advisory, not a substitute for full shading or a clean reference.
 const bluePixels=pixels.filter(p=>p.blue>=25&&p.v<background-12);
 const blueCoverage=bluePixels.length/pixels.length;
 const blueCore=bluePixels.filter(p=>p.d<=.35).length/cn;
 const blueFill=bluePixels.filter(p=>p.d<=.72).length/inCount;
 const denseBlue=blueCoverage>=.80&&blueCore>=.88&&blueFill>=.88;
 // Rim-only ink can be coloured printing or a small registration residual.
 // Require interior colour before treating it as a partial student mark.
 const blueIrregular=blueFill>=.025&&!denseBlue;
 // A dense printed glyph plus partial blue ink must not be accepted as a solid mark.
 const kind=background<100?"uncertain":!blueIrregular&&fill>=.88&&core>=.88&&coverage>=.80?"solid":!blueIrregular&&(rimOnly||printedMatch)?"blank":"uncertain";
 const hint=kind!=="uncertain"?null:background<100?"low_contrast":core<.15&&edge>.30?"hollow_or_edge":cross?"possible_cross":blueIrregular?"partial_blue_or_correction":faint>=.12&&fill<.65?"faint_or_erased":imbalance>.45?"partial_or_asymmetric":coverage>.55&&core<.85?"irregular_dense":"thin_or_irregular";
 return {fill,core,edge,coverage,background,kind,hint,imbalance,faint};
}

 // Estimate one shared translation from printed bubble outlines, never from selected ink.
 // Bounded search avoids snapping each individual answer to a neighboring mark.
export function registerTemplate(image,template,{maxShift=16,minSamples=8,minGain=null}={}){
 const {width:w,height:h,data}=image;
 const points=template.questions.flat();
 const sample=points.filter((_,i)=>i%Math.max(1,Math.floor(points.length/64))===0).slice(0,80);
 const radius=Math.min(...sample.map(b=>b.r*Math.min(w,h)));
 const limit=Math.min(maxShift,Math.floor(radius*.65));
 if(limit<2||sample.length<minSamples)return {template,dx:0,dy:0,confident:false};
 const luminance=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w||y>=h)return null;const i=(y*w+x)*4;return .299*data[i]+.587*data[i+1]+.114*data[i+2];};
 function score(dx,dy){
  let sum=0,n=0;
  for(const b of sample){
   const r=b.r*Math.min(w,h),x=b.x*w+dx,y=b.y*h+dy;
   let contrast=0,valid=0;
   for(let k=0;k<12;k++){
    const a=k*Math.PI/6,cs=Math.cos(a),sn=Math.sin(a);
    const ring=luminance(x+r*cs,y+r*sn),inside=luminance(x+.65*r*cs,y+.65*r*sn),outside=luminance(x+1.3*r*cs,y+1.3*r*sn);
    if(ring===null||inside===null||outside===null)continue;
    contrast+=Math.max(0,Math.min(inside,outside)-ring);valid++;
   }
   if(valid===12){sum+=contrast/valid;n++;}
  }
  return n>=sample.length*.9?sum/n:0;
 }
 const base=score(0,0);let best={dx:0,dy:0,s:base};
 for(let dy=-limit;dy<=limit;dy++)for(let dx=-limit;dx<=limit;dx++){
  const s=score(dx,dy);
  // Prefer the smallest displacement when rasterization produces tied scores.
  if(s>best.s+1e-8||(Math.abs(s-best.s)<=1e-8&&Math.hypot(dx,dy)<Math.hypot(best.dx,best.dy)))best={dx,dy,s};
 }
 if(best.s<8||best.s<base+(minGain??Math.max(3,base*.2)))return {template,dx:0,dy:0,confident:base>=8};
 if(Math.abs(best.dx)===limit||Math.abs(best.dy)===limit)return {template,dx:0,dy:0,confident:false};
 const adjusted={...template,questions:template.questions.map(q=>q.map(b=>({...b,x:b.x+best.dx/w,y:b.y+best.dy/h})))};
 try{validateTemplate(adjusted,points.length/4);}catch{return {template,dx:0,dy:0,confident:false};}
 return {template:adjusted,dx:best.dx,dy:best.dy,confident:true};
}

// Fit a small affine displacement field from independent groups of printed outlines.
// This is a bounded refinement, not unrestricted page detection.
export function refineTemplateAlignment(image,template){
 const global=registerTemplate(image,template);
 if(template.questions.length<16)return global;
 const w=image.width,h=image.height,points=template.questions.flat();
 const xs=points.map(b=>b.x),ys=points.map(b=>b.y);
 const mx=(Math.min(...xs)+Math.max(...xs))/2,my=(Math.min(...ys)+Math.max(...ys))/2;
 const groups=[[],[],[],[]];
 for(const b of points)groups[(b.x>=mx?1:0)+(b.y>=my?2:0)].push(b);
 const samples=[];
 for(const group of groups){
  if(group.length<12)continue;
  const n=group.length-group.length%4,subset=group.slice(0,n);
  const local=registerTemplate(image,{questions:Array.from({length:n/4},(_,i)=>subset.slice(i*4,i*4+4))});
  if(!local.confident)continue;
  samples.push({x:subset.reduce((s,b)=>s+b.x,0)/n-mx,y:subset.reduce((s,b)=>s+b.y,0)/n-my,dx:local.dx,dy:local.dy});
 }
 if(samples.length!==4)return global;
 function fit(key){
  const a=Array.from({length:3},()=>Array(4).fill(0));
  for(const p of samples){const v=[1,p.x,p.y];for(let i=0;i<3;i++){for(let j=0;j<3;j++)a[i][j]+=v[i]*v[j];a[i][3]+=v[i]*p[key];}}
  for(let i=0;i<3;i++){
   let pivot=i;for(let j=i+1;j<3;j++)if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;
   if(Math.abs(a[pivot][i])<1e-8)return null;
   [a[i],a[pivot]]=[a[pivot],a[i]];const div=a[i][i];a[i]=a[i].map(v=>v/div);
   for(let j=0;j<3;j++)if(j!==i){const f=a[j][i];a[j]=a[j].map((v,k)=>v-f*a[i][k]);}
  }
  return a.map(row=>row[3]);
 }
 const fx=fit("dx"),fy=fit("dy");if(!fx||!fy)return global;
 const shift=(b,f)=>f[0]+f[1]*(b.x-mx)+f[2]*(b.y-my);
 if(samples.some(p=>Math.hypot(fx[0]+fx[1]*p.x+fx[2]*p.y-p.dx,fy[0]+fy[1]*p.x+fy[2]*p.y-p.dy)>1.5))return global;
 if(points.some(b=>Math.hypot(shift(b,fx),shift(b,fy))>Math.min(16,b.r*Math.min(w,h)*.8)))return global;
 const adjusted={...template,questions:template.questions.map(q=>q.map(b=>({...b,x:b.x+shift(b,fx)/w,y:b.y+shift(b,fy)/h})))};
 try{validateTemplate(adjusted,template.questions.length);}catch{return global;}
 // Refine residual translation jointly across all four options of each row.
 // A common offset preserves option identity; a single dark mark cannot move one bubble.
 const refined={...adjusted,questions:adjusted.questions.map(q=>{
  const local=registerTemplate(image,{questions:[q]},{maxShift:3,minSamples:4,minGain:1});
  return local.confident?local.template.questions[0]:q;
 })};
 try{validateTemplate(refined,template.questions.length);}catch{return {template:adjusted,dx:fx[0],dy:fy[0],confident:true,mode:"affine"};}
 return {template:refined,dx:fx[0],dy:fy[0],confident:true,mode:"affine"};
}

export function analyzeImage(image,template,count){
 validateTemplate(template,count);
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||image.data?.length!==image.width*image.height*4)throw Error("Invalid image data.");
 if(template.aspectRatio&&Math.abs((image.width/image.height)/template.aspectRatio-1)>.025)throw Error("Scan aspect ratio differs from template. Correct rotation or cropping before continuing.");
 return template.questions.map(q=>{
  const bubbles=q.map(b=>{const diagnostic=inspectBubble(image,b,b.reference??null);delete diagnostic.faint;return diagnostic;});
  const solids=bubbles.map((b,i)=>b.kind==="solid"?i:-1).filter(i=>i>=0);
  const uncertain=bubbles.some(b=>b.kind==="uncertain");
  const kind=uncertain?"uncertain":solids.length>1?"multiple":solids.length===1?"solid":"blank";
  return {kind,option:solids.length===1?"ABCD"[solids[0]]:null,bubbles,verified:false};
 });
}
export async function decodeImage(file){
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>20*1024*1024)throw Error("Select a PNG, JPEG or WebP image under 20 MB.");
 const bitmap=await createImageBitmap(file);
 try{
  if(bitmap.width*bitmap.height>20000000)throw Error("Image exceeds 20 megapixels.");
  const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
 }finally{bitmap.close();}
}

export function attachBlankProfiles(image,template,count){
 validateTemplate(template,count);
 return validateTemplate({...template,questions:template.questions.map(q=>q.map(b=>{
  const d=inspectBubble(image,b);
  if(d.background<100||d.fill>.38||d.coverage>.38)throw Error("Reference contains filled or unreadable bubbles. Use a clean blank sheet.");
  const reference=Object.fromEntries(["fill","core","edge","coverage","faint","imbalance"].map(k=>[k,Number(d[k].toFixed(4))]));
  return {...b,reference};
 }))},count);
}

// Normalized, explicitly calibrated bubble geometry; no assumption about HSSC layout.
export function validateTemplate(t,count){
 if(!t||!Array.isArray(t.questions)||t.questions.length!==count||count<1||count>300)throw Error("Template question count does not match exam.");
 if(t.aspectRatio!==undefined&&(!Number.isFinite(t.aspectRatio)||t.aspectRatio<0.1||t.aspectRatio>10))throw Error("Invalid template aspect ratio.");
 const seen=new Set();
 for(const q of t.questions){
  if(!Array.isArray(q)||q.length!==4)throw Error("Each question needs four bubbles in A–D order.");
  for(const b of q){
   if(!b||![b.x,b.y,b.r].every(Number.isFinite)||b.r<0.002||b.r>0.04||b.x-b.r<0||b.y-b.r<0||b.x+b.r>1||b.y+b.r>1)throw Error("Invalid bubble coordinates.");
   const id=b.x+":"+b.y;if(seen.has(id))throw Error("Duplicate bubble location.");seen.add(id);
  }
 }
 return t;
}
export function inspectBubble(image,b){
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
 const kind=background<100?"uncertain":fill>=.88&&core>=.88&&coverage>=.80?"solid":fill<=.035&&edge<=.10&&faint<.12?"blank":"uncertain";
 const sectors=Array.from({length:4},()=>({ink:0,total:0}));
 for(const p of pixels){const s=sectors[(p.x>=0?1:0)+(p.y>=0?2:0)];s.total++;if(isInk(p))s.ink++;}
 const imbalance=Math.max(...sectors.map(s=>s.ink/Math.max(1,s.total)))-Math.min(...sectors.map(s=>s.ink/Math.max(1,s.total)));
 const hint=kind!=="uncertain"?null:background<100?"low_contrast":core<.15&&edge>.30?"hollow_or_edge":cross?"possible_cross":faint>=.12&&fill<.65?"faint_or_erased":imbalance>.45?"partial_or_asymmetric":coverage>.55&&core<.85?"irregular_dense":"thin_or_irregular";
 return {fill,core,edge,coverage,background,kind,hint,imbalance};
}
export function analyzeImage(image,template,count){
 validateTemplate(template,count);
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||image.data?.length!==image.width*image.height*4)throw Error("Invalid image data.");
 if(template.aspectRatio&&Math.abs((image.width/image.height)/template.aspectRatio-1)>.025)throw Error("Scan aspect ratio differs from template. Correct rotation or cropping before continuing.");
 return template.questions.map(q=>{
  const bubbles=q.map(b=>inspectBubble(image,b));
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

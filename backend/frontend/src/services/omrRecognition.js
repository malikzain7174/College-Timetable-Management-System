// Normalized, explicitly calibrated bubble geometry; no assumption about HSSC layout.
export function validateTemplate(t,count){
 if(!t||!Array.isArray(t.questions)||t.questions.length!==count||count<1||count>300)throw Error("Template question count does not match exam.");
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
 let bg=0,n=0;
 const pixels=[];
 for(let y=Math.floor(cy-r*1.4);y<=Math.ceil(cy+r*1.4);y++)for(let x=Math.floor(cx-r*1.4);x<=Math.ceil(cx+r*1.4);x++){
  const d=Math.hypot(x-cx,y-cy)/r;if(d>1.4)continue;
  const i=(y*w+x)*4,v=.299*data[i]+.587*data[i+1]+.114*data[i+2];
  if(d>=1.15){bg+=v;n++;}else if(d<=.72)pixels.push({d,v});
 }
 const background=bg/n;let dark=0,center=0,cn=0;
 for(const p of pixels){const ink=p.v<background-55;if(ink)dark++;if(p.d<=.35){cn++;if(ink)center++;}}
 const fill=dark/pixels.length,core=center/cn;
 return {fill,core,background,kind:background<160?"uncertain":fill>=.88&&core>=.88?"solid":fill<=.035?"blank":"uncertain"};
}
export function analyzeImage(image,template,count){
 validateTemplate(template,count);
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

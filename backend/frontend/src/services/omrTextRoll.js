export function parsePrintedRoll(text,digits){
 if(!Number.isInteger(digits)||digits<1||digits>20)throw Error("Invalid roll number length.");
 const tokens=String(text??"").match(/[0-9]+/g)||[];
 const matches=tokens.filter(t=>t.length===digits);
 return matches.length===1?{candidate:matches[0],complete:true,requiresConfirmation:true}:{candidate:"",complete:false,requiresConfirmation:true};
}
export function supportsPrintedRoll(){return typeof globalThis.TextDetector==="function";}
export async function recognizePrintedRoll(image,region,digits){
 if(!supportsPrintedRoll())throw Error("Local text recognition is unavailable in this browser. Use digit bubbles or enter the roll number manually.");
 if(!region||![region.x,region.y,region.w,region.h].every(Number.isFinite)||region.x<0||region.y<0||region.w<=0||region.h<=0||region.x+region.w>1||region.y+region.h>1)throw Error("Invalid printed roll number crop.");
 const x=Math.floor(region.x*image.width),y=Math.floor(region.y*image.height),w=Math.floor(region.w*image.width),h=Math.floor(region.h*image.height);
 if(w<20||h<10)throw Error("Printed roll number crop is too small.");
 const source=document.createElement("canvas");source.width=image.width;source.height=image.height;source.getContext("2d").putImageData(image,0,0);
 const crop=document.createElement("canvas");crop.width=w;crop.height=h;crop.getContext("2d").drawImage(source,x,y,w,h,0,0,w,h);
 const detector=new globalThis.TextDetector();
 const results=await detector.detect(crop);
 return parsePrintedRoll(results.map(r=>r.rawValue).join(" "),digits);
}

import {inspectBubble} from "./omrRecognition.js";
export function buildDigitGrid({first,lastDigit,lastColumn,digits,r}){
 if(!Number.isInteger(digits)||digits<1||digits>20||!Number.isFinite(r)||r<.002||r>.04||![first,lastDigit,lastColumn].every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("Invalid roll number grid.");
 const grid=Array.from({length:digits},(_,i)=>Array.from({length:10},(_,j)=>({x:first.x+(digits===1?0:i/(digits-1))*(lastColumn.x-first.x)+j/9*(lastDigit.x-first.x),y:first.y+(digits===1?0:i/(digits-1))*(lastColumn.y-first.y)+j/9*(lastDigit.y-first.y),r})));
 return validateDigitGrid(grid);
}
export function validateDigitGrid(grid){
 if(!Array.isArray(grid)||grid.length<1||grid.length>20)throw Error("Invalid digit column count.");
 const seen=new Set();
 for(const col of grid){if(!Array.isArray(col)||col.length!==10)throw Error("Each digit column requires ten bubbles, 0 through 9.");
 for(const b of col){if(!b||![b.x,b.y,b.r].every(Number.isFinite)||b.r<.002||b.r>.04||b.x-b.r*1.4<0||b.x+b.r*1.4>1||b.y-b.r*1.4<0||b.y+b.r*1.4>1)throw Error("Invalid digit bubble geometry.");
 const id=b.x+":"+b.y;if(seen.has(id))throw Error("Duplicate digit bubble.");seen.add(id);}}
 return grid;
}
export function recognizeRollNumber(image,grid){
 validateDigitGrid(grid);
 const digits=grid.map(col=>{
  const marks=col.map(b=>inspectBubble(image,b));
  const solid=marks.flatMap((m,i)=>m.kind==="solid"?[i]:[]);
  return solid.length===1&&marks.every((m,i)=>i===solid[0]||m.kind==="blank")?String(solid[0]):"?";
 });
 const candidate=digits.join("");
 return {candidate,complete:!candidate.includes("?"),requiresConfirmation:true};
}

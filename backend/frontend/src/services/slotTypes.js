export const isBreak = slot => slot?.SlotType === "Break" || (!slot?.SlotType && /\b(break|recess)\b/i.test(slot?.SlotName||""));
export const isTeachingSlot = slot => Boolean(slot) && !isBreak(slot) && [true,1,"1","true"].includes(slot.IsActive);
// Each break is positioned relative to the number of preceding teaching periods.
export function buildSlotLayout(slots){
 const teaching=new Map(),breaks=new Map();
 for(const row of [...slots].sort((a,b)=>Number(a.DayOfWeek)-Number(b.DayOfWeek)||String(a.StartTime).localeCompare(String(b.StartTime)))){
  const day=Number(row.DayOfWeek);
  if(!teaching.has(day))teaching.set(day,[]);
  if(!breaks.has(day))breaks.set(day,new Map());
  if(isTeachingSlot(row))teaching.get(day).push(row);
  else if(isBreak(row)){
   const count=teaching.get(day).length;
   const positions=breaks.get(day);
   if(!positions.has(count))positions.set(count,[]);
   positions.get(count).push(row);
  }
 }
 return {teaching,breaks};
}

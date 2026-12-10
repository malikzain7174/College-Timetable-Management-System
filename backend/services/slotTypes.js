"use strict";
// PostgreSQL SMALLINT flags are numeric; SQL Server returns booleans.
const isBreak = slot => slot?.SlotType === "Break" || (!slot?.SlotType && /\b(break|recess)\b/i.test(slot?.SlotName||""));
const isTeachingSlot = slot => Boolean(slot) && !isBreak(slot) && [true,1,"1","true"].includes(slot.IsActive);
module.exports={isBreak,isTeachingSlot};

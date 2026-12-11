// Read a bounded, ordinary .xlsx worksheet without executing formulas or macros.
const MAX_FILE=5*1024*1024,MAX_XML=4*1024*1024;
const decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b);
const fail=()=>{throw Error("Unsupported or damaged Excel workbook. Use the downloaded .xlsx template.");};
function parseXml(value){if(/<!DOCTYPE|<!ENTITY/i.test(value))fail();const doc=new DOMParser().parseFromString(value,"application/xml");if(doc.getElementsByTagName("parsererror").length)fail();return doc;}
const tags=(node,name)=>Array.from(node.getElementsByTagNameNS("*",name));
async function zipEntries(file){
 if(file.size>MAX_FILE)throw Error("Workbook must be at most 5 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer);
 if(bytes.length<22)fail();
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
 if(end<0||u16(end+4)!==0||u16(end+6)!==0)fail();
 const n=u16(end+10),length=u32(end+12),offset=u32(end+16);if(n>200||offset+length>end)fail();
 const entries=new Map();let pos=offset;
 for(let i=0;i<n;i++){
  if(pos+46>end||u32(pos)!==0x02014b50)fail();
  const flags=u16(pos+8),method=u16(pos+10),compressed=u32(pos+20),size=u32(pos+24),nameLen=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),local=u32(pos+42);
  if(pos+46+nameLen+extra+comment>end)fail();
  const name=decode(bytes.subarray(pos+46,pos+46+nameLen));
  if(entries.has(name)||name.includes("..")||name.includes("\\")||name.startsWith("/")||flags&1)fail();
  entries.set(name,{method,compressed,size,local});pos+=46+nameLen+extra+comment;
 }
 async function read(name){
   const e=entries.get(name);if(!e)fail();
   if(e.size>MAX_XML||e.local+30>offset||u32(e.local)!==0x04034b50)fail();
   const start=e.local+30+u16(e.local+26)+u16(e.local+28);
   if(start+e.compressed>offset)fail();
   const raw=bytes.subarray(start,start+e.compressed);
   if(e.method===0){if(raw.length!==e.size)fail();return decode(raw);}
   if(e.method!==8||typeof DecompressionStream==="undefined")throw Error("Use a current browser that supports Excel import.");
   const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
   const chunks=[];let total=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>MAX_XML||total>e.size){await reader.cancel();fail();}chunks.push(value);}}finally{reader.releaseLock();}
   if(total!==e.size)fail();
   const joined=new Uint8Array(total);let at=0;for(const c of chunks){joined.set(c,at);at+=c.length;}return decode(joined);
 }
 return {has:name=>entries.has(name),read};
}
function colIndex(ref){const m=/^([A-Z]{1,3})[1-9][0-9]*$/.exec(ref||"");if(!m)fail();return [...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;}
export async function readWorkbook(file,expected){
 if(!file.name.toLowerCase().endsWith(".xlsx"))throw Error("Select a .xlsx workbook.");
 const zip=await zipEntries(file);
 if(zip.has("xl/vbaProject.bin"))throw Error("Macro-enabled files are not supported.");
 const workbook=parseXml(await zip.read("xl/workbook.xml"));
 const sheets=tags(workbook,"sheet");if(!sheets.length)fail();
 const relation=sheets[0].getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
 const rels=parseXml(await zip.read("xl/_rels/workbook.xml.rels"));
 const rel=tags(rels,"Relationship").find(r=>r.getAttribute("Id")===relation);
 if(!rel||rel.getAttribute("TargetMode")==="External")fail();
 const target=rel.getAttribute("Target")||"";
 const sheetPath=target.startsWith("/")?target.slice(1):"xl/"+target;
 if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(sheetPath))fail();
 const shared=zip.has("xl/sharedStrings.xml")?tags(parseXml(await zip.read("xl/sharedStrings.xml")),"si").map(si=>tags(si,"t").map(t=>t.textContent).join("")):[];
 const sheet=parseXml(await zip.read(sheetPath));
 const data=tags(sheet,"row");if(data.length>500)throw Error("Use no more than 250 nonempty data rows per import.");
 const matrix=[];
 for(const row of data){
  const values=Array(expected.length).fill("");
  for(const cell of tags(row,"c")){
   if(tags(cell,"f").length)throw Error("Formulas are not supported. Paste values only.");
   const index=colIndex(cell.getAttribute("r"));const type=cell.getAttribute("t")||"n";const v=tags(cell,"v")[0]?.textContent??"";
   let text=type==="inlineStr"?tags(cell,"t").map(t=>t.textContent).join(""):type==="s"?shared[Number(v)]:type==="b"?(v==="1"?"true":"false"):v;
   if(text===undefined||type==="e")fail();text=String(text).trim();
   if(index>=expected.length){if(text)throw Error("Unexpected populated column. Use the template headers.");continue;}
   if(text.length>1000)throw Error("A cell exceeds 1000 characters.");
   values[index]=text;
  }
  if(values.some(Boolean))matrix.push(values);
 }
 if(matrix.length<2||matrix.length>251)throw Error("Workbook must contain a header and 1 to 250 data rows.");
 if(expected.some((v,i)=>v!==matrix[0][i]))throw Error("Workbook headers do not match the selected template.");
 return matrix.slice(1).map(row=>Object.fromEntries(expected.map((h,i)=>[h,row[i]])));
}

const MB=1024*1024;
const types={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp"};
const fail=()=>{throw Error("Unsupported or damaged ZIP archive.");};
const extension=name=>name.split(".").pop().toLowerCase();
function crc32(bytes){let crc=-1;for(const b of bytes){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^-1)>>>0;}
async function unpack(bytes,method,size){
 if(method===0){if(bytes.length!==size)fail();return bytes;}
 if(method!==8)fail();
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
 const out=new Uint8Array(size);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>size)fail();out.set(value,offset);offset+=value.length;}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(offset!==size)fail();return out;
}
export async function extractZip(file,maxSheets=250){
 if(file.size>100*MB)throw Error("ZIP exceeds 100 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer),u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true);
 let end=-1;for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break;}
 if(end<0)fail();
 const count=u16(end+10),start=u32(end+16),length=u32(end+12);
 if(u16(end+4)||u16(end+6)||u16(end+8)!==count||count>1000||start+length!==end)fail();
 const entries=[];let p=start,total=0;
 for(let i=0;i<count;i++){
  if(p+46>end||u32(p)!==0x02014b50)fail();
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24),n=u16(p+28),extra=u16(p+30),comment=u16(p+32),disk=u16(p+34),local=u32(p+42);
  if(p+46+n+extra+comment>end||disk||flags&1||compressed===0xffffffff||size===0xffffffff)fail();
  const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+n));p+=46+n+extra+comment;
  if(name.endsWith("/")||name.startsWith("__MACOSX/")||name.split("/").at(-1)===".DS_Store")continue;
  const type=types[extension(name)];if(!type)throw Error("ZIP contains unsupported file: "+name.slice(0,120));
  if(!size||size>20*MB||entries.length>=maxSheets||(total+=size)>250*MB)throw Error("ZIP exceeds sheet count or expanded size limit.");
  if(local+30>start||u32(local)!==0x04034b50||u16(local+8)!==method)fail();
  const offset=local+30+u16(local+26)+u16(local+28);
  if(offset+compressed>start)fail();
  entries.push({name:name.split(/[\\/]/).at(-1),type,method,crc,size,offset,compressed});
 }
 if(p!==end||!entries.length)fail();
 const result=[];
 for(const e of entries){const data=await unpack(bytes.subarray(e.offset,e.offset+e.compressed),e.method,e.size);if(crc32(data)!==e.crc)fail();result.push(new File([data],e.name,{type:e.type}));}
 return result;
}
export async function expandSheetFiles(files,renderPdf){
 const out=[];let total=0;
 for(const file of files){
  const ext=extension(file.name);
  if(ext==="pdf"&&!renderPdf)throw Error("PDF rendering is not configured. Export pages to images first.");
  const items=ext==="pdf"?await renderPdf(file,250-out.length,250*MB-total):ext==="zip"?await extractZip(file,250-out.length):[types[ext]&&(!file.type||file.type==="application/octet-stream"||file.type==="image/jpg")?new File([file],file.name,{type:types[ext],lastModified:file.lastModified}):file];
  for(const item of items){if(!Object.values(types).includes(item.type)||!item.size||item.size>20*MB||out.length>=250||(total+=item.size)>250*MB)throw Error("Select supported images, up to 250 sheets and 250 MB expanded per batch.");out.push(item);}
 }
 return out;
}

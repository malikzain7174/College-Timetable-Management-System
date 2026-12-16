import {test} from "node:test";
import assert from "node:assert/strict";
import {extractZip,expandSheetFiles} from "../src/services/omrArchive.js";
function zip(name,payload){
 const n=new TextEncoder().encode(name),d=new Uint8Array(payload);
 let crc=-1;for(const b of d){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^-1)>>>0;
 const start=30+n.length+d.length,end=start+46+n.length,buf=new Uint8Array(end+22),v=new DataView(buf.buffer);
 const s=(p,x)=>v.setUint16(p,x,true),l=(p,x)=>v.setUint32(p,x,true);
 l(0,0x04034b50);l(14,crc);l(18,d.length);l(22,d.length);s(26,n.length);buf.set(n,30);buf.set(d,30+n.length);
 l(start,0x02014b50);l(start+16,crc);l(start+20,d.length);l(start+24,d.length);s(start+28,n.length);buf.set(n,start+46);
 l(end,0x06054b50);s(end+8,1);s(end+10,1);l(end+12,46+n.length);l(end+16,start);
 return new File([buf],"test.zip",{type:"application/zip"});
}
test("extract stored image and preserve its bytes",async()=>{
 const [file]=await extractZip(zip("folder/001.png",[1,2,3]));
 assert.equal(file.name,"001.png");assert.equal(file.type,"image/png");assert.deepEqual([...new Uint8Array(await file.arrayBuffer())],[1,2,3]);
});
test("reject corrupt archive, unsupported extension and exhausted batch capacity",async()=>{
 await assert.rejects(extractZip(new File(["broken"],"bad.zip")));
 await assert.rejects(extractZip(zip("file.exe",[1,2])));
 await assert.rejects(extractZip(zip("001.png",[1,2]),0));
});
test("reject tampered payload",async()=>{
 const data=new Uint8Array(await zip("001.png",[1,2,3]).arrayBuffer());data[37]^=1;
 await assert.rejects(extractZip(new File([data],"bad.zip")));
});
test("mixed images and ZIP expand into one batch",async()=>{
 const result=await expandSheetFiles([new File(["x"],"002.jpg",{type:"image/jpeg"}),zip("001.png",[1])]);
 assert.deepEqual(result.map(f=>f.name),["002.jpg","001.png"]);
});

test("normalize generic MIME for supported student photo extensions",async()=>{
 const [file]=await expandSheetFiles([new File(["scan"],"0001.WEBP",{type:"application/octet-stream"})]);
 assert.equal(file.type,"image/webp");assert.equal(file.name,"0001.WEBP");assert.equal(await file.text(),"scan");
 await assert.rejects(expandSheetFiles([new File(["scan"],"bad.exe",{type:"application/octet-stream"})]));
});

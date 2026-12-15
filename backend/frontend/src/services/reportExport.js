// Dependency-free OOXML workbook and paginated PDF export. All data cells are strings.
const enc=new TextEncoder();
const xml=value=>Array.from(String(value??"")).filter(c=>{const n=c.codePointAt(0);return n===9||n===10||n===13||(n>=32&&n<=0xd7ff)||(n>=0xe000&&n<=0xfffd)||n>=0x10000;}).join("").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const utf=s=>enc.encode(s);
const join=parts=>{const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return bytes;};
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function zip(files){
 const locals=[],central=[];let offset=0;
 for(const [name,content] of Object.entries(files)){
   const n=utf(name),d=utf(content),crc=crc32(d);
   const h=new Uint8Array(30),v=new DataView(h.buffer);
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,d.length,true);v.setUint32(22,d.length,true);v.setUint16(26,n.length,true);
   const ch=new Uint8Array(46),cv=new DataView(ch.buffer);
   cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,crc,true);cv.setUint32(20,d.length,true);cv.setUint32(24,d.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);
   locals.push(h,n,d);central.push(ch,n);offset+=h.length+n.length+d.length;
 }
 const directory=join(central),end=new Uint8Array(22),e=new DataView(end.buffer);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,Object.keys(files).length,true);e.setUint16(10,Object.keys(files).length,true);e.setUint32(12,directory.length,true);e.setUint32(16,offset,true);
 return join([...locals,directory,end]);
}
const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRel="http://schemas.openxmlformats.org/package/2006/relationships";
function column(n){let name="";for(let x=n+1;x>0;x=Math.floor((x-1)/26))name=String.fromCharCode(65+(x-1)%26)+name;return name;}
export function createWorkbook(headers,rows,sheetName="Timetable"){
 const all=[headers,...rows],last=column(headers.length-1)+all.length;
 const sheet=all.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((cell,j)=>'<c r="'+column(j)+(i+1)+'" t="inlineStr" s="'+(i===0?1:2)+'"><is><t xml:space="preserve">'+xml(cell)+'</t></is></c>').join("")+'</row>').join("");
 return zip({
  "[Content_Types].xml":'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  "_rels/.rels":'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  "xl/workbook.xml":'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="'+xml(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
  "xl/styles.xml":'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173F8B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  "xl/worksheets/sheet1.xml":'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+headers.map((_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.min(42,Math.max(14,...all.map(r=>String(r[i]??"").length+2)))+'" customWidth="1"/>').join("")+'</cols><sheetData>'+sheet+'</sheetData><autoFilter ref="A1:'+last+'"/></worksheet>'
 });
}
function download(bytes,type,filename){
 const url=URL.createObjectURL(new Blob([bytes],{type}));
 const a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function exportWorkbook(headers,rows,filename,sheetName="Timetable"){download(createWorkbook(headers,rows,sheetName),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",filename+".xlsx");}
function fit(ctx,text,x,y,w){ctx.save();ctx.beginPath();ctx.rect(x,y-23,w,30);ctx.clip();ctx.fillText(String(text??""),x+4,y,w-8);ctx.restore();}
function jpegPage(headers,rows,title,subtitle,page,total,footer){
 const canvas=document.createElement("canvas");canvas.width=1684;canvas.height=1190;
 const ctx=canvas.getContext("2d");
 ctx.fillStyle="#fff";ctx.fillRect(0,0,1684,1190);
 ctx.fillStyle="#132a55";ctx.fillRect(0,0,1684,132);
 ctx.fillStyle="#fff";ctx.font="bold 35px Arial";ctx.fillText(title,42,55,1600);
 ctx.font="22px Arial";ctx.fillText(subtitle,42,96,1600);
 const left=42,top=168,w=1600,rowHeight=44;
 const widths=[...headers].map((_,i)=>i===0?1.3:i===1?1.35:i===2?1.55:i===3?0.8:i===4?0.65:i===5?0.65:i===6?1.0:0.9);
 const scale=w/widths.reduce((a,b)=>a+b,0);
 const colWidths=widths.map(n=>n*scale);
 ctx.fillStyle="#e6eefc";ctx.fillRect(left,top,w,rowHeight);
 ctx.font="bold 20px Arial";ctx.fillStyle="#172642";let x=left;
 headers.forEach((h,i)=>{fit(ctx,h,x+6,top+28,colWidths[i]-12);x+=colWidths[i];});
 ctx.font="19px Arial";
 rows.forEach((r,i)=>{const y=top+(i+1)*rowHeight;if(i%2===0){ctx.fillStyle="#f5f8fd";ctx.fillRect(left,y,w,rowHeight);}ctx.fillStyle="#172642";let cx=left;r.forEach((cell,j)=>{fit(ctx,cell,cx+6,y+28,colWidths[j]-12);cx+=colWidths[j];});ctx.fillStyle="#dce4f1";ctx.fillRect(left,y+rowHeight-1,w,1);});
 ctx.fillStyle="#52637f";ctx.font="18px Arial";ctx.fillText(footer,left,1156);ctx.fillText("Page "+page+" of "+total,1450,1156);
 return new Promise((resolve,reject)=>canvas.toBlob(async blob=>blob?resolve(new Uint8Array(await blob.arrayBuffer())):reject(Error("Unable to create PDF page")),"image/jpeg",.94));
}
function pdfFromJpegs(images){
 const parts=[utf("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n")],offsets=[0];let size=parts[0].length;
 const append=data=>{parts.push(data);size+=data.length;};
 function object(id,body,stream){offsets[id]=size;append(utf(id+" 0 obj\n"+body));if(stream){append(utf("\nstream\n"));append(stream);append(utf("\nendstream"));}append(utf("\nendobj\n"));}
 object(1,"<< /Type /Catalog /Pages 2 0 R >>");
 object(2,"<< /Type /Pages /Count "+images.length+" /Kids ["+images.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
 images.forEach((bytes,i)=>{const p=3+i*3,img=p+1,c=p+2;const drawing=utf("q 841.89 0 0 595.28 0 0 cm /Im0 Do Q");object(p,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Im0 "+img+" 0 R >> >> /Contents "+c+" 0 R >>");object(img,"<< /Type /XObject /Subtype /Image /Width 1684 /Height 1190 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+bytes.length+" >>",bytes);object(c,"<< /Length "+drawing.length+" >>",drawing);});
 const xref=size;append(utf("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n"));return join(parts);
}
export async function exportPdf(headers,rows,title,subtitle,filename,footer="FCSC · Weekly timetable report"){
 const count=Math.max(1,Math.ceil(rows.length/20)),images=[];
 for(let i=0;i<count;i++)images.push(await jpegPage(headers,rows.slice(i*20,(i+1)*20),title,subtitle,i+1,count,footer));
 download(pdfFromJpegs(images),"application/pdf",filename+".pdf");
}

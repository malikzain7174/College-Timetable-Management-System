const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseSheet}=require('./sheetValidation');
const {grade}=require('./grading');
const bubble={kind:'uncertain',hint:'partial_or_asymmetric',fill:.5,core:.5,edge:.5,coverage:.5,imbalance:.8,background:245};
const body={rollNumber:'0001',fileHash:'a'.repeat(64),fileName:'sample.png',batchId:'12345678-1234-1234-1234-123456789abc',observations:[{kind:'uncertain',option:null,verified:true,diagnostics:Array.from({length:4},()=>({...bubble}))}]};
test('diagnostics retained but cannot authorize marks',()=>{const x=parseSheet(body,1);assert.equal(x.observations[0].diagnostics.length,4);assert.equal(x.observations[0].verified,false);assert.equal(grade(['A'],x.observations).finalMarks,null);});
test('reject invalid diagnostic ranges, labels and counts',()=>{for(const patch of [{fill:1.01},{background:256},{hint:'unknown'},{imbalance:-1},{core:NaN}]){const b=structuredClone(body);Object.assign(b.observations[0].diagnostics[0],patch);assert.throws(()=>parseSheet(b,1));}const b=structuredClone(body);b.observations[0].diagnostics.pop();assert.throws(()=>parseSheet(b,1));});
test('legacy observations remain compatible',()=>{const b=structuredClone(body);delete b.observations[0].diagnostics;assert.equal(parseSheet(b,1).observations[0].verified,false);});

test('partial blue ink diagnosis passes upload validation and stays ungraded',async()=>{
 const {analyzeImage}=await import('../frontend/src/services/omrRecognition.js');
 const width=600,height=600,data=new Uint8ClampedArray(width*height*4).fill(255),xs=[100,220,340,460],cy=300;
 for(let i=0;i<xs.length;i++)for(let y=cy-22;y<=cy+22;y++)for(let x=xs[i]-22;x<=xs[i]+22;x++){
  const dx=(x-xs[i])/20,d=Math.hypot(dx,(y-cy)/20);
  const rgb=i===0&&d<=1?(dx<-.2?[20,35,170]:[20,20,20]):d>=.96&&d<=1.04?[20,20,20]:null;
  if(rgb)data.set(rgb,(y*width+x)*4);
 }
 const template={questions:[xs.map(x=>({x:x/width,y:cy/height,r:20/width}))]};
 const o=analyzeImage({width,height,data},template,1)[0];
 assert.equal(o.kind,'uncertain');
 assert.equal(o.bubbles[0].hint,'partial_blue_or_correction');
 const uploaded={...body,observations:[{kind:o.kind,option:null,verified:true,diagnostics:o.bubbles}]};
 const saved=parseSheet(uploaded,1).observations[0];
 assert.equal(saved.diagnostics[0].hint,'partial_blue_or_correction');
 assert.equal(saved.verified,false);
 assert.equal(grade(['A'],[saved]).finalMarks,null);
});

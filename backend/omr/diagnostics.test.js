const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseSheet}=require('./sheetValidation');
const {grade}=require('./grading');
const bubble={kind:'uncertain',hint:'partial_or_asymmetric',fill:.5,core:.5,edge:.5,coverage:.5,imbalance:.8,background:245};
const body={rollNumber:'0001',fileHash:'a'.repeat(64),fileName:'sample.png',batchId:'12345678-1234-1234-1234-123456789abc',observations:[{kind:'uncertain',option:null,verified:true,diagnostics:Array.from({length:4},()=>({...bubble}))}]};
test('diagnostics retained but cannot authorize marks',()=>{const x=parseSheet(body,1);assert.equal(x.observations[0].diagnostics.length,4);assert.equal(x.observations[0].verified,false);assert.equal(grade(['A'],x.observations).finalMarks,null);});
test('reject invalid diagnostic ranges, labels and counts',()=>{for(const patch of [{fill:1.01},{background:256},{hint:'unknown'},{imbalance:-1},{core:NaN}]){const b=structuredClone(body);Object.assign(b.observations[0].diagnostics[0],patch);assert.throws(()=>parseSheet(b,1));}const b=structuredClone(body);b.observations[0].diagnostics.pop();assert.throws(()=>parseSheet(b,1));});
test('legacy observations remain compatible',()=>{const b=structuredClone(body);delete b.observations[0].diagnostics;assert.equal(parseSheet(b,1).observations[0].verified,false);});

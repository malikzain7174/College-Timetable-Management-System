const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseSheet}=require('./sheetValidation');
const valid={rollNumber:'0026112',fileHash:'a'.repeat(64),fileName:'sheet.png',batchId:'12345678-1234-1234-1234-123456789abc',observations:[{kind:'solid',option:'A',verified:true}]};
test('preserves leading zeroes and rejects client verification claims',()=>{const x=parseSheet(valid,1);assert.equal(x.rollNumber,'0026112');assert.equal(x.observations[0].verified,false);});
test('invalid observations and metadata rejected',()=>{for(const patch of [{rollNumber:''},{fileHash:'x'},{observations:[]},{observations:[{kind:'solid',option:'E'}]},{observations:[{kind:'blank',option:'A'}]}])assert.throws(()=>parseSheet({...valid,...patch},1));});

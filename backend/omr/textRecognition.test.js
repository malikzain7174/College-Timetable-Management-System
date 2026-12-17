const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseDigits,agreeCandidates,validateCrop}=require('./textRecognition');
test('preserves leading zeros and requires confirmation',()=>assert.deepEqual(parseDigits('0012345',7),{candidate:'0012345',complete:true,requiresConfirmation:true}));
test('rejects ambiguous and incomplete recognition',()=>{assert.equal(parseDigits('001 002',3).complete,false);assert.equal(parseDigits('12',3).complete,false);});
test('handwritten candidates must agree across passes',()=>{assert.equal(agreeCandidates(['001','001','001'],3).candidate,'001');for(const r of [['001','002','001'],['001','','001'],['001']])assert.equal(agreeCandidates(r,3).complete,false);});
test('crop validation rejects malformed or oversized headers',()=>{assert.throws(()=>validateCrop(Buffer.alloc(33)));const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(13,8);b.write('IHDR',12);b.writeUInt32BE(99999,16);b.writeUInt32BE(50,20);assert.throws(()=>validateCrop(b));});

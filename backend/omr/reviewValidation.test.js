const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseReview}=require('./reviewValidation');
const {grade}=require('./grading');
test('confirmed violations receive zero; uncertain blocks finalization',()=>{
 const kinds=['partial','tick','cross','hollow','multiple','correction','erasure','blank','uncertain'];
 const {decisions}=parseReview({revision:0,decisions:[{kind:'solid',option:'A'},...kinds.map(kind=>({kind,option:null}))]},10);
 const r=grade(Array(10).fill('A'),decisions);
 assert.deepEqual(r.counts,{correct:1,wrong:0,invalid:7,blank:1,review:1});assert.equal(r.finalMarks,null);
});
test('reject malformed classifications and stale revision format',()=>{
 assert.throws(()=>parseReview({revision:-1,decisions:[]},0));
 assert.throws(()=>parseReview({revision:0,decisions:[{kind:'solid',option:'E'}]},1));
});

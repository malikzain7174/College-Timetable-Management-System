const {test}=require('node:test');
const assert=require('node:assert/strict');
const {grade}=require('./grading');
test('strict marking separates correct, wrong, invalid and blank',()=>{
 const result=grade(['A','B','C','D','A','B','C','D','A'],[
 {kind:'solid',option:'A',verified:true},{kind:'solid',option:'A',verified:true},
 ...['partial','tick','cross','hollow','multiple','correction','blank'].map(kind=>({kind,verified:true}))
 ],{marksPerCorrect:0.5});
 assert.deepEqual(result.counts,{correct:1,wrong:1,invalid:6,blank:1,review:0});
 assert.equal(result.finalMarks,0.5);
});
test('uncertain observations block final results',()=>{
 const result=grade(['A'],[{kind:'solid',option:'A',verified:false}]);
 assert.equal(result.finalMarks,null);assert.equal(result.requiresReview,true);
});
test('reject invalid input',()=>{
 assert.throws(()=>grade(['E'],[]));
 assert.throws(()=>grade(['A'],[]));
 assert.throws(()=>grade(['A'],[{}],{marksPerCorrect:0}));
});
test('confirmed correction gets zero even if option matches',()=>{
 assert.equal(grade(['A'],[{kind:'correction',option:'A',verified:true}]).finalMarks,0);
});

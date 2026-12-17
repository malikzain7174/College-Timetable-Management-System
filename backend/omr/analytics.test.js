const {test}=require('node:test');
const assert=require('node:assert/strict');
const {analyze}=require('./analytics');
const exam={Answers:'AB',QuestionCount:2,MarksPerCorrect:0.5,Revision:1};
const solid=option=>({kind:'solid',option,verified:true});
test('unresolved answers are excluded from question accuracy and incomplete sheets from averages',()=>{
 const a=analyze(exam,[{KeyRevision:1,Observations:[solid('A'),{kind:'tick',verified:true}]},{KeyRevision:1,Observations:[solid('B'),{kind:'uncertain',verified:false}]}]);
 assert.equal(a.verified,1);assert.equal(a.pending,1);assert.equal(a.averagePercentage,50);
 assert.equal(a.questions[0].correctPercentage,50);assert.equal(a.questions[1].correctPercentage,0);assert.equal(a.questions[1].review,1);assert.equal(a.violations.tick,1);
});
test('empty and stale-key results do not generate misleading averages',()=>{
 assert.equal(analyze(exam,[]).averagePercentage,null);
 const a=analyze(exam,[{KeyRevision:0,Observations:[solid('A'),solid('B')]}]);
 assert.equal(a.pending,1);assert.equal(a.questions[0].correctPercentage,null);assert.equal(a.highestPercentage,null);
});

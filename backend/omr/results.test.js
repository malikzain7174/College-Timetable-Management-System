const {test}=require('node:test');
const assert=require('node:assert/strict');
const {compile}=require('./results');
const exam={ExamId:1,Title:'Synthetic exam',Answers:'AB',QuestionCount:2,MarksPerCorrect:'0.500',Revision:1};
const sheet=(id,roll,answers,verified=true)=>({SheetId:id,RollNumber:roll,ReviewRevision:1,KeyRevision:1,ReviewedObservations:answers.map(option=>({kind:'solid',option,verified}))});
test('equal scores share competition rank and leading zeros survive',()=>{
 const {snapshot,digest}=compile(exam,[sheet(1,'001',['A','B']),sheet(2,'002',['A','B']),sheet(3,'003',['A','A'])]);
 assert.deepEqual(snapshot.rows.map(r=>r.rank),[1,1,3]);
 assert.equal(snapshot.rows[0].rollNumber,'001');
 assert.equal(snapshot.rows[0].marks,1);
 assert.equal(digest.length,64);
});
test('pending review or mismatched key suppresses all ranks',()=>{
 const stale={...sheet(3,'003',['A','B']),KeyRevision:0};
 const {snapshot}=compile(exam,[sheet(1,'001',['A','B']),sheet(2,'002',['A','B'],false),stale]);
 assert.equal(snapshot.pending,2);
 assert.ok(snapshot.rows.every(r=>r.rank===null));
});
test('result digest changes when review revision changes',()=>{
 const s=sheet(1,'001',['A','B']);
 assert.notEqual(compile(exam,[s]).digest,compile(exam,[{...s,ReviewRevision:2}]).digest);
});

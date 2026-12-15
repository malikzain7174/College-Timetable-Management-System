const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseExam,parseKey}=require('./examValidation');
const valid={sectionSubjectId:1,title:' HSSC-I ',examDate:'2026-12-15',questionCount:80,marksPerCorrect:0.5};
test('accepts configurable exam and normalizes title',()=>assert.deepEqual(parseExam(valid),{...valid,title:'HSSC-I'}));
test('rejects malformed dates and scoring schemes',()=>{
 for(const patch of [{examDate:'2026-02-30'},{questionCount:301},{marksPerCorrect:0},{marksPerCorrect:0.0001},{sectionSubjectId:0}])assert.throws(()=>parseExam({...valid,...patch}));
});
test('key accepts ordered letters and separators',()=>assert.equal(parseKey('a, B c D',4),'ABCD'));
test('key rejects invalid symbols and wrong count',()=>{
 for(const key of ['ABCDE','AB','A1CD',''])assert.throws(()=>parseKey(key,4));
});

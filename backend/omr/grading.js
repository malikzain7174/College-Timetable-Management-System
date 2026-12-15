'use strict';
// Pure grading engine. Inputs are verified recognition observations, not raw images.
const violations = new Set(['partial','tick','cross','hollow','multiple','correction','erasure']);
function grade(key, observations, { marksPerCorrect = 1 } = {}) {
  if (!Array.isArray(key) || !key.length || !key.every(a => /^[A-D]$/.test(a))) throw new Error('Invalid answer key');
  if (!Number.isFinite(marksPerCorrect) || marksPerCorrect <= 0) throw new Error('Invalid marking scheme');
  if (!Array.isArray(observations) || observations.length !== key.length) throw new Error('Observation count must match answer key');
  const counts = { correct:0, wrong:0, invalid:0, blank:0, review:0 };
  const questions = key.map((expected,i) => {
    const o = observations[i];
    let status = 'review';
    if (o && o.verified === true) {
      if (violations.has(o.kind)) status = 'invalid';
      else if (o.kind === 'blank') status = 'blank';
      else if (o.kind === 'solid' && /^[A-D]$/.test(o.option)) status = o.option === expected ? 'correct' : 'wrong';
    }
    counts[status]++;
    return { question:i+1, expected, detected:o?.option ?? null, reason:o?.kind ?? 'missing', status, marks:status==='review'?null:status==='correct'?marksPerCorrect:0 };
  });
  return { counts, questions, provisionalMarks:counts.correct*marksPerCorrect, totalMarks:key.length*marksPerCorrect, finalMarks:counts.review?null:counts.correct*marksPerCorrect, percentage:counts.review?null:100*counts.correct/key.length, requiresReview:counts.review>0 };
}
module.exports = { grade };

import assert from 'node:assert/strict';
import {fsrs,createEmptyCard,Rating} from 'ts-fsrs';
import {scheduleReview,schedulerVersion} from '../server/fsrs.js';
const upstream=fsrs({request_retention:0.9,maximum_interval:36500,enable_fuzz:false,enable_short_term:true,learning_steps:['1m','10m'],relearning_steps:['10m']});
const now=new Date('2026-01-01T10:00:00Z');
const json=x=>JSON.parse(JSON.stringify(x));
for(const rating of [1,2,3,4]){
 const result=scheduleReview(null,rating,now);
 assert.deepEqual({card:result.card,log:result.log},json(upstream.next(createEmptyCard(now),now,rating)));
 assert.equal(result.algorithm,schedulerVersion);
 assert.equal(result.card.reps,1);
 assert.ok(new Date(result.card.due)>now);
}
let current=scheduleReview(null,Rating.Good,now);
for(const grade of [3,4,1,2,3,4]){
 const nextTime=new Date(current.card.due);
 const old=json(current.card);
 const expected=upstream.next({...old,due:new Date(old.due),last_review:new Date(old.last_review)},nextTime,grade);
 const result=scheduleReview(old,grade,nextTime);
 assert.deepEqual(result.card,json(expected.card));
 assert.deepEqual(result.log,json(expected.log));
 assert.deepEqual(old,current.card);
 assert.equal(result.card.reps,old.reps+1);
 current=result;
}
for(const grade of [0,5,'3',null])assert.throws(()=>scheduleReview(null,grade,now));
assert.throws(()=>scheduleReview(null,3,'invalid'));
assert.throws(()=>scheduleReview({...current.card,stability:-1},3,new Date(current.card.due)));
assert.throws(()=>scheduleReview(current.card,3,now));
console.log('Real FSRS QA PASS: all ratings and six sequential reviews match upstream, serialization, invalid input.');

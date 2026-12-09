// Real FSRS-6 via the pinned official ts-fsrs v5 package, compatible with Node 22.
// See docs/licenses/ts-fsrs-5.4.2-MIT.txt. No browser-supplied scheduler state.
import {createEmptyCard,fsrs,Rating} from 'ts-fsrs';
export const schedulerVersion='ts-fsrs@5.4.2/FSRS-6';
const scheduler=fsrs({request_retention:0.9,maximum_interval:36500,enable_fuzz:false,enable_short_term:true,learning_steps:['1m','10m'],relearning_steps:['10m']});
export const validRating=rating=>[Rating.Again,Rating.Hard,Rating.Good,Rating.Easy].includes(rating);
const date=value=>{const parsed=new Date(value);if(!Number.isFinite(parsed.valueOf()))throw new TypeError('Invalid review date');return parsed;};
export function scheduleReview(previous,rating,now=new Date()){
 if(!validRating(rating))throw new TypeError('Invalid review rating');
 const time=date(now);
 const card=previous==null?createEmptyCard(time):{
  ...previous,due:date(previous.due),last_review:previous.last_review==null?undefined:date(previous.last_review)
 };
 if(previous!=null){
  for(const field of ['stability','difficulty','elapsed_days','scheduled_days','learning_steps','reps','lapses','state']){
   if(!Number.isFinite(card[field])||card[field]<0)throw new TypeError('Invalid stored FSRS card');
  }
  if(![0,1,2,3].includes(card.state)||card.difficulty>10||card.last_review&&card.last_review>time)throw new TypeError('Invalid stored FSRS state');
 }
 const {card:next,log}=scheduler.next(card,time,rating);
 if(!(next.due instanceof Date)||next.due<=time||!Number.isFinite(next.stability)||!Number.isFinite(next.difficulty))throw new Error('Invalid scheduler output');
 return JSON.parse(JSON.stringify({card:next,log,algorithm:schedulerVersion}));
}

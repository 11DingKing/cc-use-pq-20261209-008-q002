import { measurement } from '../evidence/measure.js';

export function openWork(data) {
  const result={drafts:0,reviews:0,approved:0,issued:0,missing:0,stale:0,attention:[]};
  for(const statement of Object.values(data.statements)) {
    const facts=measurement(data,statement.selection);
    const last=statement.published.at(-1);
    if(statement.state==='draft') result.drafts++;
    if(statement.state==='review') result.reviews++;
    if(statement.state==='approved') result.approved++;
    if(statement.state==='published') result.issued++;
    if(!facts.ready) {
      result.missing++;
      result.attention.push({id:statement.id,reason:'采集不完整',at:statement.history.at(-1).at});
    }
    const snapshot=statement.review?.fingerprint;
    if(snapshot&&snapshot!==facts.fingerprint) {
      result.stale++;
      result.attention.push({id:statement.id,reason:'送审材料已经变化',at:statement.history.at(-1).at});
    }
    if(last&&measurement(data,last.numbers.selection).fingerprint!==last.fingerprint) {
      result.attention.push({id:statement.id,release:last.release,
        reason:'公开材料需复核',at:last.at});
    }
  }
  result.attention.sort((a,b)=>a.id.localeCompare(b.id)||a.reason.localeCompare(b.reason));
  return result;
}

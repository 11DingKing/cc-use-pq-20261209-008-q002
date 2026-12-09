import { empty } from './store.js';
import { submitSource } from '../evidence/source.js';
import { createStatement, propose, examine, issue } from './workflow.js';
import { measurement } from '../evidence/measure.js';

export function makeExample() {
  const state=empty();
  const at='2026-12-09T06:00:00.000Z';
  const rows=[
    ['EAST','reuse','2026-10',6,20], ['NORTH','reuse','2026-10',64,80],
    ['EAST','reuse','2026-11',8,20], ['NORTH','reuse','2026-11',68,80],
    ['WEST','reuse','2026-11',15,20], ['EAST','resolved','2026-11',17,20],
    ['NORTH','resolved','2026-11',30,40], ['EAST','inspected','2026-11',0,0],
    ['NORTH','inspected','2026-11',9,10],
  ];
  for(const [site,metric,period,numerator,denominator] of rows) {
    submitSource(state,{site,metric,period,numerator,denominator,revision:1,
      document:site+'-'+metric.toUpperCase()+'-'+period,summary:'合成台账，已核单位'},'LIN',at);
  }
  const claim=createStatement(state,{
    id:'RECYCLE',metric:'reuse',period:'2026-11',baseline:'2026-10',scope:['EAST','NORTH'],
    title:'两处网点的包装回收表现',copy:'东岸和北区参与本次合成样本汇总，其他站点不在本次声明范围。',
  },'YAN',at);
  const facts=measurement(state,claim.selection);
  const fingerprint=facts.fingerprint;
  propose(state,claim,{expected:claim.version,fingerprint,note:'核对两期同范围'},'YAN',at);
  examine(state,claim,{expected:claim.version,fingerprint,verdict:'approve',note:'复核样本范围'},'ZHOU',at);
  issue(state,claim,{expected:claim.version,fingerprint,note:'示例首版'},'LU',at);
  createStatement(state,{
    id:'RESPONSE',metric:'resolved',period:'2026-11',scope:['EAST','NORTH'],
    title:'服务工单按期答复',copy:'统计东岸和北区在十一月到期的服务工单。',
  },'YAN',at);
  createStatement(state,{
    id:'TRIAL',metric:'inspected',period:'2026-11',scope:['EAST','NORTH','WEST'],
    title:'试点验收质量',copy:'西城采集还在等待送交。',
  },'YAN',at);
  return state;
}

import { createHash } from 'node:crypto';
import { itemOf, metrics, month, scopeIds, verify, sites } from './contract.js';
import { activeSource } from './source.js';

export function normalizeSelection(input) {
  const metric=input.metric;
  itemOf(metrics,metric,'指标');
  const period=month(input.period);
  const baseline=input.baseline ? month(input.baseline) : null;
  verify(!baseline||baseline<period,'baseline','比较月份必须早于报告月份');
  const scope=scopeIds(input.scope);
  return { metric,period,baseline,scope };
}

function population(data,selection,period) {
  const rows=selection.scope.map(site=>{
    const source=activeSource(data,site,selection.metric,period);
    return { site,title:sites[site],source,status:source ? source.denominator ? 'included' : 'empty' : 'missing' };
  });
  const missing=rows.filter(row=>row.status==='missing').map(row=>row.site);
  const empty=rows.filter(row=>row.status==='empty').map(row=>row.site);
  const numerator=rows.reduce((sum,row)=>sum+(row.source?.numerator??0),0);
  const denominator=rows.reduce((sum,row)=>sum+(row.source?.denominator??0),0);
  const ready=missing.length===0 && denominator>0;
  return {
    period,rows,missing,empty,numerator,denominator,
    ready,perMille:ready ? divide(numerator*1000,denominator) : null,
  };
}

export function divide(numerator,denominator) {
  const sign=Math.sign(numerator);
  const absolute=Math.abs(numerator);
  return sign*Math.floor((absolute*2+denominator)/(denominator*2));
}

function revisionRefs(population) {
  return population.rows.map(({ site,source })=>[site, population.period, source?.revision??0, source?.document??null]);
}

export function measurement(data,input) {
  const selection=normalizeSelection(input);
  const current=population(data,selection,selection.period);
  const former=selection.baseline ? population(data,selection,selection.baseline) : null;
  const ready=current.ready && (!former||former.ready);
  const exactChange=ready && former ? divide(
    (current.numerator*former.denominator-former.numerator*current.denominator)*1000,
    current.denominator*former.denominator) : null;
  const references=[...revisionRefs(current),...(former ? revisionRefs(former) : [])];
  const fingerprint=createHash('sha256').update(JSON.stringify([selection,references])).digest('hex');
  return { selection,metric:metrics[selection.metric],current,former,ready,exactChange,references,fingerprint };
}

export function publicNumbers(facts) {
  const reduce=block=>block && ({
    period:block.period,numerator:block.numerator,denominator:block.denominator,
    perMille:block.perMille,empty:block.empty,
  });
  return {
    selection:facts.selection, metric:facts.metric, current:reduce(facts.current),
    former:reduce(facts.former), exactChange:facts.exactChange,
    references:facts.references.map(([site,period,revision,document])=>({ site,period,revision,document })),
  };
}

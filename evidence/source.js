import { content, integer, key, month, itemOf, sites, metrics, verify } from './contract.js';

export const identity=(site,metric,period)=>[site,metric,period].join('/');

export function normalize(input) {
  const site=input.site, metric=input.metric;
  itemOf(sites,site,'网点');
  const measure=itemOf(metrics,metric,'指标');
  const period=month(input.period);
  const denominator=integer(input.denominator,measure.total,0,500000);
  const numerator=integer(input.numerator,measure.part,0,denominator);
  return {
    site,metric,period,denominator,numerator,revision:integer(input.revision,'采集版本',1,5000),
    document:key(input.document,'来源文件'), summary:content(input.summary,'采集说明',350),
  };
}

export function submitSource(data,input,actor,at) {
  const entry=normalize(input);
  const id=identity(entry.site,entry.metric,entry.period);
  const history=data.sources[id] ?? [];
  const same=history.find(row=>row.revision===entry.revision);
  if (same) {
    const { at:captured,actor:editor,...saved }=same;
    verify(JSON.stringify(entry)===JSON.stringify(saved),'source-conflict','该来源版本已经登记了不同事实',409);
    return { source:same,current:history.at(-1).revision,outcome:'duplicate' };
  }
  const documented=Object.entries(data.sources).find(([other,rows])=>
    other!==id && rows.some(row=>row.document===entry.document));
  verify(!documented,'document-conflict','该文件号已用于另一网点、指标或月份',409);
  const source={...entry,actor,at};
  history.push(source);
  history.sort((a,b)=>a.revision-b.revision);
  data.sources[id]=history;
  const current=history.at(-1).revision;
  return { source,current,outcome:current===source.revision?'current':'late' };
}

export function activeSource(data,site,metric,period) {
  return data.sources[identity(site,metric,period)]?.at(-1) ?? null;
}

export function sourceHistory(data,site,metric,period) {
  itemOf(sites,site,'网点');
  itemOf(metrics,metric,'指标');
  month(period);
  return (data.sources[identity(site,metric,period)] ?? []).slice().reverse();
}

export function sourceList(data,{ site,metric,period }={}) {
  if (site) itemOf(sites,site,'网点');
  if (metric) itemOf(metrics,metric,'指标');
  if (period) month(period);
  return Object.values(data.sources).map(rows=>({ ...rows.at(-1),versions:rows.length }))
    .filter(row=>(!site||row.site===site)&&(!metric||row.metric===metric)&&(!period||row.period===period))
    .sort((a,b)=>b.period.localeCompare(a.period)||a.metric.localeCompare(b.metric)||a.site.localeCompare(b.site));
}

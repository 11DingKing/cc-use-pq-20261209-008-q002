import { metrics, sites, month, itemOf, scopeIds, integer, verify } from './contract.js';
import { activeSource } from './source.js';

export function collectionBoard(data,input) {
  const period=month(input.period);
  const scope=scopeIds(input.scope??Object.keys(sites));
  const measureCodes=input.metric?[input.metric]:Object.keys(metrics);
  const rows=[];
  const totals={expected:0,received:0,empty:0,missing:0};
  for(const metric of measureCodes) {
    const definition=itemOf(metrics,metric,'指标');
    const cells=scope.map(site=>{
      const source=activeSource(data,site,metric,period);
      const state=!source?'missing':source.denominator===0?'empty':'included';
      totals.expected++;
      if(source) totals.received++;
      if(state==='empty') totals.empty++;
      if(state==='missing') totals.missing++;
      return {site,title:sites[site],state,source};
    });
    rows.push({metric,title:definition.title,cells,
      complete:cells.every(cell=>cell.state!=='missing'),
      usable:cells.some(cell=>cell.state==='included')});
  }
  return {period,scope,rows,totals};
}

export function revisionImpact(data,site,metric,period,revision) {
  itemOf(sites,site,'网点');
  itemOf(metrics,metric,'指标');
  month(period);
  integer(revision,'采集版次',1,5000);
  const current=activeSource(data,site,metric,period);
  const original=data.sources[[site,metric,period].join('/')]?.find(row=>row.revision===revision);
  verify(original,'missing-source','无对应采集版次',404);
  const matches=references=>references.some(ref=>ref.site===site&&ref.period===period&&ref.revision===revision);
  const drafts=[];
  const published=[];
  for(const statement of Object.values(data.statements)) {
    const selection=statement.selection;
    if(selection.metric===metric&&selection.scope.includes(site)&&[selection.period,selection.baseline].includes(period)) {
      drafts.push({id:statement.id,title:statement.title,state:statement.state,
        reviewed:statement.baselinePacket?matches(statement.baselinePacket.references):false});
    }
    for(const packet of statement.published) {
      if(packet.numbers.selection.metric===metric&&matches(packet.numbers.references)) {
        published.push({id:packet.id,release:packet.release,title:packet.title,
          latest:statement.published.at(-1).release===packet.release});
      }
    }
  }
  return {site,metric,period,revision,current:current?.revision??null,drafts,published};
}

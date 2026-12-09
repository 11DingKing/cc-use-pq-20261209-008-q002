import { i as input, s as select, e as el, p as panel, b as button, f as field, r as read, a as pairs, t as table, c as status } from './dom-fb769e5b.js';

function matrix(data) {
  const names=data.scope;
  return table(['指标',...names,'覆盖'],data.rows.map(row=>[
    row.title,...names.map(site=>{
      const cell=row.cells.find(item=>item.site===site);
      return el('div',{},status(cell.state),cell.source?el('p',{},cell.source.numerator+' / '+cell.source.denominator):null);
    }),row.complete?row.usable?'齐备':'无样本':'缺项',
  ]));
}

async function render(context) {
  const period=input('采集月份',{type:'month',value:'2026-11'});
  const metric=select('采集指标',[['','全部'],...Object.entries(context.catalog.metrics).map(([key,value])=>[key,value.title])]);
  const result=el('div',{}),output=el('p',{role:'status'});
  let visit=0;
  async function refresh() {
    const request=++visit;
    output.textContent='读取中';
    try {
      const query=new URLSearchParams({period:period.value,metric:metric.value});
      const data=await read('/api/collection?'+query);
      if(!context.active()||request!==visit) return;
      query.set('download','1');
      result.replaceChildren(el('a',{href:'/api/collection?'+query},'下载采集进度'),pairs([['计划采集',data.totals.expected],['已提交',data.totals.received],
        ['零样本',data.totals.empty],['尚缺',data.totals.missing]]),matrix(data));
      output.textContent='';
    } catch(error) {if(context.active()&&request===visit) output.textContent=error.message;}
  }
  context.root.replaceChildren(panel('本月采集覆盖',field('采集月份',period),field('指标',metric),
    button('查询进度',refresh),output,result));
  await refresh();
}

export { render };

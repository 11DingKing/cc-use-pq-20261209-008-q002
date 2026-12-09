import { e as el, m as rate } from './dom-319062c5.js';

function renderChart(facts,disclosure,output) {
  const blocks=[facts.current,facts.former].filter(Boolean);
  const chart=el('div',{class:'chart'});
  for(const row of facts.selection.scope) {
    const bars=blocks.map(block=>{
      const record=block.rows.find(item=>item.site===row);
      const exact=record.source&&!(record.source.denominator>0&&record.source.denominator<disclosure?.threshold);
      const value=exact&&record.source?.denominator
        ?Math.round(record.source.numerator*1000/record.source.denominator):null;
      return el('div',{class:'chart-row'},el('span',{},block.period),
        el('progress',{value:value??0,max:1000,'aria-label':row+' '+block.period}),
        el('span',{},value===null?(record.source?'仅供内部核查':'无有效样本'):rate(value)));
    });
    chart.append(el('section',{},el('h4',{},row),bars));
  }
  output.replaceChildren(chart);
}

export { renderChart };

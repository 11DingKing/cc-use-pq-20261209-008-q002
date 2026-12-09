import { e as el, d as rate } from './dom-fb769e5b.js';

function renderChart(facts,output) {
  const blocks=[facts.current,facts.former].filter(Boolean);
  const chart=el('div',{class:'chart'});
  for(const row of facts.selection.scope) {
    const bars=blocks.map(block=>{
      const record=block.rows.find(item=>item.site===row);
      const value=record.source?.denominator?Math.round(record.source.numerator*1000/record.source.denominator):null;
      return el('div',{class:'chart-row'},el('span',{},block.period),
        el('progress',{value:value??0,max:1000,'aria-label':row+' '+block.period}),
        el('span',{},value===null?'无有效样本':rate(value)));
    });
    chart.append(el('section',{},el('h4',{},row),bars));
  }
  output.replaceChildren(chart);
}

export { renderChart };

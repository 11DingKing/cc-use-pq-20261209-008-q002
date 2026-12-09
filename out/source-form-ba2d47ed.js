import { r as read, s as select, i as input, g as text, h as feedback, e as el, b as button, p as panel, j as commit, f as field, t as table } from './dom-fb769e5b.js';

const choice=object=>Object.entries(object).map(([key,value])=>[key,value.title??value]);
async function render(context) {
  let all=await read('/api/sources');
  if(!context.active()) return;
  const site=select('网点',choice(context.catalog.sites),'EAST');
  const metric=select('指标',choice(context.catalog.metrics),'reuse');
  const period=input('统计月',{type:'month',value:'2026-11'});
  const revision=input('来源版本',{type:'number',min:1});
  const documentId=input('文件号',{maxlength:48});
  const numerator=input('分子',{type:'number',min:0});
  const denominator=input('分母',{type:'number',min:0});
  const summary=text('采集说明');
  const output=feedback();
  const detail=el('div',{});
  function load() {
    const current=all.find(row=>row.site===site.value&&row.metric===metric.value&&row.period===period.value);
    revision.value=(current?.revision??0)+1;
    documentId.value=current?.document??site.value+'-'+metric.value.toUpperCase()+'-'+period.value;
    numerator.value=current?.numerator??'';
    denominator.value=current?.denominator??'';
    summary.value=current?.summary??'';
  }
  for(const item of [site,metric,period]) item.addEventListener('change',load);
  load();
  function currentRows() {
    const visible=all.filter(row=>row.site===site.value&&row.metric===metric.value&&row.period===period.value);
    detail.replaceChildren(table(['网点','月份','文件','版本','数值'],visible.map(row=>[
      row.site,row.period,row.document,row.revision,row.numerator+' / '+row.denominator,
    ])));
  }
  for(const item of [site,metric,period]) item.addEventListener('change',currentRows);
  currentRows();
  const history=el('div',{});
  const impact=el('div',{});
  const historyButton=button('查采集历史',async()=>{
    try{
      const query=new URLSearchParams({site:site.value,metric:metric.value,period:period.value,history:'1'});
      const rows=await read('/api/sources?'+query);
      if(context.active()) history.replaceChildren(table(['版本','文件','分子','分母','说明'],rows.map(row=>[
        row.revision,row.document,row.numerator,row.denominator,row.summary,
      ])));
    } catch(error){history.textContent=error.message;}
  });
  const impactButton=button('查该版引用',async()=>{
    try {
      const query=new URLSearchParams({site:site.value,metric:metric.value,period:period.value,revision:revision.value});
      const report=await read('/api/impact?'+query);
      if(!context.active()) return;
      impact.replaceChildren(panel('采集版本 '+report.revision,
        table(['内部声明','状态','送审使用'],report.drafts.map(row=>[
          button(row.id,()=>context.open('review',row.id)),row.state,row.reviewed?'是':'否',
        ])),table(['公开声明','刊发','是否最新'],report.published.map(row=>[
          el('a',{href:'/public/'+row.id+'/'+row.release},row.title),row.release,row.latest?'是':'否',
        ]))));
    } catch(error) {impact.textContent=error.message;}
  });
  function numeric(control){return control.value===''?null:Number(control.value);}
  context.root.replaceChildren(panel('采集收录',
    field('网点',site),field('指标',metric),field('统计月',period),detail,historyButton,history,
    field('来源版本',revision),impactButton,impact,field('文件号',documentId),field('分子',numerator),field('分母',denominator),field('采集说明',summary),
    commit('收录此版',output,()=>['/api/sources',{actor:'LIN',site:site.value,metric:metric.value,period:period.value,
      revision:numeric(revision),document:documentId.value, numerator:numeric(numerator),denominator:numeric(denominator),
      summary:summary.value}],async result=>{
      if(!context.active()) return;
      all=await read('/api/sources');
      if(!context.active()) return;
      currentRows();
      output.textContent='已收录 · 当前版 '+result.current;
    }),output));
}

export { render };

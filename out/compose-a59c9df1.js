import { i as input, g as text, s as select, e as el, h as feedback, b as button, p as panel, j as commit, f as field, k as preview, d as rate, t as table } from './dom-fb769e5b.js';

function composeForm(context,statement=null) {
  const selection=statement?.selection??{};
  const id=input('声明号',{value:statement?.id??'',disabled:Boolean(statement),maxlength:48});
  const title=input('标题',{value:statement?.title??'',maxlength:84});
  const copy=text('业务说明',statement?.copy??'');
  const metric=select('指标',Object.entries(context.catalog.metrics).map(([code,item])=>[code,item.title]),selection.metric);
  const period=input('报告月',{type:'month',value:selection.period??'2026-11'});
  const baseline=input('比较月',{type:'month',value:selection.baseline??''});
  const scope=Object.entries(context.catalog.sites).map(([code,label])=>({
    code, label,control:el('input',{type:'checkbox',checked:(selection.scope??['EAST','NORTH']).includes(code)}),
  }));
  const value=()=>({id:id.value,title:title.value,copy:copy.value,metric:metric.value,period:period.value,
    baseline:baseline.value||null,scope:scope.filter(item=>item.control.checked).map(item=>item.code)});
  const result=el('div',{});
  const output=feedback();
  const check=button('预览统计',async()=>{
    try{
      const facts=await preview('/api/measure',value());
      if(!context.active()) return;
      result.replaceChildren(el('p',{},facts.ready?'材料齐备 · '+rate(facts.current.perMille):'尚缺资料或没有有效样本'),
        table(['网点','月份','文件','版本'],facts.references.map(row=>[row[0],row[1],row[3]??'—',row[2]])));
    } catch(error){result.textContent=error.message;}
  });
  return panel(statement?'修改草稿':'新建声明',field('声明号',id),field('标题',title),field('业务说明',copy),
    field('指标',metric),field('报告月',period),field('比较月（可空）',baseline),
    el('fieldset',{},el('legend',{},'共同比较网点'),scope.map(item=>el('label',{class:'check'},item.control,item.label))),
    check,result,commit(statement?'保存修改':'写入草稿',output,()=>[
      statement?'/api/work/'+statement.id+'/edit':'/api/work',
      {actor:'YAN',...value(),...(statement?{expected:statement.version}:{})},
    ],res=>context.active()&&context.open('review',res.statement.id)),output);
}
function render(context) {context.root.replaceChildren(composeForm(context));}

export { composeForm, render };

import { i as input, h as text, s as select, e as el, j as feedback, b as button, p as panel, k as commit, f as field, l as preview, t as table, d as figure } from './dom-319062c5.js';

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
  const check=button('预览统计与披露',async()=>{
    try{
      const review=await preview('/api/measure',value());
      if(!context.active()) return;
      const {facts,disclosure}=review;
      result.replaceChildren(el('p',{},facts.ready?'材料齐备':'尚缺资料或没有有效样本'),
        panel('公开披露核校',
          el('p',{class:'status '+(disclosure.exact?'included':'empty')},disclosure.exact
            ?'可公开精确值':'区间摘要 · 精确值仅供内部核查'),
          el('p',{},disclosure.notice),
          table(['范围','公开结果','内部明细'],[
            ['当期',figure(disclosure.current),facts.ready?facts.current.numerator+' / '+facts.current.denominator+'（内部）':'—'],
            ['上期',figure(disclosure.former),facts.ready&&facts.former?facts.former.numerator+' / '+facts.former.denominator+'（内部）':'—'],
          ]),
          disclosure.restricted.length?el('p',{},'样本少于 10 的网点：'+
            disclosure.restricted.map(row=>row.title??row.site).join('、')+'（仅供内部核查）'):null,
          disclosure.exposures.length?el('p',{class:'warning'},'与已公开精确范围相减可推算出小样本：'+
            disclosure.exposures.map(row=>row.scope.join('、')).join('；')):null),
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

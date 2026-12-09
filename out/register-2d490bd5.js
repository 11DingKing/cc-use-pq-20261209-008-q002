import { i as input, s as select, e as el, p as panel, b as button, f as field, r as read, d as figure, c as status, t as table } from './dom-319062c5.js';

async function render(context) {
  const since=input('起始月份',{type:'month'});
  const until=input('结束月份',{type:'month'});
  const metric=select('刊发指标',[['','全部'],...Object.entries(context.catalog.metrics).map(([key,value])=>[key,value.title])]);
  const result=el('div',{}),message=el('p',{role:'status'});
  let run=0;
  async function search() {
    const generation=++run;
    const query=new URLSearchParams({since:since.value,until:until.value,metric:metric.value});
    message.textContent='读取刊发记录';
    try {
      const book=await read('/api/register?'+query);
      if(!context.active()||generation!==run) return;
      const rows=book.entries.map(row=>[el('a',{href:'/public/'+row.id+'/'+row.release},row.title),
        row.period,row.release,row.scope.join('、'),
        row.disclosure.exact?row.numerator+' / '+row.denominator:'区间摘要',
        figure(row.disclosure.current),status(row.status)]);
      query.set('download','1');
      result.replaceChildren(el('p',{},book.entries.length+' 份公开声明'),
        el('a',{href:'/api/register?'+query},'下载当前清单'),table(['声明','报告月','刊发号','范围','样本','比率','状态'],rows));
      message.textContent='';
    } catch(error){if(context.active()&&generation===run)message.textContent=error.message;}
  }
  context.root.replaceChildren(panel('公开刊发清单',field('起始月份',since),field('结束月份',until),
    field('指标',metric),button('查询刊发',search),message,result));
  await search();
}

export { render };

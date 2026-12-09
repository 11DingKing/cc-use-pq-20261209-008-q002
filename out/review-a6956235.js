import { r as read, e as el, b as button, p as panel, c as status, a as pairs, d as figure, g as rangeText, t as table, m as rate, h as text, j as feedback, s as select, f as field, k as commit } from './dom-319062c5.js';

function factsTable(block) {
  return table(['网点','纳入','分子','分母','来源版'],block.rows.map(row=>[
    row.title,status(row.status),row.source?.numerator??'—',row.source?.denominator??'—',row.source?.revision??'—',
  ]));
}
function factsPanel(facts,disclosure) {
  return panel('当前统计证据',pairs([
    ['指标',facts.metric.title],['报告月',facts.current.period],['当期统计',figure(disclosure.current)],
    ['比较月',facts.former?.period??'—'],['上期统计',figure(disclosure.former)],
    ['百分点变化',disclosure.exact?(facts.exactChange===null?'—':(facts.exactChange/10).toFixed(1))
      :(disclosure.changeRange?rangeText(disclosure.changeRange):'—')],
  ]),factsTable(facts.current),facts.former?factsTable(facts.former):null);
}
function disclosurePanel(disclosure) {
  const hidden=disclosure.restricted;
  return panel('公开披露核校',
    el('p',{class:'status '+(disclosure.exact?'included':'empty')},disclosure.exact?'可公开精确值':'区间摘要 · 精确值仅供内部核查'),
    el('p',{},disclosure.notice),
    pairs([
      ['公开当期',figure(disclosure.current)],['公开上期',figure(disclosure.former)],
      ['披露结论',disclosure.exact?'精确值可公开':'只能发布区间摘要'],
    ]),
    hidden.length?table(['网点','月份','样本'],hidden.map(row=>[
      row.title,row.period,row.denominator,
    ])):null,
    hidden.length?el('p',{class:'muted'},'以上网点明细仅供内部核查，公开页、凭证下载与复核入口均不显示精确实测值。'):null,
    disclosure.exposures.length?table(['推算范围','涉及月份','可对照已公开刊发'],disclosure.exposures.map(row=>[
      row.scope.join('、'),row.period,row.releases.map(item=>item.id+' · 刊发 '+item.release).join('；'),
    ])):null,
    disclosure.exposures.length?el('p',{class:'warning'},'已公开的重叠范围可间接还原小样本，再次刊发须先通过本次披露评估。'):null,
    disclosure.prior.length?el('p',{class:'muted'},'同一月份、同一指标的重叠公开范围：'+
      disclosure.prior.map(row=>row.id+' · 刊发 '+row.release).join('；')):null,
  );
}
function acceptedPacket(detail) {
  if(!detail.statement.baselinePacket) return null;
  const packet=detail.statement.baselinePacket;
  const fresh=detail.facts;
  const chosen=packet.references.map(row=>{
    const present=fresh.references.find(ref=>ref[0]===row.site&&ref[1]===row.period);
    return [row.site,row.period,row.document,row.revision,present?.[2]??'—',
      present?.[2]===row.revision&&present?.[3]===row.document?'无变化':'已变化'];
  });
  return panel('送审时采用的材料',pairs([
    ['送审比率',rate(packet.current.perMille)],['当前比率',rate(fresh.current.perMille)],
    ['送审样本',packet.current.denominator],['当前样本',fresh.current.denominator],
    ['送审披露',detail.statement.review?.disclosure?.exact===false?'区间摘要':'精确值'],
    ['当前披露',detail.disclosure.exact?'精确值':'区间摘要'],
  ]),table(['网点','月份','文件','原采用版','当前版','状态'],chosen));
}

function actions(context,detail) {
  const {statement,facts,needsRecheck}=detail;
  const note=text('处理说明'),output=feedback();
  const stage=statement.state;
  const controls=[];
  const action=(name,who,verb,extra=()=>({}))=>commit(name,output,()=>[
    '/api/work/'+statement.id+'/'+verb,{actor:who,expected:statement.version,
      fingerprint:facts.fingerprint,note:note.value,...extra()},
  ],()=>context.active()&&context.refresh());
  if(stage==='draft') {
    const propose=action('送审','YAN','propose');
    propose.disabled=!facts.ready;
    controls.push(propose);
  } else if(stage==='review') {
    const verdict=select('审校决定',[['approve','审校通过'],['return','退回修改']],needsRecheck?'return':'approve');
    controls.push(field('决定',verdict),action('记录审校','ZHOU','review',()=>({verdict:verdict.value})));
  } else if(stage==='approved') {
    const issue=action('正式刊发','LU','publish');
    issue.disabled=needsRecheck;
    controls.push(issue,action('开启修订','YAN','reopen'));
  } else controls.push(action('开启修订','YAN','reopen'));
  return panel('办理声明',needsRecheck?el('p',{class:'warning'},'材料有变化，需要重新核校'):null,
    field('说明',note),controls,output);
}
function history(statement) {
  return panel('声明处理记录',table(['步骤','操作者','当时说明','时间'],statement.history.map(row=>[
    row.event,row.actor,row.note,row.at,
  ])),table(['刊发号','标题','正式时间'],statement.published.map(packet=>[
    el('a',{href:'/public/'+statement.id+'/'+packet.release},String(packet.release)),packet.title,packet.at,
  ])));
}
async function render(context) {
  const detail=await read('/api/work/'+encodeURIComponent(context.id));
  if(!context.active()) return;
  const {statement,facts}=detail;
  const edit=el('div',{});
  const editButton=button('修改草稿',async()=>{
    const {composeForm}=await import('./compose-6f725913.js');
    if(context.active()) edit.replaceChildren(composeForm(context,statement));
  });
  const chart=el('div',{});
  const show=button('展开网点比较图',async()=>{
    const {renderChart}=await import('./chart-2ad731c5.js');
    if(context.active()) renderChart(facts,detail.disclosure,chart);
  });
  context.root.replaceChildren(panel(statement.title,status(statement.state),el('p',{},statement.copy),
      el('p',{},'声明 '+statement.id+' · 办理版 '+statement.version),statement.state==='draft'?editButton:null,edit),
    factsPanel(facts,detail.disclosure),disclosurePanel(detail.disclosure),
    acceptedPacket(detail),panel('网点比较',show,chart),actions(context,detail),history(statement));
}

export { render };

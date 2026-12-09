const page=document.body.dataset.page;
if(page==='office') {
  Promise.resolve().then(function () { return office; }).then(module=>module.mount()).catch(error=>document.querySelector('#office').textContent=error.message);
} else if(page==='statement') {
  const run=async(event,kind)=>{
    const button=event.currentTarget;
    button.disabled=true;
    const output=document.querySelector('#support');
    try {
      const helpers=await Promise.resolve().then(function () { return references$1; });
      await helpers[kind](button.dataset,output);
    } catch(error) {output.textContent=error.message;}
    finally {button.disabled=false;}
  };
  document.getElementById('references')?.addEventListener('click',e=>run(e,'references'));
  document.getElementById('reconstruct')?.addEventListener('click',e=>run(e,'reconstruct'));
  document.getElementById('versions')?.addEventListener('click',e=>run(e,'versions'));
}
document.body.dataset.ready=page;
performance.mark('entry:'+page);

const labels={
  draft:'草稿',review:'待审校',approved:'待刊发',published:'已刊发',
  current:'当前公开',recheck:'材料更新 · 待复核',superseded:'已由新版替代',
  missing:'尚未提交',empty:'零样本',included:'已纳入',
  exact:'可公开精确值',range:'区间摘要 · 精确值仅供内部核查',
};
function el(tag,attrs={},...children) {
  const node=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)) {
    if(v===null||v===undefined||v===false) continue;
    if(k.startsWith('on')) node.addEventListener(k.slice(2),v);
    else node.setAttribute(k,v===true?'':String(v));
  }
  for(const child of children.flat(Infinity)) {
    if(child!==undefined&&child!==null&&child!==false) node.append(child);
  }
  return node;
}
const rate=n=>n===null?'—':(n/10).toFixed(1)+'%';
const rangeText=r=>r?(r.low/10).toFixed(1)+'% – '+(r.high/10).toFixed(1)+'%':'—';
function figure(block) {
  if(!block) return '—';
  return block.mode==='range'?rangeText(block.range):rate(block.perMille);
}
const panel=(title,...body)=>el('section',{class:'panel'},el('h3',{},title),body);
const status=value=>el('span',{class:'status '+value},labels[value]??value);
const input=(name,attrs={})=>el('input',{'aria-label':name,...attrs});
const text=(name,value='')=>{const e=el('textarea',{'aria-label':name,rows:3,maxlength:650});e.value=value;return e;};
const field=(name,node)=>el('label',{},el('span',{},name),node);
const button=(name,fn)=>el('button',{type:'button',onclick:fn},name);
const feedback=()=>el('p',{role:'status',class:'message'});
function select(name,values,chosen) {
  const node=el('select',{'aria-label':name},values.map(([value,title])=>
    el('option',{value,selected:value===chosen},title)));
  return node;
}
function table(columns,rows) {
  return rows.length?el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},columns.map(name=>el('th',{scope:'col'},name)))),
    el('tbody',{},rows.map(row=>el('tr',{},row.map(cell=>el('td',{},cell))))))):el('p',{},'没有记录');
}
function pairs(values) {
  return el('dl',{},values.map(([k,v])=>[el('dt',{},k),el('dd',{},v)]));
}
async function receive(response) {
  const data=await response.json();
  if(!response.ok) throw new Error(data.message);
  return data;
}
const read=async path=>receive(await fetch(path));
const preview=async(path,body)=>receive(await fetch(path,{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
}));
function commit(name,output,build,done) {
  let previous,key;
  const control=button(name,async()=>{
    control.disabled=true;
    try {
      const [path,body]=build();
      const signature=JSON.stringify([path,body]);
      if(signature!==previous){key=crypto.randomUUID().toUpperCase();previous=signature;}
      const result=await preview(path,{...body,request:key});
      output.textContent=result.replayed?'已取回原办理结果':'办理成功';
      await done(result);
    } catch(error){output.textContent=error.message;}
    finally {control.disabled=false;}
  });
  return control;
}

async function queue(context) {
  const data=await read('/api/work');
  if(!context.active()) return;
  const chosen=select('审校筛选',[['','所有待办'],['draft','草稿'],['review','待审校'],['approved','待刊发'],['published','已刊发']]);
  const target=el('div',{});
  function listing() {
    const rows=data.rows.filter(row=>!chosen.value||row.state===chosen.value);
    target.replaceChildren(table(['声明','月份','状态','材料','刊发'],rows.map(row=>[
      button(row.id,()=>context.open('review',row.id)),row.period,status(row.state),
      row.stale?'材料有变化':row.ready?'材料齐备':'尚缺资料',row.released??'—',
    ])));
  }
  chosen.addEventListener('change',listing);
  listing();
  const figures=data.summary;
  const alerts=figures.attention.map(row=>[
    button('处理 '+row.id,()=>context.open('review',row.id)),row.reason,row.release??'—',row.at,
  ]);
  context.root.replaceChildren(panel('办理概况',pairs([
    ['草稿',figures.drafts],['待审',figures.reviews],['待刊发',figures.approved],
    ['已刊发',figures.issued],['材料缺项',figures.missing],['证据变动',figures.stale],
  ]),table(['声明','待处理情况','刊发号','记录时间'],alerts)),
    panel('声明台账',field('筛选',chosen),target));
}

async function mount() {
  const root=document.querySelector('#office');
  const catalog=await read('/api/catalog');
  const loaders={
    collection:()=>Promise.resolve().then(function () { return collection; }),
    register:()=>Promise.resolve().then(function () { return register; }),
    source:()=>Promise.resolve().then(function () { return sourceForm; }),
    compose:()=>Promise.resolve().then(function () { return compose; }),
    review:()=>Promise.resolve().then(function () { return review; }),
  };
  let generation=0;
  async function open(view,id='') {
    root.dataset.ready='';
    root.setAttribute('aria-busy','true');
    root.replaceChildren(el('p',{},'正在读取材料'));
    const stamp=++generation;
    const context={root,id,catalog,open,active:()=>stamp===generation,refresh:()=>open(view,id)};
    try {
      const render=view==='queue'?queue:(await loaders[view]()).render;
      if(context.active()) await render(context);
      if(context.active()) {
        root.dataset.ready=view;
        performance.mark('office:'+view);
      }
    } catch(error) {
      if(context.active()){
        root.replaceChildren(el('p',{role:'alert'},error.message));
        root.dataset.ready='error';
      }
    } finally {if(context.active()) root.removeAttribute('aria-busy');}
  }
  for(const tab of document.querySelectorAll('[data-window]')) tab.addEventListener('click',()=>open(tab.dataset.window));
  await open('queue');
}

var office = /*#__PURE__*/Object.freeze({
  __proto__: null,
  mount: mount
});

async function references({id,version},output) {
  const {packet}=await read('/api/public/'+id+'/'+version);
  const hidden=Boolean(packet.disclosure&&!packet.disclosure.exact);
  const rows=packet.numbers.references.map(row=>[row.site,row.period,row.document,row.revision,
    hidden?'仅供内部核查':row.numerator+' / '+row.denominator]);
  output.replaceChildren(el('h3',{},'该刊发版的来源'),table(['网点','月份','来源文件','版本','公开核对'],rows),
    hidden?el('p',{class:'muted'},'样本少于 10 的网点规模与结果仅供内部核查，公开页不显示精确值。'):null);
}
async function versions({id,latest},output) {
  const prior=Number(latest)-1;
  const diff=await read('/api/compare/'+id+'?prior='+prior+'&next='+latest);
  const ranged=Boolean(diff.changeRange);
  output.replaceChildren(el('h3',{},'刊发 '+prior+' → '+latest),
    pairs([['旧值',figure(diff.from.rate)],['新值',figure(diff.to.rate)],
      ['范围',diff.changedScope?'比较范围已经变化':'相同口径'],
      ['差',ranged?rangeText(diff.changeRange):diff.change===null?'不直接比较':(diff.change/10).toFixed(1)+' 个百分点']]),
    table(['网点及月份','原文件','原版','新文件','新版'],diff.revisions.map(row=>[
      row.key,row.earlier?.document??'—',row.earlier?.revision??'—',row.later?.document??'—',row.later?.revision??'—',
    ])));
}

async function reconstruct({id,version},output) {
  const check=await read('/api/verify/'+id+'/'+version);
  const hidden=Boolean(check.disclosure&&!check.disclosure.exact);
  const items=check.rows.map(row=>[
    row.site,row.period,row.document,row.revision,
    row.internalOnly?'仅供内部核查':row.numerator,row.internalOnly?'仅供内部核查':row.denominator,row.recorded,
  ]);
  output.replaceChildren(el('h3',{},'复核刊发 '+version),
    el('a',{href:'/api/verify/'+id+'/'+version+'?download=1'},'下载复核来源表'),
    el('p',{},check.identical?'重算值与刊发依据一致':'原资料与刊发值存在差异'),
    hidden?el('p',{class:'status empty'},'原稿证据已核对；样本少于 10 的精确规模与结果仅供内部核查'):null,
    pairs([['当期',figure(check.current)],['样本数',check.current?.mode==='range'?'区间摘要':check.current?.denominator],
      ['比较期',figure(check.former)],['百分点差',hidden&&check.changeRange?rangeText(check.changeRange):check.exactChange===null?'—':(check.exactChange/10).toFixed(1)]]),
    table(['网点','月份','原文件','版本','分子','分母','入档日'],items));
}

var references$1 = /*#__PURE__*/Object.freeze({
  __proto__: null,
  reconstruct: reconstruct,
  references: references,
  versions: versions
});

function matrix(data) {
  const names=data.scope;
  return table(['指标',...names,'覆盖'],data.rows.map(row=>[
    row.title,...names.map(site=>{
      const cell=row.cells.find(item=>item.site===site);
      return el('div',{},status(cell.state),cell.source?el('p',{},cell.source.numerator+' / '+cell.source.denominator):null);
    }),row.complete?row.usable?'齐备':'无样本':'缺项',
  ]));
}

async function render$4(context) {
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

var collection = /*#__PURE__*/Object.freeze({
  __proto__: null,
  render: render$4
});

async function render$3(context) {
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

var register = /*#__PURE__*/Object.freeze({
  __proto__: null,
  render: render$3
});

const choice=object=>Object.entries(object).map(([key,value])=>[key,value.title??value]);
async function render$2(context) {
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

var sourceForm = /*#__PURE__*/Object.freeze({
  __proto__: null,
  render: render$2
});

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
function render$1(context) {context.root.replaceChildren(composeForm(context));}

var compose = /*#__PURE__*/Object.freeze({
  __proto__: null,
  composeForm: composeForm,
  render: render$1
});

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
    const {composeForm}=await Promise.resolve().then(function () { return compose; });
    if(context.active()) edit.replaceChildren(composeForm(context,statement));
  });
  const chart$1=el('div',{});
  const show=button('展开网点比较图',async()=>{
    const {renderChart}=await Promise.resolve().then(function () { return chart; });
    if(context.active()) renderChart(facts,detail.disclosure,chart$1);
  });
  context.root.replaceChildren(panel(statement.title,status(statement.state),el('p',{},statement.copy),
      el('p',{},'声明 '+statement.id+' · 办理版 '+statement.version),statement.state==='draft'?editButton:null,edit),
    factsPanel(facts,detail.disclosure),disclosurePanel(detail.disclosure),
    acceptedPacket(detail),panel('网点比较',show,chart$1),actions(context,detail),history(statement));
}

var review = /*#__PURE__*/Object.freeze({
  __proto__: null,
  render: render
});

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

var chart = /*#__PURE__*/Object.freeze({
  __proto__: null,
  renderChart: renderChart
});

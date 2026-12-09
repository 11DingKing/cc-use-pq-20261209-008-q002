import { r as read, e as el, t as table, a as pairs, d as rate } from './dom-fb769e5b.js';

async function references({id,version},output) {
  const {packet}=await read('/api/public/'+id+'/'+version);
  const rows=packet.numbers.references.map(row=>[row.site,row.period,row.document,row.revision]);
  output.replaceChildren(el('h3',{},'该刊发版的来源'),table(['网点','月份','来源文件','版本'],rows));
}
async function versions({id,latest},output) {
  const prior=Number(latest)-1;
  const diff=await read('/api/compare/'+id+'?prior='+prior+'&next='+latest);
  output.replaceChildren(el('h3',{},'刊发 '+prior+' → '+latest),
    pairs([['旧值',rate(diff.from.rate)],['新值',rate(diff.to.rate)],
      ['范围',diff.changedScope?'比较范围已经变化':'相同口径'],
      ['差',diff.change===null?'不直接比较':(diff.change/10).toFixed(1)+' 个百分点']]),
    table(['网点及月份','原文件','原版','新文件','新版'],diff.revisions.map(row=>[
      row.key,row.earlier?.document??'—',row.earlier?.revision??'—',row.later?.document??'—',row.later?.revision??'—',
    ])));
}

async function reconstruct({id,version},output) {
  const check=await read('/api/verify/'+id+'/'+version);
  const items=check.rows.map(row=>[
    row.site,row.period,row.document,row.revision,row.numerator,row.denominator,row.recorded,
  ]);
  output.replaceChildren(el('h3',{},'复核刊发 '+version),
    el('a',{href:'/api/verify/'+id+'/'+version+'?download=1'},'下载复核来源表'),
    el('p',{},check.identical?'重算值与刊发依据一致':'原资料与刊发值存在差异'),
    pairs([['当期',rate(check.current.perMille)],['样本数',check.current.denominator],
      ['比较期',rate(check.former?.perMille??null)],['百分点差',check.exactChange===null?'—':(check.exactChange/10).toFixed(1)]]),
    table(['网点','月份','原文件','版本','分子','分母','入档日'],items));
}

export { reconstruct, references, versions };

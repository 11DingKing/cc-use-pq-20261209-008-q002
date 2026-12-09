import { r as read, e as el, t as table, a as pairs, d as figure, g as rangeText } from './dom-319062c5.js';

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

export { reconstruct, references, versions };

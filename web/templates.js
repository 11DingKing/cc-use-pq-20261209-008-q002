const tokens={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const clean=value=>String(value??'').replace(/[&<>"']/g,ch=>tokens[ch]);
export const rate=number=>number===null?'—':(number/10).toFixed(1)+'%';
export const rangeText=range=>range?(range.low/10).toFixed(1)+'% – '+(range.high/10).toFixed(1)+'%':'—';
const status={ current:'当前公开',recheck:'材料更新 · 待复核',superseded:'已由新版替代' };

export function headline(block) {
  if(!block) return '—';
  return block.mode==='range'?rangeText(block.range):rate(block.perMille);
}

export function shell(manifest,page,mode,title,body) {
  const entry=mode==='full'?manifest.full:manifest.start;
  const extra=mode==='full'?'?mode=full':'';
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>'+clean(title)+'</title><link rel="stylesheet" href="/assets/'+clean(manifest.css)+'"></head><body data-page="'+clean(page)+
    '"><header><div><p>公众沟通 · 合成示例</p><h1>品牌声明证据台</h1></div><nav><a href="/'+extra+'">公开目录</a>'+
    '<a href="/office'+extra+'">编辑工作台</a></nav></header><main id="work">'+body+'</main>'+
    '<footer>所有网点、台账和声明均为合成资料</footer><script type="module" src="/assets/'+clean(entry)+'"></script></body></html>';
}

export function directoryRows(rows,mode='') {
  if(!rows.length) return '<p class="muted">未找到符合条件的已发布声明。</p>';
  const query=mode==='full'?'?mode=full':'';
  return '<ol class="release-list">'+rows.map(row=>'<li><article><p class="status '+clean(row.status)+'">'+status[row.status]+
    '</p><h3><a href="/public/'+clean(row.id)+'/'+row.release+query+'">'+clean(row.title)+'</a></h3><p>'+clean(row.period)+
    ' · 刊发 '+row.release+' · '+headline(row.disclosure?.current)+
    (row.disclosure?.exact===false?' · 区间摘要':'')+'</p></article></li>').join('')+'</ol>';
}

export function home(rows,catalog,search,mode) {
  const options=Object.entries(catalog.metrics).map(([code,metric])=>
    '<option value="'+clean(code)+'"'+(search.metric===code?' selected':'')+'>'+clean(metric.title)+'</option>').join('');
  return '<section class="lead"><h2>公开声明</h2><p>按指标或报告月份查看已经刊发的声明与版本。</p>'+
    '<form id="directory" method="get"><label for="metric">指标<select id="metric" name="metric"><option value="">全部指标</option>'+
    options+'</select></label><label for="period">报告月份<input id="period" name="period" type="month" value="'+clean(search.period)+
    '"></label>'+(mode==='full'?'<input type="hidden" name="mode" value="full">':'')+
    '<button type="submit">查找</button></form></section><div id="result" aria-live="polite">'+directoryRows(rows,mode)+'</div>';
}

export function publicView(result,mode) {
  const {packet,status:mark,latest}=result;
  const numbers=packet.numbers,current=numbers.current,disclosure=numbers.disclosure??result.disclosure;
  const ranged=Boolean(disclosure&&!disclosure.exact);
  const url='/public/'+packet.id+'/'+latest+(mode==='full'?'?mode=full':'');
  const prior=numbers.former
    ? '<p>上期 '+clean(numbers.former.period)+' · '+(ranged?'区间 ':'')+headline(numbers.former)+
      (ranged&&disclosure.changeRange?' · 差 '+rangeText(disclosure.changeRange):'')+
      (!ranged&&numbers.exactChange!==null?' · 差 '+(numbers.exactChange/10).toFixed(1)+' 个百分点':'')+'</p>'
    :'';
  const notice=ranged?'<p class="status empty">区间摘要 · 精确值仅供内部核查</p><p>'+clean(disclosure.notice)+'</p>':'';
  return '<article class="sheet"><p class="status '+clean(mark)+'">'+status[mark]+'</p><h2>'+clean(packet.title)+'</h2><p>'+
    clean(packet.copy)+'</p>'+notice+'<div class="measure"><strong>'+headline(current)+'</strong><span>'+
    (ranged?'样本少于 '+disclosure.threshold+' 的网点已并入区间，规模不公开'
      :current.numerator+' / '+current.denominator+' '+clean(numbers.metric.unit))+'</span></div>'+prior+'<dl><dt>报告月份</dt><dd>'+
    clean(current.period)+'</dd><dt>纳入网点</dt><dd>'+numbers.selection.scope.map(clean).join('、')+
    '</dd><dt>刊发号</dt><dd>'+packet.release+'</dd><dt>刊发记录</dt><dd>'+clean(packet.at)+'</dd></dl>'+
    (current.empty?.length?'<p>已明确零样本网点 · '+current.empty.map(clean).join('、')+'</p>':'')+
    (latest!==packet.release?'<p><a href="'+clean(url)+'">打开新版</a></p>':'')+
    '<p><a href="/api/public/'+packet.id+'/'+packet.release+'?download=1">下载公开凭证</a></p>'+
    '<button type="button" id="references" data-id="'+packet.id+'" data-version="'+packet.release+'">查来源文件</button>'+
    (latest>1?'<button type="button" id="versions" data-id="'+packet.id+'" data-latest="'+latest+'">对照最近两版</button>':'')+
    '<button type="button" id="reconstruct" data-id="'+packet.id+'" data-version="'+packet.release+'">复核原值</button><section id="support" aria-live="polite"></section></article>';
}

export function officeHome() {
  return '<section class="lead"><h2>编辑工作台</h2><p>核对收录事实、送审和正式刊发记录。</p>'+
    '<div class="tabbar"><button type="button" data-window="queue">待办声明</button><button type="button" data-window="source">来源台账</button>'+
    '<button type="button" data-window="compose">新建草稿</button><button type="button" data-window="collection">采集进度</button><button type="button" data-window="register">刊发清单</button></div></section>'+
    '<section id="office" aria-live="polite"><p>读取编辑台</p></section>';
}

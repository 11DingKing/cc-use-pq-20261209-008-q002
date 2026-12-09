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

export { pairs as a, button as b, status as c, figure as d, el as e, field as f, rangeText as g, text as h, input as i, feedback as j, commit as k, preview as l, rate as m, panel as p, read as r, select as s, table as t };

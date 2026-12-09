import { r as read, e as el, s as select, b as button, p as panel, t as table, a as pairs, f as field, c as status } from './dom-fb769e5b.js';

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
    collection:()=>import('./collection-64cd17b6.js'),
    register:()=>import('./register-7c225712.js'),
    source:()=>import('./source-form-ba2d47ed.js'),
    compose:()=>import('./compose-a59c9df1.js'),
    review:()=>import('./review-6ae1587b.js'),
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

export { mount };

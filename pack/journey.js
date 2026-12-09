import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from '../serve.js';
import { bundle } from './bundle.js';
import { observe,browserStart,viewport,network } from './monitor.js';

async function journey(browser,temp,directory,mode) {
  const station=await start({port:0,file:join(temp,mode+'.sqlite'),directory,
    clock:()=>new Date('2026-12-09T08:00:00.000Z')});
  const probe=await observe(browser);
  const {page,ready,stats}=probe;
  const phases={};
  const suffix=mode==='full'?'?mode=full':'';
  try {
    await page.goto(station.origin+'/'+suffix);
    await ready('directory');
    phases.public=await stats();
    await page.getByRole('link',{name:'两处网点的包装回收表现'}).click();
    await ready('statement');
    phases.statement=await stats();
    assert.equal(await page.locator('.measure strong').textContent(),'76.0%');
    await page.getByRole('button',{name:'查来源文件'}).click();
    await page.getByRole('heading',{name:'该刊发版的来源'}).waitFor();
    phases.references=await stats();
    assert.equal(await page.locator('#support tbody tr').count(),4);
    await page.getByRole('button',{name:'复核原值'}).click();
    await page.getByText('重算值与刊发依据一致').waitFor();
    await page.getByRole('link',{name:'编辑工作台'}).click();
    await ready('queue');
    phases.office=await stats();
    await page.getByRole('button',{name:'采集进度'}).click();
    await ready('collection');
    await page.getByText('尚缺',{exact:true}).waitFor();
    await page.getByRole('button',{name:'刊发清单'}).click();
    await ready('register');
    await page.getByText('1 份公开声明').waitFor();
    phases.register=await stats();
    await page.getByRole('button',{name:'来源台账'}).click();
    await ready('source');
    await page.getByRole('spinbutton',{name:'分子',exact:true}).fill('4');
    await page.getByRole('textbox',{name:'采集说明'}).fill('实际账目更正');
    await page.getByRole('button',{name:'收录此版'}).click();
    await page.getByText('已收录 · 当前版 2').waitFor();
    await page.getByRole('button',{name:'待办声明'}).click();
    await ready('queue');
    await page.getByRole('button',{name:'RECYCLE',exact:true}).click();
    await ready('review');
    await page.getByRole('button',{name:'展开网点比较图'}).click();
    await page.locator('progress').first().waitFor();
    phases.review=await stats();
    await page.getByRole('textbox',{name:'处理说明'}).fill('更新采集');
    await page.getByRole('button',{name:'开启修订'}).click();
    await page.getByRole('button',{name:'送审'}).waitFor();
    await page.getByRole('textbox',{name:'处理说明'}).fill('送审更正');
    await page.getByRole('button',{name:'送审'}).click();
    await page.getByRole('button',{name:'记录审校'}).waitFor();
    await page.getByRole('textbox',{name:'处理说明'}).fill('同口径数据核对');
    await page.getByRole('button',{name:'记录审校'}).click();
    await page.getByRole('button',{name:'正式刊发'}).waitFor();
    await page.getByRole('textbox',{name:'处理说明'}).fill('刊发修改稿');
    await page.getByRole('button',{name:'正式刊发'}).click();
    await page.getByRole('link',{name:'2',exact:true}).waitFor();
    await page.goto(station.origin+'/public/RECYCLE/1'+suffix);
    await ready('statement');
    assert.equal(await page.locator('.measure strong').textContent(),'76.0%');
    await page.getByText('已由新版替代').waitFor();
    await page.getByRole('button',{name:'对照最近两版'}).click();
    await page.getByRole('heading',{name:'刊发 1 → 2'}).waitFor();
    const result=await page.evaluate(async()=>{
      const read=async path=>(await fetch(path)).json();
      return {old:await read('/api/public/RECYCLE/1'),latest:await read('/api/public/RECYCLE/2'),
        diff:await read('/api/compare/RECYCLE?prior=1&next=2')};
    });
    assert.equal(result.old.packet.numbers.current.perMille,760);
    assert.equal(result.latest.packet.numbers.current.perMille,720);
    assert.equal(result.old.status,'superseded');
    assert.equal(result.latest.status,'current');
    assert.equal(result.diff.change,-40);
    await page.getByRole('button',{name:'复核原值'}).click();
    await page.getByText('重算值与刊发依据一致').waitFor();
    assert.ok((await page.locator('#support').innerText()).includes('76.0%'));
    phases.comparison=await stats();
    return {phases,result};
  } finally {
    await probe.context.close();
    await new Promise(done=>station.server.close(done));
  }
}
const folder=await mkdtemp(join(tmpdir(),'brand-browser-'));
let browser;
try {
  const directory=join(folder,'out');
  await bundle(directory);
  browser=await browserStart();
  const split=await journey(browser,folder,directory,'split');
  const full=await journey(browser,folder,directory,'full');
  assert.deepEqual(split.result,full.result);
  assert.ok(split.phases.public.bytes<full.phases.public.bytes*0.5);
  assert.ok(split.phases.references.bytes>split.phases.statement.bytes);
  for(const run of [split,full]) assert.ok(Object.values(run.phases).every(row=>row.bytes>0&&!row.overflow));
  console.log(JSON.stringify({chromium:browser.version(),viewport,network,split:split.phases,full:full.phases,
    reduction:1-split.phases.public.bytes/full.phases.public.bytes,
    equivalent:true,old:split.result.old.packet.numbers.current.perMille,latest:split.result.latest.packet.numbers.current.perMille},null,2));
} finally {
  if(browser) await browser.close();
  await rm(folder,{recursive:true,force:true});
}

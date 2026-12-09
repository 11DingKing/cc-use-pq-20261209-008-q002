import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../serve.js';
import { empty } from '../edition/store.js';
import { submitSource } from '../evidence/source.js';
import { createStatement,propose,examine,issue } from '../edition/workflow.js';
import { measurement } from '../evidence/measure.js';
import { bundle } from '../pack/bundle.js';

async function setup(t) {
  const root=await mkdtemp(join(tmpdir(),'brand-http-'));
  const directory=join(root,'out');
  const manifest=await bundle(directory);
  const station=await start({port:0,directory,file:join(root,'db.sqlite'),clock:()=>new Date('2026-12-09T08:00:00Z')});
  t.after(async()=>{await new Promise(done=>station.server.close(done));await rm(root,{recursive:true,force:true});});
  const get=path=>fetch(station.origin+path);
  const post=(path,body)=>fetch(station.origin+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  return {get,post,manifest,directory};
}

test('HTTP 公开初始页面可直接阅读并沿冻结版下载原事实',async t=>{
  const {get}=await setup(t);
  const home=await get('/');
  assert.equal(home.status,200);
  assert.match(home.headers.get('content-type'),/html/);
  const html=await home.text();
  assert.match(html,/两处网点的包装回收表现/);
  assert.match(html,/76\.0%/);
  assert.match(html,/\/public\/RECYCLE\/1/);
  const page=await (await get('/public/RECYCLE/1')).text();
  assert.match(page,/76\.0%/);
  assert.match(page,/70\.0%/);
  assert.match(page,/6\.0 个百分点/);
  assert.match(page,/当前公开/);
  const packet=await get('/api/public/RECYCLE/1?download=1');
  assert.match(packet.headers.get('content-disposition'),/RECYCLE-1.json/);
  const original=await packet.json();
  assert.equal(original.numbers.current.numerator,76);
  assert.equal(original.numbers.current.denominator,100);
  const verification=await (await get('/api/verify/RECYCLE/1')).json();
  assert.equal(verification.identical,true);
  assert.equal(verification.rows.length,4);
  const citation=await get('/api/verify/RECYCLE/1?download=1');
  assert.match(citation.headers.get('content-type'),/tab-separated-values/);
  assert.match(await citation.text(),/EAST-REUSE-2026-11\t1\t8\t20/);
  const directory=await (await get('/?metric=inspected')).text();
  assert.match(directory,/未找到符合条件/);
  assert.doesNotMatch(directory,/RECYCLE\/1/);
});

test('HTTP 更正标注公开页待复核，旧公开凭证不改变',async t=>{
  const {get,post}=await setup(t);
  const initial=(await (await get('/api/public/RECYCLE/1')).json()).packet;
  const correction={actor:'LIN',request:'REQ-1',site:'EAST',metric:'reuse',period:'2026-11',
    revision:2,numerator:4,denominator:20,document:'EAST-REUSE-2026-11',summary:'模拟修订'};
  const update=await post('/api/sources',correction);
  assert.equal(update.status,200);
  assert.equal((await update.json()).current,2);
  const page=await (await get('/public/RECYCLE/1')).text();
  assert.match(page,/材料更新 · 待复核/);
  assert.match(page,/76\.0%/);
  const old=await (await get('/api/public/RECYCLE/1')).json();
  assert.deepEqual(old.packet,initial);
  assert.equal(old.status,'recheck');
  const revised=await (await get('/api/work/RECYCLE')).json();
  assert.equal(revised.facts.current.perMille,720);
  assert.equal(revised.needsRecheck,true);
  const impact=await (await get('/api/impact?site=EAST&metric=reuse&period=2026-11&revision=1')).json();
  assert.equal(impact.current,2);
  assert.equal(impact.published[0].id,'RECYCLE');
  const coverage=await (await get('/api/collection?period=2026-11')).json();
  assert.equal(coverage.totals.missing,5);
  const selected=await (await get('/api/register?metric=reuse')).json();
  assert.equal(selected.entries[0].perMille,760);
  assert.equal(selected.entries[0].status,'recheck');
});

test('正常坏输入不会进入业务状态或错误发布',async t=>{
  const {get,post}=await setup(t);
  for(const [url,error] of [
    ['/api/missing','path'],['/api/public/UNKNOWN/1','reference'],
    ['/api/public/RECYCLE/9','not-published'],['/api/work/UNKNOWN','reference'],
    ['/api/impact?site=EAST&metric=reuse&period=2026-11&revision=99','missing-source'],
  ]) {
    const response=await get(url);
    assert.equal(response.status,404);
    assert.equal((await response.json()).code,error);
  }
  const invalid=await get('/api/public/RECYCLE/0');
  assert.equal(invalid.status,422);
  const denied=await post('/api/work/RESPONSE/propose',{actor:'LIN',request:'REQ-1'});
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).code,'desk-role');
  const form=await post('/api/sources',null);
  assert.equal(form.status,400);
  const missing=await post('/api/measure',{metric:'unknown',scope:['EAST'],period:'2026-11'});
  assert.equal(missing.status,404);
  assert.equal((await (await get('/api/work')).json()).epoch,0);
  assert.equal((await (await get('/api/public')).json()).length,1);
});

test('构建清单中每个真实脚本、引用及服务端入口对应',async t=>{
  const {get,manifest,directory}=await setup(t);
  const starter=await (await get('/')).text();
  const whole=await (await get('/?mode=full')).text();
  assert.ok(starter.includes(manifest.start));
  assert.ok(whole.includes(manifest.full));
  const split=manifest.chunks.find(row=>row.name===manifest.start);
  const full=manifest.chunks.find(row=>row.name===manifest.full);
  assert.ok(split.bytes<full.bytes*0.5);
  assert.ok(split.dynamic.length>=2);
  assert.equal(full.dynamic.length,0);
  for(const artifact of manifest.chunks) {
    const fetched=await get('/assets/'+artifact.name);
    assert.equal(fetched.status,200);
    assert.match(fetched.headers.get('cache-control'),/immutable/);
    assert.match(fetched.headers.get('content-type'),/javascript/);
    const bytes=Buffer.from(await fetched.arrayBuffer());
    assert.equal(bytes.length,artifact.bytes);
    assert.deepEqual(bytes,await readFile(join(directory,artifact.name)));
  }
  const css=await get('/assets/'+manifest.css);
  assert.equal(css.status,200);
  assert.match(css.headers.get('content-type'),/text\/css/);
  assert.equal((await get('/assets/unknown.js')).status,404);
});

async function seededSetup(t) {
  const root=await mkdtemp(join(tmpdir(),'brand-http-small-'));
  const directory=join(root,'out');
  const manifest=await bundle(directory);
  const station=await start({port:0,directory,file:join(root,'db.sqlite'),
    clock:()=>new Date('2026-12-09T08:00:00Z'),seed:()=>makeSmall()});
  t.after(async()=>{await new Promise(done=>station.server.close(done));await rm(root,{recursive:true,force:true});});
  const get=path=>fetch(station.origin+path);
  return {get,manifest};
}

function makeSmall() {
  const data=empty();
  const at='2026-12-09T06:00:00.000Z';
  for(const [site,numerator,denominator] of [['EAST',64,100],['WEST',5,8]]) {
    submitSource(data,{site,metric:'reuse',period:'2026-11',numerator,denominator,revision:1,
      document:site+'-REUSE-2026-11',summary:'合成台账'},'LIN',at);
  }
  const claim=createStatement(data,{id:'SMALL',metric:'reuse',period:'2026-11',
    scope:['EAST','WEST'],title:'含小样本的综合回收',copy:'合成对照。'},'YAN',at);
  const fingerprint=measurement(data,claim.selection).fingerprint;
  propose(data,claim,{expected:claim.version,fingerprint,note:'送审'},'YAN',at);
  examine(data,claim,{expected:claim.version,fingerprint,verdict:'approve',note:'核校'},'ZHOU',at);
  issue(data,claim,{expected:claim.version,fingerprint,note:'刊发'},'LU',at);
  return data;
}

test('HTTP 公开页、凭证下载与复核入口统一遵守小样本披露要求',async t=>{
  const {get}=await seededSetup(t);
  const page=await (await get('/public/SMALL/1')).text();
  assert.match(page,/58\.0% – 67\.0%/);
  assert.match(page,/区间摘要/);
  assert.doesNotMatch(page,/69 \/ 108/);
  const home=await (await get('/')).text();
  assert.doesNotMatch(home,/64\.0%/);
  const credential=await (await get('/api/public/SMALL/1?download=1')).json();
  assert.equal(credential.numbers.current.mode,'range');
  assert.equal('numerator' in credential.numbers.current,false);
  const verification=await (await get('/api/verify/SMALL/1')).json();
  assert.equal(verification.identical,true);
  assert.equal(verification.disclosure.exact,false);
  assert.equal(JSON.stringify(verification.rows).includes('"numerator":5'),false);
  const citation=await (await get('/api/verify/SMALL/1?download=1')).text();
  assert.match(citation,/WEST\t2026-11\tWEST-REUSE-2026-11\t1\t仅供内部核查/);
  assert.doesNotMatch(citation,/\t5\t8\t/);
  const register=await (await get('/api/register?download=1')).text();
  assert.doesNotMatch(register,/\t69\t108\t/);
});

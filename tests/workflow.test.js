import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Archive,validate } from '../edition/store.js';
import { Office } from '../edition/service.js';
import { makeExample } from '../edition/example.js';
import { publicRegister,registerTSV,citationTSV,progressTSV } from '../edition/export.js';

const clock=()=>new Date('2026-12-09T09:00:00Z');
function setup(t) {
  const root=mkdtempSync(join(tmpdir(),'brand-test-'));
  const file=join(root,'brand.sqlite');
  const archive=new Archive(file,makeExample,clock);
  const office=new Office(archive);
  let serial=0;
  const request=()=> 'REQ-'+(++serial);
  t.after(()=>{archive.close();rmSync(root,{recursive:true,force:true});});
  const action=(id,verb,extra={})=>{
    const detail=office.statement(id);
    const actor={edit:'YAN',propose:'YAN',review:'ZHOU',publish:'LU',reopen:'YAN'}[verb];
    return office.action(id,verb,{actor,request:request(),expected:detail.statement.version,
      fingerprint:detail.facts.fingerprint,note:'模拟办理',...extra});
  };
  const correction=(extra={})=>office.record({actor:'LIN',request:request(),
    site:'EAST',metric:'reuse',period:'2026-11',revision:2,numerator:4,denominator:20,
    document:'EAST-REUSE-2026-11',summary:'实地核对新版',...extra});
  return {office,archive,action,correction,request,file};
}

test('缺项不能送审，补齐后只有规范岗位能产生审批',t=>{
  const {office,action,correction}=setup(t);
  const before=office.statement('TRIAL');
  assert.equal(before.statement.state,'draft');
  assert.equal(before.facts.ready,false);
  assert.throws(()=>action('TRIAL','propose'),{code:'not-ready'});
  correction({site:'WEST',metric:'inspected',revision:1,document:'WEST-INSPECTED-2026-11',numerator:7,denominator:10});
  const draft=office.statement('TRIAL');
  assert.equal(draft.facts.current.perMille,800);
  assert.equal(draft.facts.ready,true);
  const proposed=action('TRIAL','propose').statement;
  assert.equal(proposed.state,'review');
  assert.equal(proposed.review.by,null);
  assert.throws(()=>action('TRIAL','review',{actor:'YAN',verdict:'approve'}),{code:'desk-role'});
  const approved=action('TRIAL','review',{verdict:'approve'}).statement;
  assert.equal(approved.review.by,'ZHOU');
  assert.equal(approved.state,'approved');
  assert.equal(office.directory().length,1);
  assert.equal(action('TRIAL','publish').statement.state,'published');
  const publicRecord=office.release('TRIAL',1);
  assert.equal(publicRecord.packet.numbers.current.perMille,800);
  assert.equal(publicRecord.packet.reviewer,'ZHOU');
  assert.equal(publicRecord.packet.numbers.current.empty[0],'EAST');
});

test('送审和通过之后的更正必须重新核校，而无关更正不妨碍发布',t=>{
  const {office,action,correction}=setup(t);
  const initial=office.statement('RESPONSE');
  action('RESPONSE','propose');
  correction({site:'EAST',metric:'resolved',document:'EAST-RESOLVED-2026-11',numerator:16});
  assert.equal(office.statement('RESPONSE').needsRecheck,true);
  assert.throws(()=>action('RESPONSE','review',{verdict:'approve'}),{code:'facts-moved'});
  assert.equal(action('RESPONSE','review',{verdict:'return'}).statement.state,'draft');
  const again=action('RESPONSE','propose').statement;
  assert.equal(again.baselinePacket.current.numerator,46);
  assert.notEqual(again.review.fingerprint,initial.facts.fingerprint);
  action('RESPONSE','review',{verdict:'approve'});
  correction({site:'WEST',document:'WEST-REUSE-2026-11',numerator:1});
  assert.equal(office.statement('RESPONSE').needsRecheck,false);
  action('RESPONSE','publish');
  assert.equal(office.release('RESPONSE',1).status,'current');
  assert.equal(office.release('RESPONSE',1).packet.numbers.current.numerator,46);
});

test('刊发前所见版本及证据校验防止旧屏误办',t=>{
  const {office,action,correction}=setup(t);
  action('RESPONSE','propose');
  action('RESPONSE','review',{verdict:'approve'});
  const approved=office.statement('RESPONSE');
  correction({metric:'resolved',document:'EAST-RESOLVED-2026-11',numerator:18});
  assert.throws(()=>action('RESPONSE','publish',{fingerprint:approved.facts.fingerprint}),{code:'facts-moved'});
  assert.equal(office.statement('RESPONSE').statement.state,'approved');
  assert.throws(()=>office.release('RESPONSE',1),{code:'not-published'});
  action('RESPONSE','reopen');
  assert.throws(()=>action('RESPONSE','propose',{expected:approved.statement.version}),{code:'statement-moved'});
  assert.throws(()=>action('RESPONSE','propose',{fingerprint:approved.facts.fingerprint}),{code:'facts-moved'});
  assert.equal(action('RESPONSE','propose').statement.state,'review');
  action('RESPONSE','review',{verdict:'approve'});
  action('RESPONSE','publish');
  assert.equal(office.release('RESPONSE',1).packet.numbers.current.numerator,48);
});

test('再签新稿保留旧公开凭证，来源变更准确对照',t=>{
  const {office,action,correction}=setup(t);
  const before=office.release('RECYCLE',1).packet;
  correction();
  assert.equal(office.release('RECYCLE',1).status,'recheck');
  assert.deepEqual(office.release('RECYCLE',1).packet,before);
  assert.equal(office.statements().summary.attention.filter(row=>row.id==='RECYCLE').length,2);
  action('RECYCLE','reopen');
  action('RECYCLE','propose');
  action('RECYCLE','review',{verdict:'approve'});
  action('RECYCLE','publish');
  const current=office.release('RECYCLE',null);
  const previous=office.release('RECYCLE',1);
  assert.equal(previous.status,'superseded');
  assert.equal(current.status,'current');
  assert.equal(current.packet.release,2);
  assert.equal(current.packet.previous,1);
  assert.equal(current.packet.numbers.current.perMille,720);
  assert.deepEqual(previous.packet,before);
  const diff=office.compare('RECYCLE',1,2);
  assert.equal(diff.changedScope,false);
  assert.equal(diff.change,-40);
  assert.equal(diff.revisions.length,1);
  assert.equal(diff.revisions[0].earlier.revision,1);
  assert.equal(diff.revisions[0].later.revision,2);
  assert.equal(office.verifyRelease('RECYCLE',1).identical,true);
});

test('修改范围时明确不直接比较，新旧发布索引及来源独立保存',t=>{
  const {office,action}=setup(t);
  action('RECYCLE','reopen');
  const {statement}=office.statement('RECYCLE');
  action('RECYCLE','edit',{...statement.selection,scope:['NORTH'],title:'北区回收结果',copy:'独立网点'});
  action('RECYCLE','propose');
  action('RECYCLE','review',{verdict:'approve'});
  action('RECYCLE','publish');
  const diff=office.compare('RECYCLE',1,2);
  assert.equal(diff.changedScope,true);
  assert.equal(diff.change,null);
  assert.equal(diff.revisions.length,2);
  assert.deepEqual(office.release('RECYCLE',1).packet.numbers.selection.scope,['EAST','NORTH']);
  assert.deepEqual(office.release('RECYCLE',2).packet.numbers.selection.scope,['NORTH']);
  assert.equal(office.directory()[0].title,'北区回收结果');
  assert.throws(()=>office.compare('RECYCLE',2,2),{code:'compare-same'});
  assert.throws(()=>office.compare('RECYCLE',null,2),{code:'integer'});
});

test('重复流水、失败写入和两个数据库连接不会丢失实际历史',t=>{
  const {office,archive,file,request}=setup(t);
  const another=new Archive(file,makeExample,clock);
  t.after(()=>another.close());
  const second=new Office(another);
  const args={actor:'LIN',request:request(),site:'EAST',metric:'reuse',period:'2026-11',
    revision:2,numerator:4,denominator:20,document:'EAST-REUSE-2026-11',summary:'更正'};
  const first=office.record(args);
  assert.equal(first.epoch,1);
  assert.equal(first.replayed,false);
  assert.equal(second.record(Object.fromEntries(Object.entries(args).reverse())).replayed,true);
  assert.throws(()=>second.record({...args,numerator:5}),{code:'request-conflict'});
  assert.equal(second.statements().epoch,1);
  assert.throws(()=>second.record({...args,request:'NEW',numerator:50}),{code:'integer'});
  assert.equal(archive.record().epoch,1);
  const corrected=second.record({...args,request:'NEW',revision:3,numerator:5});
  assert.equal(corrected.epoch,2);
  assert.equal(office.statement('RECYCLE').facts.current.perMille,730);
  assert.equal(office.source('EAST','reuse','2026-11').length,3);
});

test('档案验证能发现持久化引用和刊发数值的异常',t=>{
  const {archive}=setup(t);
  const original=JSON.parse(archive.record().state);
  validate(original);
  for(const edit of [
    d=>{d.statements.RECYCLE.published[0].numbers.current.denominator=1;},
    d=>{d.statements.RECYCLE.published[0].numbers.references[0].revision=9;},
    d=>{d.statements.RECYCLE.published[0].release=3;},
    d=>{d.statements.RECYCLE.version=99;},
    d=>{d.sources['EAST/reuse/2026-11'][0].numerator=99;},
  ]) {
    const data=structuredClone(original);
    edit(data);
    assert.throws(()=>validate(data),{code:'store-invariant'});
  }
});

test('真实导出只对应选择的公开刊发、冻结来源和采集范围',t=>{
  const {office,action}=setup(t);
  action('RESPONSE','propose');
  action('RESPONSE','review',{verdict:'approve'});
  action('RESPONSE','publish');
  const book=office.register({metric:'resolved',since:'2026-11',until:'2026-11'});
  assert.equal(book.entries.length,1);
  assert.equal(book.entries[0].id,'RESPONSE');
  assert.equal(book.entries[0].denominator,60);
  const exported=registerTSV(book).trimEnd().split('\n');
  assert.equal(exported.length,2);
  assert.equal(exported[1].split('\t')[0],'RESPONSE');
  assert.ok(exported[1].includes('47\t60\t783'));
  assert.throws(()=>office.register({since:'2026-12',until:'2026-11'}),{code:'interval'});
  const refs=citationTSV(office.verifyRelease('RECYCLE',1)).trimEnd().split('\n');
  assert.equal(refs.length,5);
  assert.ok(refs.some(row=>row.includes('EAST-REUSE-2026-11\t1\t8\t20')));
  const progress=progressTSV(office.collection({metric:'inspected',period:'2026-11'})).split('\n');
  assert.ok(progress.some(row=>row.includes('EAST\tempty\t1\t0\t0')));
  assert.ok(progress.some(row=>row.includes('WEST\tmissing\t')));
});

test('当前来源与旧刊发值具有不同身份，迟来旧版不取消待复核',t=>{
  const {office,correction}=setup(t);
  correction({revision:3,numerator:5});
  assert.equal(office.release('RECYCLE',1).status,'recheck');
  const late=correction({revision:2,numerator:8});
  assert.equal(late.outcome,'late');
  assert.equal(late.current,3);
  assert.equal(office.statement('RECYCLE').facts.current.perMille,730);
  assert.equal(office.release('RECYCLE',1).packet.numbers.current.perMille,760);
  assert.equal(office.verifyRelease('RECYCLE',1).identical,true);
  assert.equal(office.impact('EAST','reuse','2026-11',2).published.length,0);
  assert.equal(office.impact('EAST','reuse','2026-11',1).published.length,1);
});

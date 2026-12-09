import assert from 'node:assert/strict';
import test from 'node:test';
import { makeExample } from '../edition/example.js';
import { empty } from '../edition/store.js';
import { submitSource,sourceHistory,sourceList,identity } from '../evidence/source.js';
import { measurement,normalizeSelection,divide,publicNumbers } from '../evidence/measure.js';
import { collectionBoard,revisionImpact } from '../evidence/coverage.js';
import { reconstruct } from '../evidence/reconstruct.js';
import { metrics,month,scopeIds,person } from '../evidence/contract.js';
const at='2026-12-09T08:00:00.000Z';
const selection={metric:'reuse',period:'2026-11',baseline:'2026-10',scope:['EAST','NORTH']};
function fact(patch={}) {
  return {site:'EAST',metric:'reuse',period:'2026-11',numerator:8,denominator:20,
    revision:2,document:'EAST-REUSE-2026-11',summary:'已核对来源，更正资料',...patch};
}
const save=(data,input)=>submitSource(data,fact(input),'LIN',at);

test('比例加权且两期均以同样的网点口径统计',()=>{
  const data=makeExample();
  const result=measurement(data,selection);
  assert.equal(result.ready,true);
  assert.deepEqual(result.selection.scope,['EAST','NORTH']);
  assert.equal(result.current.denominator,100);
  assert.equal(result.current.numerator,76);
  assert.equal(result.current.perMille,760);
  assert.equal(result.former.numerator,70);
  assert.equal(result.former.denominator,100);
  assert.equal(result.former.perMille,700);
  assert.equal(result.exactChange,60);
  assert.equal(result.references.length,4);
  assert.equal(result.current.rows.find(row=>row.site==='EAST').source.numerator,8);
  assert.equal(result.current.rows.find(row=>row.site==='NORTH').source.numerator,68);
  assert.equal(measurement(data,{...selection,scope:['NORTH','EAST']}).fingerprint,result.fingerprint);
  const packet=publicNumbers(result);
  assert.equal(packet.references[0].document,'EAST-REUSE-2026-11');
  assert.equal(packet.current.denominator,100);
});

test('空样本、未收集和没有分母的三个状态可区分',()=>{
  const data=makeExample();
  const trial={metric:'inspected',period:'2026-11',scope:['EAST','NORTH','WEST']};
  const missing=measurement(data,trial);
  assert.deepEqual(missing.current.empty,['EAST']);
  assert.deepEqual(missing.current.missing,['WEST']);
  assert.equal(missing.current.numerator,9);
  assert.equal(missing.current.denominator,10);
  assert.equal(missing.current.perMille,null);
  assert.equal(missing.ready,false);
  const pair=measurement(data,{...trial,scope:['EAST','NORTH']});
  assert.equal(pair.ready,true);
  assert.equal(pair.current.perMille,900);
  const zero=measurement(data,{...trial,scope:['EAST']});
  assert.equal(zero.current.ready,false);
  assert.deepEqual(zero.current.missing,[]);
  assert.equal(zero.current.perMille,null);
  const baselineMissing=measurement(data,{...selection,scope:['EAST','NORTH','WEST']});
  assert.equal(baselineMissing.current.ready,true);
  assert.equal(baselineMissing.former.ready,false);
  assert.deepEqual(baselineMissing.former.missing,['WEST']);
  assert.equal(baselineMissing.ready,false);
  assert.equal(baselineMissing.exactChange,null);
});

test('千分比和百分点变化在精确统计后进行对称舍入',()=>{
  const data=empty();
  const source=(period,numerator,denominator)=>save(data,{
    period,numerator,denominator,revision:1,document:'SOURCE-'+period,summary:'合成数据',
  });
  source('2026-10',2,3);
  source('2026-11',1,6);
  const result=measurement(data,{...selection,scope:['EAST']});
  assert.equal(result.current.perMille,167);
  assert.equal(result.former.perMille,667);
  assert.equal(result.exactChange,-500);
  assert.equal(divide(1,2),1);
  assert.equal(divide(-1,2),-1);
  assert.equal(divide(0,7),0);
  for(let denominator=1;denominator<=51;denominator++) {
    for(let numerator=0;numerator<=denominator;numerator++) {
      assert.equal(divide(numerator*1000,denominator),Math.round(numerator*1000/denominator));
      assert.equal(Math.abs(divide(-numerator*1000,denominator)),Math.round(numerator*1000/denominator));
    }
  }
});

test('统计范围和来源计数输入均遵循实际契约',()=>{
  const data=makeExample();
  for(const [change,code] of [
    [{metric:'unknown'},'reference'],[{period:'2026-13'},'month'],
    [{baseline:'2026-11'},'baseline'],[{scope:[]},'scope'],
    [{scope:['EAST','EAST']},'scope-repeat'],[{scope:['UNKNOWN']},'reference'],
  ]) assert.throws(()=>normalizeSelection({...selection,...change}),{code});
  for(const [change,code] of [
    [{numerator:21},'integer'],[{denominator:-1},'integer'],
    [{denominator:2.5,numerator:1},'integer'],
    [{numerator:'8'},'integer'],[{revision:0},'integer'],[{document:'file'},'key'],
    [{summary:''},'text'],[{metric:'unknown'},'reference'],
    [{period:'2019-0'},'month'],[{site:'UNKNOWN'},'reference'],
  ]) assert.throws(()=>save(data,change),{code});
  assert.deepEqual(scopeIds(['NORTH','EAST']),['EAST','NORTH']);
  assert.equal(month('2026-12'),'2026-12');
  assert.throws(()=>person('YAN','source'),{code:'desk-role'});
  assert.equal(sourceHistory(data,'EAST','reuse','2026-11').length,1);
});

test('晚到旧版保留、同版相同重收、不同内容冲突',()=>{
  const data=makeExample();
  const first=save(data,{revision:4,numerator:10});
  assert.equal(first.outcome,'current');
  const newest=measurement(data,selection);
  const late=save(data,{revision:3,numerator:12});
  assert.equal(late.outcome,'late');
  assert.equal(late.current,4);
  assert.deepEqual(sourceHistory(data,'EAST','reuse','2026-11').map(row=>row.revision),[4,3,1]);
  assert.equal(measurement(data,selection).fingerprint,newest.fingerprint);
  const duplicate=save(data,{revision:3,numerator:12});
  assert.equal(duplicate.outcome,'duplicate');
  assert.throws(()=>save(data,{revision:3,numerator:11}),{code:'source-conflict'});
  assert.throws(()=>save(data,{site:'WEST',revision:2}),{code:'document-conflict'});
  assert.equal(sourceList(data,{site:'EAST',metric:'reuse',period:'2026-11'})[0].versions,3);
  assert.equal(sourceList(data,{metric:'reuse',period:'2026-11'}).length,3);
});

test('某网点资料变化只修改纳入该来源的统计指纹',()=>{
  const data=makeExample();
  const before=measurement(data,selection);
  const other=measurement(data,{metric:'resolved',period:'2026-11',scope:['EAST','NORTH']});
  save(data,{site:'WEST',document:'WEST-REUSE-2026-11',numerator:20});
  assert.equal(measurement(data,selection).fingerprint,before.fingerprint);
  assert.equal(measurement(data,{...selection,scope:['WEST'],baseline:null}).current.perMille,1000);
  save(data,{numerator:4});
  const changed=measurement(data,selection);
  assert.equal(changed.current.perMille,720);
  assert.equal(changed.exactChange,20);
  assert.notEqual(changed.fingerprint,before.fingerprint);
  assert.deepEqual(measurement(data,{metric:'resolved',period:'2026-11',scope:['EAST','NORTH']}),other);
  assert.equal(before.current.perMille,760);
});

test('采集覆盖按真实要求区分完整、零样本与尚未提交',()=>{
  const data=makeExample();
  const board=collectionBoard(data,{period:'2026-11'});
  assert.equal(board.totals.expected,12);
  assert.equal(board.totals.received,7);
  assert.equal(board.totals.empty,1);
  assert.equal(board.totals.missing,5);
  const trial=collectionBoard(data,{period:'2026-11',metric:'inspected',scope:['EAST','NORTH']});
  assert.equal(trial.rows[0].complete,true);
  assert.equal(trial.rows[0].usable,true);
  assert.equal(trial.rows[0].cells[0].state,'empty');
  const noData=collectionBoard(data,{period:'2026-09',scope:['EAST']});
  assert.equal(noData.totals.missing,3);
  assert.equal(noData.totals.received,0);
  assert.ok(noData.rows.every(row=>!row.usable));
});

test('倒查已刊发引用与当前涉及范围并重构冻结值',()=>{
  const data=makeExample();
  const packet=data.statements.RECYCLE.published[0];
  const initial=reconstruct(data,packet);
  assert.equal(initial.identical,true);
  assert.equal(initial.current.perMille,760);
  assert.equal(initial.rows.length,4);
  save(data,{numerator:4});
  const old=revisionImpact(data,'EAST','reuse','2026-11',1);
  assert.equal(old.current,2);
  assert.equal(old.published[0].release,1);
  assert.equal(old.published[0].latest,true);
  assert.equal(old.drafts[0].reviewed,true);
  const next=revisionImpact(data,'EAST','reuse','2026-11',2);
  assert.equal(next.published.length,0);
  assert.equal(next.drafts[0].reviewed,false);
  assert.deepEqual(reconstruct(data,packet),initial);
  assert.throws(()=>revisionImpact(data,'EAST','reuse','2026-11',9),{code:'missing-source'});
});

test('同一指标的当前样本较少不能误认为改善来自未纳入网点',()=>{
  const data=makeExample();
  const original=measurement(data,selection);
  const candidate=measurement(data,{...selection,scope:['NORTH']});
  assert.equal(original.current.perMille,760);
  assert.equal(candidate.current.perMille,850);
  assert.equal(candidate.exactChange,50);
  assert.equal(original.exactChange,60);
  assert.notEqual(original.fingerprint,candidate.fingerprint);
  const missing=measurement(data,{...selection,scope:['EAST','NORTH','WEST']});
  assert.equal(missing.current.numerator,91);
  assert.equal(missing.current.denominator,120);
  assert.equal(missing.former.ready,false);
  assert.equal(missing.exactChange,null);
});

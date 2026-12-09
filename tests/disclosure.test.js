import test from 'node:test';
import assert from 'node:assert/strict';
import { makeExample } from '../edition/example.js';
import { empty } from '../edition/store.js';
import { submitSource } from '../evidence/source.js';
import { measurement } from '../evidence/measure.js';
import { assessDisclosure,publicDisclosure,packetDisclosure,publicPacket,publicVerification }
  from '../evidence/disclosure.js';
import { createStatement,propose,examine,issue } from '../edition/workflow.js';

const at='2026-12-09T08:00:00.000Z';
const save=(data,input)=>submitSource(data,{revision:1,summary:'合成台账',
  document:[input.site,input.metric,input.period].join('-').toUpperCase(),...input},'LIN',at);

function publish(data,id,selection,title='公开') {
  const claim=createStatement(data,{id,title,copy:'合成说明',...selection},'YAN',at);
  const fingerprint=measurement(data,claim.selection).fingerprint;
  propose(data,claim,{expected:claim.version,fingerprint,note:'送审'},'YAN',at);
  examine(data,claim,{expected:claim.version,fingerprint,verdict:'approve',note:'核校'},'ZHOU',at);
  issue(data,claim,{expected:claim.version,fingerprint,note:'刊发'},'LU',at);
  return claim.published.at(-1);
}

test('样本不少于 10 的网点可以公开精确综合值',()=>{
  const data=empty();
  save(data,{site:'EAST',metric:'reuse',period:'2026-11',numerator:64,denominator:100});
  save(data,{site:'NORTH',metric:'reuse',period:'2026-11',numerator:68,denominator:80});
  const facts=measurement(data,{metric:'reuse',period:'2026-11',scope:['EAST','NORTH']});
  const assessment=assessDisclosure(data,facts);
  assert.equal(assessment.exact,true);
  assert.equal(assessment.mode,'exact');
  assert.deepEqual(assessment.restricted,[]);
  assert.deepEqual(assessment.exposures,[]);
  assert.equal(assessment.current.numerator,132);
  assert.equal(assessment.current.denominator,180);
});

test('含样本少于 10 的网点时只公开区间摘要，精确值留在内部',()=>{
  const data=empty();
  save(data,{site:'EAST',metric:'reuse',period:'2026-11',numerator:68,denominator:80});
  save(data,{site:'NORTH',metric:'reuse',period:'2026-11',numerator:7,denominator:8});
  const facts=measurement(data,{metric:'reuse',period:'2026-11',scope:['EAST','NORTH']});
  assert.equal(facts.current.perMille,852);
  const assessment=assessDisclosure(data,facts);
  assert.equal(assessment.exact,false);
  assert.equal(assessment.mode,'range');
  assert.deepEqual(assessment.restricted.map(row=>row.site),['NORTH']);
  assert.ok(!('numerator' in assessment.current));
  assert.equal(assessment.current.range.low,760);
  assert.ok(assessment.current.range.low<=852&&assessment.current.range.high>=852);
  const shown=publicDisclosure(assessment);
  assert.equal(JSON.stringify(shown).includes('"numerator"'),false);
  assert.equal(JSON.stringify(shown).includes('"perMille"'),false);
});

test('已公开的大网点精确范围可与新综合值相减还原小网点，必须降级',()=>{
  const data=empty();
  save(data,{site:'EAST',metric:'reuse',period:'2026-11',numerator:60,denominator:100});
  save(data,{site:'EAST',metric:'reuse',period:'2026-10',numerator:50,denominator:100});
  save(data,{site:'NORTH',metric:'reuse',period:'2026-11',numerator:5,denominator:8});
  save(data,{site:'NORTH',metric:'reuse',period:'2026-10',numerator:4,denominator:8});
  const east=publish(data,'EASTONLY',{metric:'reuse',period:'2026-11',baseline:'2026-10',scope:['EAST']});
  assert.equal(east.numbers.current.perMille,600);
  const facts=measurement(data,{metric:'reuse',period:'2026-11',baseline:'2026-10',
    scope:['EAST','NORTH']});
  const assessment=assessDisclosure(data,facts);
  assert.equal(assessment.exact,false);
  assert.equal(assessment.exposures.length,2);
  assert.deepEqual(assessment.exposures[0].scope,['NORTH']);
  assert.deepEqual(assessment.exposures[0].releases.map(row=>row.id),['EASTONLY']);
  assert.deepEqual(assessment.prior.map(row=>row.id),['EASTONLY']);
});

test('与已公开区间重叠时同样不公开精确值，并列出需先评估的公开范围',()=>{
  const data=empty();
  save(data,{site:'EAST',metric:'reuse',period:'2026-11',numerator:64,denominator:100});
  save(data,{site:'NORTH',metric:'reuse',period:'2026-11',numerator:68,denominator:80});
  save(data,{site:'WEST',metric:'reuse',period:'2026-11',numerator:15,denominator:20});
  publish(data,'NORTHONLY',{metric:'reuse',period:'2026-11',scope:['NORTH']});
  const facts=measurement(data,{metric:'reuse',period:'2026-11',scope:['EAST','NORTH']});
  const assessment=assessDisclosure(data,facts);
  assert.equal(assessment.exact,true);
  assert.deepEqual(assessment.prior.map(row=>row.id),['NORTHONLY']);
  const wider=measurement(data,{metric:'reuse',period:'2026-11',scope:['EAST','WEST']});
  save(data,{site:'WEST',metric:'reuse',period:'2026-11',numerator:15,denominator:20});
  const shared=assessDisclosure(data,measurement(data,{metric:'reuse',period:'2026-11',
    scope:['EAST','NORTH','WEST']}));
  assert.deepEqual(shared.prior.map(row=>row.id),['NORTHONLY']);
  assert.equal(wider.ready,true);
});

test('刊发凭证与公开复核入口都不返回小样本精确值',()=>{
  const data=empty();
  save(data,{site:'EAST',metric:'reuse',period:'2026-11',numerator:64,denominator:100});
  save(data,{site:'WEST',metric:'reuse',period:'2026-11',numerator:5,denominator:8});
  const packet=publish(data,'SMALL',{metric:'reuse',period:'2026-11',scope:['EAST','WEST']});
  assert.equal(packet.numbers.current.numerator,69);
  const publicPacketView=publicPacket(data,packet);
  assert.equal(publicPacketView.disclosure.exact,false);
  assert.equal(publicPacketView.numbers.current.mode,'range');
  assert.equal('numerator' in publicPacketView.numbers.current,false);
  const check=publicVerification({
    id:'SMALL',release:1,identical:true,
    rows:[
      {site:'EAST',period:'2026-11',revision:1,recorded:at,numerator:64,denominator:100},
      {site:'WEST',period:'2026-11',revision:1,recorded:at,numerator:5,denominator:8},
    ],
    current:{period:'2026-11',numerator:69,denominator:108,perMille:639,empty:[]},
    former:null,exactChange:null,
  });
  assert.equal(check.identical,true);
  assert.equal(check.disclosure.exact,false);
  assert.deepEqual(check.internalKeys,['WEST/2026-11/1']);
  assert.equal(check.rows[1].numerator,undefined);
  assert.equal(check.rows[0].numerator,64);
});

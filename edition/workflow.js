import { key, content, integer, verify, itemOf } from '../evidence/contract.js';
import { normalizeSelection, measurement, publicNumbers } from '../evidence/measure.js';
import { assessDisclosure, publicDisclosure } from '../evidence/disclosure.js';

export const reviewStates=['draft','review','approved','published'];

export function statementOf(data,id) {
  key(id,'声明');
  return itemOf(data.statements,id,'声明');
}

function checkVersion(statement,input) {
  const expected=integer(input.expected,'声明所见版本',1);
  verify(statement.version===expected,'statement-moved','声明内容或办理状态已经变化',409,{version:statement.version});
}

function record(statement,event,actor,at,note) {
  statement.history.push({ event,actor,at,note });
  statement.version++;
  return statement;
}

export function createStatement(data,input,actor,at) {
  const id=key(input.id,'声明');
  verify(!data.statements[id],'statement-exists','已存在相同声明号',409);
  const statement={
    id,title:content(input.title,'拟声明标题',84),copy:content(input.copy,'业务说明',650),
    selection:normalizeSelection(input),version:0,history:[],state:'draft',
    baselinePacket:null,review:null,published:[],
  };
  data.statements[id]=statement;
  return record(statement,'drafted',actor,at,'建立声明');
}

export function reviseStatement(statement,input,actor,at) {
  checkVersion(statement,input);
  verify(statement.state==='draft','not-editable','只有草稿可以修改',409);
  statement.title=content(input.title,'拟声明标题',84);
  statement.copy=content(input.copy,'业务说明',650);
  statement.selection=normalizeSelection(input);
  return record(statement,'edited',actor,at,'修改拟发布内容');
}

export function propose(data,statement,input,actor,at) {
  checkVersion(statement,input);
  verify(statement.state==='draft','not-draft','当前不属于可提交草稿',409);
  const facts=measurement(data,statement.selection);
  verify(facts.ready,'not-ready','存在未提交数据或某一期没有纳入样本，不能送审',409);
  verify(input.fingerprint===facts.fingerprint,'facts-moved','材料已经变化，请重看',409);
  const disclosure=assessDisclosure(data,facts);
  statement.baselinePacket=publicNumbers(facts);
  statement.review={ by:null,assessment:null,fingerprint:facts.fingerprint,
    disclosure:publicDisclosure(disclosure),disclosureFingerprint:disclosure.fingerprint };
  statement.state='review';
  return record(statement,'proposed',actor,at,content(input.note,'送审说明'));
}

export function examine(data,statement,input,actor,at) {
  checkVersion(statement,input);
  verify(statement.state==='review','not-review','当前没有等候审查的内容',409);
  verify(['approve','return'].includes(input.verdict),'verdict','请选择通过或退回');
  const facts=measurement(data,statement.selection);
  if (input.verdict==='approve') {
    verify(facts.ready && facts.fingerprint===statement.review.fingerprint
      && input.fingerprint===facts.fingerprint,'facts-moved','送审后的材料有变化，请退回重提',409);
    const disclosure=assessDisclosure(data,facts);
    verify(statement.review.disclosureFingerprint===disclosure.fingerprint,
      'disclosure-moved','期间出现了新的公开范围，披露条件已经变化，请退回重评',409);
    statement.state='approved';
    statement.review.by=actor;
    statement.review.assessment=content(input.note,'审校说明');
    statement.review.disclosure=publicDisclosure(disclosure);
    statement.review.disclosureFingerprint=disclosure.fingerprint;
  } else {
    statement.state='draft';
    statement.review=null;
    statement.baselinePacket=null;
  }
  return record(statement,input.verdict==='approve'?'approved':'returned',actor,at,content(input.note,'审校说明'));
}

export function issue(data,statement,input,actor,at) {
  checkVersion(statement,input);
  verify(statement.state==='approved','not-approved','尚没有可发布的已核校稿',409);
  const fresh=measurement(data,statement.selection);
  verify(fresh.ready && fresh.fingerprint===statement.review.fingerprint
    && input.fingerprint===fresh.fingerprint,'facts-moved','审校后的证据已更新，不能发布',409);
  const disclosure=assessDisclosure(data,fresh);
  verify(statement.review.disclosureFingerprint===disclosure.fingerprint,
    'disclosure-moved','公开披露条件已经变化，需要重新核校',409);
  const previous=statement.published.at(-1);
  const packet={
    id:statement.id,release:(previous?.release??0)+1,previous:previous?.release??null,
    title:statement.title,copy:statement.copy,numbers:statement.baselinePacket,
    fingerprint:fresh.fingerprint,reviewer:statement.review.by,editor:actor,at,
    disclosure:statement.review.disclosure,
    note:content(input.note,'发布时间说明'),
  };
  statement.published.push(packet);
  statement.state='published';
  return record(statement,'issued',actor,at,packet.note);
}

export function reopen(statement,input,actor,at) {
  checkVersion(statement,input);
  verify(['published','approved'].includes(statement.state),'not-reopen','该声明尚不能启动修订',409);
  statement.state='draft';
  statement.review=null;
  statement.baselinePacket=null;
  return record(statement,'reopened',actor,at,content(input.note,'修订原因'));
}

export function reviewView(data,statement) {
  const facts=measurement(data,statement.selection);
  const disclosure=assessDisclosure(data,facts);
  const approved=Boolean(statement.review?.disclosureFingerprint);
  const needsRecheck=Boolean(statement.review&&(statement.review.fingerprint!==facts.fingerprint
    ||(approved&&statement.review.disclosureFingerprint!==disclosure.fingerprint)));
  return { statement,facts,disclosure,
    public:publicDisclosure(disclosure),needsRecheck };
}

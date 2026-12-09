import { registry,published } from './publication.js';
import { month, verify } from '../evidence/contract.js';
import { packetDisclosure, publicVerification } from '../evidence/disclosure.js';
const INTERNAL='仅供内部核查';

function field(value) {
  const plain=String(value??'').replace(/[\r\n\t]/g,' ');
  return /^[=+@-]/.test(plain)?"'"+plain:plain;
}

function sample(row) {
  if(row.disclosure.exact) {
    return [row.disclosure.current.numerator,row.disclosure.current.denominator,
      row.disclosure.current.perMille];
  }
  const range=row.disclosure.current?.range;
  return ['区间',range?range.low/10+'–'+range.high/10+'%':'—','—'];
}

export function publicRegister(data,filter) {
  const since=filter.since ? month(filter.since) : null;
  const until=filter.until ? month(filter.until) : null;
  verify(!since||!until||since<=until,'interval','起始月份不可晚于终止月份');
  const entries=registry(data,{metric:filter.metric}).filter(row=>
    (!since||row.period>=since)&&(!until||row.period<=until));
  return {since,until,metric:filter.metric??null,entries:entries.map(row=>{
    const {packet}=published(data,row.id,row.release);
    return {...row,scope:packet.numbers.selection.scope,
      numerator:row.disclosure.exact?packet.numbers.current.numerator:null,
      denominator:row.disclosure.exact?packet.numbers.current.denominator:null,
      baseline:packet.numbers.selection.baseline};
  })};
}

export function registerTSV(book) {
  const header=['声明号','刊发号','标题','指标','期间','纳入网点','分子','分母','千分比','公开状态'];
  const rows=book.entries.map(row=>[
    row.id,row.release,row.title,row.metric,row.period,row.scope.join('、'),
    ...sample(row),row.status,
  ]);
  return [header,...rows].map(row=>row.map(field).join('\t')).join('\n')+'\n';
}

export function citationTSV(check) {
  const header=['声明','刊发号','网点','月份','文件','来源版','分子','分母','入档时间'];
  const publicCheck=check.disclosure?check:publicVerification(check);
  const rows=publicCheck.rows.map(row=>[
    publicCheck.id,publicCheck.release,row.site,row.period,row.document,row.revision,
    row.internalOnly?INTERNAL:row.numerator,row.internalOnly?INTERNAL:row.denominator,row.recorded,
  ]);
  return [header,...rows].map(row=>row.map(field).join('\t')).join('\n')+'\n';
}

export function progressTSV(coverage) {
  const header=['采集月份','指标','网点','状态','来源版','分子','分母','来源文件'];
  const rows=coverage.rows.flatMap(row=>row.cells.map(cell=>[
    coverage.period,row.metric,cell.site,cell.state,cell.source?.revision,
    cell.source?.numerator,cell.source?.denominator,cell.source?.document,
  ]));
  return [header,...rows].map(row=>row.map(field).join('\t')).join('\n')+'\n';
}

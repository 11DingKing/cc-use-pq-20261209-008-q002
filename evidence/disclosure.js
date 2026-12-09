import { createHash } from 'node:crypto';
import { sites } from './contract.js';
import { activeSource } from './source.js';

// 公开披露规则：样本（分母）少于 10 的网点不得公布精确实测规模与结果。
export const exactMinimum=10;
// 对外区间按千分比向外对齐到 0.1 个百分点。
export const rangeBucket=10;

const restrictedSource=source=>Boolean(source)&&source.denominator>0&&source.denominator<exactMinimum;

function sourceFor(data,metric,ref) {
  return (data.sources[[ref.site,metric,ref.period].join('/')]??[])
    .find(row=>row.revision===ref.revision&&row.document===ref.document)??null;
}

function blockRange(block) {
  if(!block) return null;
  const restricted=block.rows.filter(row=>restrictedSource(row.source));
  if(!restricted.length) return null;
  const known=block.rows.filter(row=>row.source
    &&(row.source.denominator===0||row.source.denominator>=exactMinimum));
  const numerator=known.reduce((sum,row)=>sum+(row.source?.numerator??0),0);
  const denominator=known.reduce((sum,row)=>sum+(row.source?.denominator??0),0);
  const slack=restricted.length*(exactMinimum-1);
  const low=Math.floor(numerator*1000/(denominator+slack));
  const high=Math.ceil((numerator+slack)*1000/(denominator+slack));
  return {
    low:Math.max(0,Math.floor(low/rangeBucket)*rangeBucket),
    high:Math.min(1000,Math.ceil(high/rangeBucket)*rangeBucket),
  };
}

function summarize(block,range) {
  if(!block) return null;
  if(range) return {mode:'range',period:block.period,empty:block.empty,range};
  return {
    mode:'exact',period:block.period,numerator:block.numerator,denominator:block.denominator,
    perMille:block.perMille,empty:block.empty,
  };
}

function changeRange(current,former) {
  if(!current||!former) return null;
  if(current.mode!=='range'&&former.mode!=='range') return null;
  const bounds=block=>block.mode==='range'?[block.range.low,block.range.high]:[block.perMille,block.perMille];
  const [currentLow,currentHigh]=bounds(current);
  const [formerLow,formerHigh]=bounds(former);
  if(currentLow===null||currentHigh===null||formerLow===null||formerHigh===null) return null;
  return {
    low:Math.floor((currentLow-formerHigh)/rangeBucket)*rangeBucket,
    high:Math.ceil((currentHigh-formerLow)/rangeBucket)*rangeBucket,
  };
}

const setKey=scope=>scope.slice().sort().join('/');
const isSubset=(small,large)=>small.every(site=>large.includes(site));
const isDisjoint=(a,b)=>a.every(site=>!b.includes(site));

function mergeOrigins(...origins) {
  const seen=new Map();
  for(const origin of origins) for(const item of origin) if(!seen.has(item.key)) seen.set(item.key,item);
  return [...seen.values()];
}

// 已刊发版本里每个月份块的公开范围、规模与当时取用的来源。
export function packetBlocks(data,packet) {
  const selection=packet.numbers.selection;
  const blocks=[];
  for(const block of [packet.numbers.current,packet.numbers.former]) {
    if(!block) continue;
    const small=packet.numbers.references
      .filter(ref=>ref.period===block.period)
      .map(ref=>sourceFor(data,selection.metric,ref))
      .filter(source=>restrictedSource(source))
      .map(source=>source.site);
    blocks.push({
      period:block.period,scope:selection.scope.slice().sort(),
      numerator:block.numerator,denominator:block.denominator,small,
      label:{key:'P'+packet.id+'/'+packet.release+'/'+block.period,
        id:packet.id,release:packet.release,period:block.period},
    });
  }
  return blocks;
}

function priorExact(data,metric,period) {
  const rows=[];
  for(const statement of Object.values(data.statements)) {
    for(const packet of statement.published) {
      if(packet.numbers.selection.metric!==metric) continue;
      if(packet.disclosure&&packet.disclosure.exact===false) continue;
      for(const block of packetBlocks(data,packet)) {
        if(block.period===period) rows.push(block);
      }
    }
  }
  return rows;
}

function priorTouching(data,metric,periods,scope) {
  const result=[];
  for(const statement of Object.values(data.statements)) {
    for(const packet of statement.published) {
      if(packet.numbers.selection.metric!==metric) continue;
      const overlap=packet.numbers.selection.scope.filter(site=>scope.includes(site));
      const relevant=packetBlocks(data,packet).filter(block=>periods.includes(block.period));
      if(overlap.length&&relevant.length) {
        result.push({id:packet.id,release:packet.release,
          scope:packet.numbers.selection.scope.slice().sort(),
          periods:[...new Set(relevant.map(block=>block.period))]});
      }
    }
  }
  return result;
}

// 用已公开的精确集合运算（并、差）推演：若样本少于 10 的网点规模或结果
// 能与已公开精确值组合还原，则该次刊发会间接泄露，公开必须降级为区间摘要。
function findExposures(prior,scope,restricted,candidate) {
  const known=new Map();
  const add=(set,value,origin)=>{
    if(!set.length) return false;
    const key=setKey(set);
    const existing=known.get(key);
    if(!existing) {
      known.set(key,{scope:[...set].sort(),value:{...value},origin});
      return true;
    }
    if(existing.value.numerator===value.numerator&&existing.value.denominator===value.denominator) {
      const merged=mergeOrigins(existing.origin,origin);
      if(merged.length!==existing.origin.length) {
        existing.origin=merged;
        return true;
      }
    }
    return false;
  };
  for(const block of prior) {
    if(block.small.length||!isSubset(block.scope,scope)) continue;
    add(block.scope,{numerator:block.numerator,denominator:block.denominator},[block.label]);
  }
  const currentOrigin=[{key:'CURRENT',id:null,release:null,period:candidate.period}];
  add(scope,{numerator:candidate.numerator,denominator:candidate.denominator},currentOrigin);
  let changed=true;
  while(changed) {
    changed=false;
    const entries=[...known.values()];
    for(const first of entries) {
      for(const second of entries) {
        if(first===second) continue;
        const origin=mergeOrigins(first.origin,second.origin);
        if(first.scope.length<second.scope.length&&isSubset(first.scope,second.scope)) {
          const value={
            numerator:second.value.numerator-first.value.numerator,
            denominator:second.value.denominator-first.value.denominator,
          };
          if(value.numerator>=0&&value.denominator>=0) {
            changed=add(second.scope.filter(site=>!first.scope.includes(site)),value,origin)||changed;
          }
        }
        if(isDisjoint(first.scope,second.scope)) {
          const value={
            numerator:first.value.numerator+second.value.numerator,
            denominator:first.value.denominator+second.value.denominator,
          };
          changed=add([...first.scope,...second.scope],value,origin)||changed;
        }
      }
    }
  }
  const exposures=[];
  for(const row of known.values()) {
    if(!row.scope.length||!row.scope.every(site=>restricted.has(site))) continue;
    if(!row.origin.some(item=>item.key==='CURRENT')) continue;
    const releases=row.origin.filter(item=>item.key!=='CURRENT');
    if(!releases.length) continue;
    exposures.push({
      period:candidate.period,scope:row.scope,
      releases:releases.map(({id,release,period})=>({id,release,period})),
      reason:'与已公开的精确值相减可还原样本少于 10 的网点',
    });
  }
  return exposures;
}

function cellRows(facts) {
  const rows=[];
  for(const block of [facts.current,facts.former]) {
    if(!block) continue;
    for(const row of block.rows) {
      rows.push({
        site:row.site,title:row.title,period:block.period,status:row.status,
        numerator:row.source?.numerator??null,denominator:row.source?.denominator??null,
        restricted:restrictedSource(row.source),
      });
    }
  }
  return rows;
}

// 送审与发布前的公开披露核校。四类结论都会阻止精确公开：
// 1. 本次范围里直接包含样本少于 10 的有效网点；
// 2. 本次精确综合值可与已刊发的精确范围做集合运算，还原出该网点；
// 3. 同期已刊发范围有重叠，需先通过本次披露评估；
// 4. 任一时期或任一相关来源不可精确公开。
export function assessDisclosure(data,facts) {
  const selection=facts.selection;
  const scope=selection.scope.slice().sort();
  const cells=cellRows(facts);
  const restricted=cells.filter(row=>row.restricted);
  const exposures=[];
  for(const block of [facts.current,facts.former]) {
    if(!block) continue;
    const small=new Set(block.rows.filter(row=>restrictedSource(row.source)).map(row=>row.site));
    if(!small.size) continue;
    exposures.push(...findExposures(priorExact(data,selection.metric,block.period),scope,small,
      {period:block.period,numerator:block.numerator,denominator:block.denominator}));
  }
  const current=summarize(facts.current,blockRange(facts.current));
  const former=summarize(facts.former,blockRange(facts.former));
  const exact=Boolean(current?.mode==='exact'&&(!former||former.mode==='exact')
    &&exposures.length===0&&restricted.length===0);
  const summary={
    version:1,threshold:exactMinimum,mode:exact?'exact':'range',exact,ready:facts.ready,
    current,former,
    exactChange:exact?facts.exactChange:null,
    changeRange:exact?null:changeRange(current,former),
    notice:exact
      ? '所有纳入网点样本不少于 '+exactMinimum+'，可以公开精确综合值。'
      : '样本少于 '+exactMinimum+' 或可由已公开值推算出该范围时，不公开精确实测规模与结果；本声明只发布经审校的区间摘要，网点明细仅供内部核查。',
    cells,restricted,
    prior:priorTouching(data,selection.metric,
      [facts.current?.period,facts.former?.period].filter(Boolean),scope),
    exposures,
  };
  summary.fingerprint=createHash('sha256').update(JSON.stringify([
    selection,summary.mode,summary.current,summary.former,summary.restricted,summary.exposures,
    summary.prior,
  ])).digest('hex');
  return summary;
}

export function publicDisclosure(assessment) {
  if(!assessment) return null;
  return {
    threshold:assessment.threshold,mode:assessment.mode,exact:assessment.exact,
    current:assessment.current,former:assessment.former,
    exactChange:assessment.exact?assessment.exactChange:null,
    changeRange:assessment.exact?null:assessment.changeRange,
    notice:assessment.notice,
  };
}

function blockFromPacket(data,selection,references,numbers,period) {
  if(!period||!numbers) return null;
  const rows=selection.scope.map(site=>({site,title:sites[site],source:null,status:'missing'}));
  for(const ref of references??[]) {
    if(ref.period!==period) continue;
    const row=rows.find(item=>item.site===ref.site);
    if(row) {
      row.source=sourceFor(data,selection.metric,ref);
      row.status=row.source?(row.source.denominator?'included':'empty'):'missing';
    }
  }
  return {
    period,rows,empty:numbers.empty??rows.filter(row=>row.status==='empty').map(row=>row.site),
    ready:true,numerator:numbers.numerator,denominator:numbers.denominator,
    perMille:numbers.perMille,
  };
}

// 已刊发版本按当时冻结的分子分母重新判断。旧包本身不会因规则加入而改写，
// 但样本少于 10 的网点同样不得出现在公开页、公开凭证和复核入口。
export function packetDisclosure(data,packet) {
  const selection=packet.numbers.selection;
  const current=blockFromPacket(data,selection,packet.numbers.references,
    packet.numbers.current,packet.numbers.current?.period);
  const former=blockFromPacket(data,selection,packet.numbers.references,
    packet.numbers.former,packet.numbers.former?.period);
  const currentSummary=summarize(current,blockRange(current));
  const formerSummary=summarize(former,blockRange(former));
  const restricted=[current,former].filter(Boolean).flatMap(block=>block.rows
    .filter(row=>restrictedSource(row.source))
    .map(row=>({site:row.site,period:block.period,numerator:row.source.numerator,
      denominator:row.source.denominator})));
  const exact=Boolean(currentSummary?.mode==='exact'&&(!formerSummary||formerSummary.mode==='exact')
    &&restricted.length===0);
  return {
    version:1,threshold:exactMinimum,mode:exact?'exact':'range',exact,
    current:currentSummary,former:formerSummary,
    exactChange:exact?packet.numbers.exactChange:null,
    changeRange:exact?null:changeRange(currentSummary,formerSummary),restricted,
    notice:exact
      ? '所有纳入网点样本不少于 '+exactMinimum+'，可以公开精确综合值。'
      : '样本少于 '+exactMinimum+' 或可由已公开值推算出该范围时，不公开精确实测规模与结果；本声明只发布经审校的区间摘要，网点明细仅供内部核查。',
  };
}

export function publicPacket(data,packet) {
  const disclosure=packetDisclosure(data,packet);
  const shown=publicDisclosure(disclosure);
  if(disclosure.exact) {
    const numbers={...packet.numbers,current:disclosure.current,former:disclosure.former,disclosure:shown};
    return {...packet,numbers,disclosure:shown};
  }
  const numbers={...packet.numbers,current:disclosure.current,former:disclosure.former,
    exactChange:null,changeRange:disclosure.changeRange,disclosure:shown};
  return {...packet,numbers,disclosure:shown};
}

// 复核入口：原稿证据对内部仍可逐条核对；公开返回不显示小样本网点的精确实测值。
export function publicVerification(check) {
  if(check.internalKeys) return check;
  const hidden=check.rows.filter(row=>row.denominator>0&&row.denominator<exactMinimum);
  if(!hidden.length) {
    return {...check,disclosure:{threshold:exactMinimum,mode:'exact',exact:true,
      notice:'所有来源样本不少于 '+exactMinimum+'，可核对精确原值。'}};
  }
  const rows=check.rows.map(row=>hidden.includes(row)
    ? {site:row.site,period:row.period,revision:row.revision,recorded:row.recorded,
      document:row.document,internalOnly:true}
    : row);
  const block=period=>{
    const numbers=[check.current,check.former].find(item=>item?.period===period);
    if(!numbers) return null;
    return {
      period,
      rows:check.rows.filter(row=>row.period===period).map(row=>({
        site:row.site,title:sites[row.site],status:row.denominator?'included':'empty',
        source:{numerator:row.numerator,denominator:row.denominator},
      })),
      empty:numbers.empty,ready:true,
      numerator:numbers.numerator,denominator:numbers.denominator,perMille:numbers.perMille,
    };
  };
  const current=summarize(block(check.current?.period),blockRange(block(check.current?.period)));
  const former=check.former?summarize(block(check.former.period),blockRange(block(check.former.period))):null;
  const exact=current?.mode==='exact'&&(!former||former.mode==='exact');
  return {...check,rows,
    current,former,
    exactChange:exact?check.exactChange:null,
    changeRange:exact?null:changeRange(current,former),
    disclosure:{threshold:exactMinimum,mode:exact?'exact':'range',exact,
      notice:exact?'可核对精确原值。'
        :'原稿证据已核对；样本少于 '+exactMinimum+' 的精确规模与结果仅供内部核查。'},
    internalKeys:hidden.map(row=>row.site+'/'+row.period+'/'+row.revision),
  };
}

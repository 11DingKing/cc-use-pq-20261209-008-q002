import { people, sites, metrics, person, verify } from '../evidence/contract.js';
import { measurement } from '../evidence/measure.js';
import { submitSource, sourceHistory, sourceList } from '../evidence/source.js';
import { createStatement, reviseStatement, propose, examine, issue, reopen, statementOf,
  reviewStates, reviewView } from './workflow.js';
import { registry, published, publishedInternal, difference } from './publication.js';
import { collectionBoard,revisionImpact } from '../evidence/coverage.js';
import { publicRegister } from './export.js';
import { openWork } from './assessment.js';
import { reconstruct } from '../evidence/reconstruct.js';
import { assessDisclosure, publicDisclosure, publicPacket, publicVerification } from '../evidence/disclosure.js';

function draftRows(data,filter) {
  if(filter) verify(reviewStates.includes(filter),'state','未知审校状态');
  return Object.values(data.statements).filter(row=>!filter||row.state===filter).map(row=>{
    const info=reviewView(data,row);
    return { id:row.id,title:row.title,period:row.selection.period,metric:row.selection.metric,
      state:row.state,version:row.version,ready:info.facts.ready,stale:info.needsRecheck,
      released:row.published.at(-1)?.release??null };
  }).sort((a,b)=>a.id.localeCompare(b.id));
}

export class Office {
  constructor(archive) { this.archive=archive; }
  catalog() { return {sites,metrics,people}; }
  record(input) {
    person(input.actor,'source');
    return this.archive.change('source',input,(data,at)=>submitSource(data,input,input.actor,at));
  }
  sources(search) { return this.archive.read(data=>sourceList(data,search)); }
  source(site,metric,period) {
    return this.archive.read(data=>sourceHistory(data,site,metric,period));
  }
  collection(input) { return this.archive.read(data=>collectionBoard(data,input)); }
  impact(site,metric,period,revision) { return this.archive.read(data=>revisionImpact(data,site,metric,period,revision)); }
  register(input) { return this.archive.read(data=>publicRegister(data,input)); }
  preview(selection) { return this.archive.read(data=>measurement(data,selection)); }
  measure(selection) { return this.evaluate(selection); }
  statements(filter=null) {
    return this.archive.read((data,epoch)=>({rows:draftRows(data,filter),epoch,summary:openWork(data)}));
  }
  statement(id) { return this.archive.read(data=>reviewView(data,statementOf(data,id))); }
  evaluate(selection) {
    return this.archive.read(data=>{
      const facts=measurement(data,selection);
      const disclosure=assessDisclosure(data,facts);
      return {facts,disclosure,public:publicDisclosure(disclosure)};
    });
  }
  write(input) {
    person(input.actor,'editor');
    return this.archive.change('draft',input,(data,at)=>({statement:createStatement(data,input,input.actor,at)}));
  }
  action(id,action,input) {
    const owners={edit:'editor',propose:'editor',review:'reviewer',publish:'release',reopen:'editor'};
    verify(Object.hasOwn(owners,action),'action','没有该步骤',404);
    person(input.actor,owners[action]);
    return this.archive.change(action+'/'+id,input,(data,at)=>{
      const state=statementOf(data,id);
      let next;
      if(action==='edit') next=reviseStatement(state,input,input.actor,at);
      if(action==='propose') next=propose(data,state,input,input.actor,at);
      if(action==='review') next=examine(data,state,input,input.actor,at);
      if(action==='publish') next=issue(data,state,input,input.actor,at);
      if(action==='reopen') next=reopen(state,input,input.actor,at);
      return {statement:next};
    });
  }
  directory(search) { return this.archive.read(data=>registry(data,search)); }
  release(id,version) {
    return this.archive.read(data=>{
      const result=published(data,id,version);
      return {...result,packet:publicPacket(data,result.packet)};
    });
  }
  internalRelease(id,version) { return this.archive.read(data=>publishedInternal(data,id,version)); }
  verifyRelease(id,version) {
    return this.archive.read(data=>reconstruct(data,publishedInternal(data,id,version).packet));
  }
  publicVerification(id,version) {
    return this.archive.read(data=>publicVerification(
      reconstruct(data,publishedInternal(data,id,version).packet)));
  }
  compare(id,prior,next) { return this.archive.read(data=>difference(data,id,prior,next)); }
}

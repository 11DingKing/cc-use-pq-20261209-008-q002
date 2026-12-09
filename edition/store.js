import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { key, verify } from '../evidence/contract.js';
import { identity } from '../evidence/source.js';
import { reconstruct } from '../evidence/reconstruct.js';
import { packetDisclosure, publicDisclosure } from '../evidence/disclosure.js';

export function empty() {
  return { schema:1,sources:{},statements:{} };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value===null||typeof value!=='object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(name=>[name,canonical(value[name])]));
}

export function validate(data) {
  const fact=(ok,section)=>verify(ok,'store-invariant','档案不一致 · '+section,500);
  fact(data?.schema===1&&data.sources&&data.statements,'数据格式');
  for (const [id,entries] of Object.entries(data.sources)) {
    fact(entries.length>0,'采集历史 '+id);
    let prior=0;
    for (const row of entries) {
      fact(identity(row.site,row.metric,row.period)===id&&row.revision>prior,'采集版次 '+id);
      fact(Number.isSafeInteger(row.numerator)&&Number.isSafeInteger(row.denominator)
        &&row.numerator>=0&&row.numerator<=row.denominator,'来源计数 '+id);
      prior=row.revision;
    }
  }
  function references(numbers) {
    for (const ref of numbers.references) {
      const id=identity(ref.site,numbers.selection.metric,ref.period);
      fact(data.sources[id]?.some(row=>row.revision===ref.revision&&row.document===ref.document),'公开引用 '+id);
    }
  }
  for (const [id,statement] of Object.entries(data.statements)) {
    fact(statement.id===id&&statement.version===statement.history.length,'审校流程 '+id);
    if (statement.state!=='draft') {
      fact(statement.review?.fingerprint&&statement.baselinePacket,'已送审事实 '+id);
      if (statement.state==='approved') {
        fact(statement.review.disclosureFingerprint,'审校披露结论 '+id);
      }
      references(statement.baselinePacket);
    }
    let version=0;
    for (const packet of statement.published) {
      fact(packet.id===id&&packet.previous===(version||null)&&packet.release===++version,'刊发链 '+id);
      fact(packet.reviewer&&packet.fingerprint,'公开审校 '+id);
      references(packet.numbers);
      fact(reconstruct(data,packet).identical,'公开统计与原证不符 '+id);
      fact(packet.disclosure===undefined||JSON.stringify(packet.disclosure)===JSON.stringify(
        publicDisclosure(packetDisclosure(data,packet))),'公开披露副本 '+id);
    }
  }
}

export class Archive {
  constructor(file, seed=empty, clock=()=>new Date()) {
    this.clock=clock;
    if (file!==':memory:') mkdirSync(dirname(file),{recursive:true});
    this.db=new DatabaseSync(file);
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS workspace (
        id INTEGER PRIMARY KEY CHECK (id=1), epoch INTEGER NOT NULL, state TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS receipts (
        actor TEXT NOT NULL, key TEXT NOT NULL, signature TEXT NOT NULL, epoch INTEGER NOT NULL, result TEXT NOT NULL,
        PRIMARY KEY (actor,key)
      ) STRICT;
    `);
    if (!this.db.prepare('SELECT 1 FROM workspace WHERE id=1').get()) {
      const initial=seed();
      validate(initial);
      this.db.prepare('INSERT OR IGNORE INTO workspace VALUES(1,0,?)').run(JSON.stringify(initial));
    }
    validate(JSON.parse(this.record().state));
  }

  record() {
    return this.db.prepare('SELECT epoch,state FROM workspace WHERE id=1').get();
  }

  read(derive) {
    const { epoch,state }=this.record();
    return derive(JSON.parse(state),epoch);
  }

  change(operation,body,mutate) {
    const actor=key(body.actor,'操作者');
    const receipt=key(body.request,'流水');
    const signature=JSON.stringify(canonical([operation,body]));
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const saved=this.db.prepare('SELECT signature,epoch,result FROM receipts WHERE actor=? AND key=?').get(actor,receipt);
      if (saved) {
        verify(saved.signature===signature,'request-conflict','此流水已经用于另一个提交',409);
        this.db.exec('COMMIT');
        return { ...JSON.parse(saved.result),epoch:saved.epoch,replayed:true };
      }
      const current=this.record();
      const state=JSON.parse(current.state);
      const timestamp=this.clock().toISOString();
      const result=mutate(state,timestamp);
      const next=current.epoch+1;
      validate(state);
      this.db.prepare('UPDATE workspace SET state=?,epoch=? WHERE id=1').run(JSON.stringify(state),next);
      this.db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?)').run(actor,receipt,signature,next,JSON.stringify(result));
      this.db.exec('COMMIT');
      return { ...result,epoch:next,replayed:false };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close() {
    this.db.close();
  }
}

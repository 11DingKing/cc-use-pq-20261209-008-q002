import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FactError, verify } from '../evidence/contract.js';
import { shell, home, publicView, officeHome } from './templates.js';
import { registerTSV,citationTSV,progressTSV } from '../edition/export.js';

function send(response,status,body,type='application/json; charset=utf-8',heads={}) {
  response.writeHead(status,{ 'content-type':type,'cache-control':'no-store',...heads });
  response.end(type.startsWith('application/json')?JSON.stringify(body):body);
}
async function fields(request) {
  verify(request.headers['content-type']?.split(';')[0]==='application/json','input-format','提交须是 JSON',415);
  const bytes=[];
  let size=0;
  for await(const part of request) {
    size+=part.length;
    verify(size<=32768,'input-length','输入过长',413);
    bytes.push(part);
  }
  let value;
  try { value=JSON.parse(Buffer.concat(bytes)); }
  catch { throw new FactError('bad-json','不能解析 JSON',400); }
  verify(value&&typeof value==='object'&&!Array.isArray(value),'input','需提交 JSON 对象',400);
  return value;
}
function version(input) {
  if(input===undefined) return null;
  verify(/^\d{1,6}$/.test(input)&&Number(input)>0,'release','刊发号无效');
  return Number(input);
}
const query=url=>Object.fromEntries(url.searchParams);
async function api(request,url,office,response) {
  const path=url.pathname.slice(5).split('/').map(decodeURIComponent);
  const [area,id,action]=path;
  const filter=query(url);
  const body=request.method==='POST'?await fields(request):null;
  if(request.method==='GET') {
    if(area==='catalog'&&path.length===1) return office.catalog();
    if(area==='collection'&&path.length===1) {
      const result=office.collection(filter);
      if(filter.download==='1') {
        send(response,200,progressTSV(result),'text/tab-separated-values; charset=utf-8',{
          'content-disposition':'attachment; filename="collection.tsv"',
        });
        return;
      }
      return result;
    }
    if(area==='impact'&&path.length===1) return office.impact(filter.site,filter.metric,filter.period,version(filter.revision));
    if(area==='register'&&path.length===1) {
      const result=office.register(filter);
      if(filter.download==='1') {
        send(response,200,registerTSV(result),'text/tab-separated-values; charset=utf-8',
          {'content-disposition':'attachment; filename="register.tsv"'});
        return;
      }
      return result;
    }
    if(area==='sources'&&path.length===1) {
      if(filter.history==='1') return office.source(filter.site,filter.metric,filter.period);
      return office.sources(filter);
    }
    if(area==='work'&&path.length===1) return office.statements(filter.state);
    if(area==='work'&&path.length===2) return office.statement(id);
    if(area==='public'&&path.length===1) return office.directory(filter);
    if(area==='public'&&id&&path.length<=3) {
      const result=office.release(id,version(action));
      if(filter.download==='1') {
        send(response,200,result.packet,'application/json; charset=utf-8',{
          'content-disposition':'attachment; filename="'+result.packet.id+'-'+result.packet.release+'.json"',
        });
        return;
      }
      return result;
    }
    if(area==='verify'&&path.length===3) {
      const result=office.publicVerification(id,version(action));
      if(filter.download==='1') {
        send(response,200,citationTSV(result),'text/tab-separated-values; charset=utf-8',{
          'content-disposition':'attachment; filename="'+result.id+'-'+result.release+'-citations.tsv"',
        });
        return;
      }
      return result;
    }
    if(area==='compare'&&path.length===2) return office.compare(id,version(filter.prior),version(filter.next));
  }
  if(request.method==='POST') {
    if(area==='sources'&&path.length===1) return office.record(body);
    if(area==='work'&&path.length===1) return office.write(body);
    if(area==='measure'&&path.length===1) return office.measure(body);
    if(area==='work'&&path.length===3) return office.action(id,action,body);
  }
  throw new FactError('path','没有该入口',404);
}

export function makeServer(office,factory,manifest) {
  const assets=new Set(manifest.assets);
  return createServer(async(request,response)=>{
    try {
      const url=new URL(request.url,'http://127.0.0.1');
      const mode=url.searchParams.get('mode');
      if(url.pathname.startsWith('/api/')) {
        const result=await api(request,url,office,response);
        if(!response.writableEnded) send(response,200,result);
        return;
      }
      verify(request.method==='GET','path','没有该入口',404);
      const type='text/html; charset=utf-8';
      if(url.pathname.startsWith('/assets/')) {
        const file=url.pathname.slice(8);
        verify(assets.has(file),'asset','没有该构建资源',404);
        send(response,200,await readFile(join(factory,file)),file.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8',
          {'cache-control':'public,max-age=31536000,immutable'});
      } else if(url.pathname==='/') {
        send(response,200,shell(manifest,'directory',mode,'公开声明',home(office.directory(query(url)),office.catalog(),query(url),mode)),type);
      } else if(url.pathname==='/office') {
        send(response,200,shell(manifest,'office',mode,'编辑工作台',officeHome()),type);
      } else if(url.pathname.startsWith('/public/')) {
        const [,base,id,requested,extra]=url.pathname.split('/');
        verify(id&&extra===undefined,'path','没有该公开页面',404);
        const result=office.release(decodeURIComponent(id),version(requested));
        send(response,200,shell(manifest,'statement',mode,result.packet.title,publicView(result,mode)),type);
      } else throw new FactError('path','没有该入口',404);
    } catch(error) {
      if(response.writableEnded) return;
      const recognized=error instanceof FactError;
      if(!recognized&&!(error instanceof URIError)) console.error(error);
      send(response,recognized?error.status:error instanceof URIError?400:500,
        {code:recognized?error.code:'failed',message:recognized?error.message:'读取或办理失败',detail:error.detail});
    }
  });
}

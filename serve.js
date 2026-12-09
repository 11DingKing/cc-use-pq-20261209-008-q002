import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Archive } from './edition/store.js';
import { Office } from './edition/service.js';
import { makeExample } from './edition/example.js';
import { makeServer } from './web/http.js';
import { bundle } from './pack/bundle.js';

export async function start({port=4173,directory='out',file='var/evidence.sqlite',clock,seed}={}) {
  const location=resolve(directory);
  let manifest;
  try { manifest=JSON.parse(await readFile(join(location,'manifest.json'),'utf8')); }
  catch(error) {
    if(error.code!=='ENOENT') throw error;
    manifest=await bundle(location);
  }
  const archive=new Archive(file,seed??makeExample,clock);
  const office=new Office(archive);
  const server=makeServer(office,location,manifest);
  try {
    await new Promise((done,reject)=>{
      server.once('error',reject);
      server.listen(port,'127.0.0.1',done);
    });
  } catch(error) {
    archive.close();
    throw error;
  }
  server.once('close',()=>archive.close());
  return {server,office,archive,origin:'http://127.0.0.1:'+server.address().port};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const work=await start({port:Number(process.env.PORT??4173),file:process.env.EVIDENCE_DB||'var/evidence.sqlite'});
  console.log('品牌声明证据台 '+work.origin);
}

import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join,resolve,relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
const root=fileURLToPath(new URL('..',import.meta.url));
export async function bundle(directory=resolve('out')) {
  await mkdir(directory,{recursive:true});
  const compilation=await rollup({input:join(root,'web/entry.js')});
  const chunks=[],manifest={};
  try {
    for(const [name,options] of Object.entries({
      start:{entryFileNames:'entry-[hash].js',chunkFileNames:'[name]-[hash].js'},
      full:{entryFileNames:'full-[hash].js',inlineDynamicImports:true},
    })) {
      const result=await compilation.generate({format:'es',...options});
      for(const piece of result.output) {
        if(piece.type!=='chunk') throw new Error('构建输出不完整');
        if(piece.isEntry) manifest[name]=piece.fileName;
        await writeFile(join(directory,piece.fileName),piece.code);
        chunks.push({name:piece.fileName,mode:name,bytes:Buffer.byteLength(piece.code),
          imports:piece.imports,dynamic:piece.dynamicImports,sources:Object.keys(piece.modules).map(file=>relative(root,file))});
      }
    }
  } finally {await compilation.close();}
  const css=await readFile(join(root,'web/theme.css'));
  manifest.css='brand-'+createHash('sha256').update(css).digest('hex').slice(0,12)+'.css';
  await writeFile(join(directory,manifest.css),css);
  manifest.chunks=chunks;
  manifest.assets=[manifest.css,...chunks.map(row=>row.name)];
  for(const row of chunks) {
    if((await readFile(join(directory,row.name))).length!==row.bytes||
       [...row.imports,...row.dynamic].some(name=>!manifest.assets.includes(name))) throw new Error('构建引用不一致');
  }
  await writeFile(join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await bundle(),null,2));
}

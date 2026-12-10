import {readdir,readFile,writeFile} from 'node:fs/promises';
import {zipSync} from 'fflate';

const source=new URL('../public/browser-companion/',import.meta.url);
const files={};
for(const entry of await readdir(source,{withFileTypes:true})){
  if(entry.isFile())files[entry.name]=new Uint8Array(await readFile(new URL(entry.name,source)));
}
await writeFile(new URL('../dist/browser-companion.zip',import.meta.url),zipSync(files));

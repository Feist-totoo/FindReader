// Runs in a disposable worker without access to the host file system.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { createExtractorFromData } from 'node-unrar-js/esm/index.esm.js';
import wasmBinary from 'node-unrar-js/esm/js/unrar.wasm';
import { Unzip, UnzipInflate } from 'fflate';
import { doc, docx } from './word.js';
globalThis.pdfjsWorker={WorkerMessageHandler};
const maps=CMAP;
const MB=1024*1024, supported=/\.(txt|epub|pdf|docx?)$/i;
class EmbeddedMaps {
  async fetch({name}) {
    if(!Object.hasOwn(maps,name))throw Error("未知字符映射");
    return { cMapData:Uint8Array.from(atob(maps[name]),c=>c.charCodeAt(0)),isCompressed:true };
  }
}
async function pdf(data) {
  const task=getDocument({data, CMapReaderFactory:EmbeddedMaps, useWorkerFetch:false,
    disableFontFace:true, isEvalSupported:false, useSystemFonts:false,
    isOffscreenCanvasSupported:false, useWasm:false, verbosity:0, disableAutoFetch:true});
  try {
    const pdf=await task.promise;
    if(pdf.numPages>4000)throw Error("PDF 超过 4000 页，请分卷");
    const pages=[];
    let size=0,empty=0;
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      try {
        const {items}=await page.getTextContent();
        let text='',last;
        for(const t of items) {
          if(typeof t.str!=='string')continue;
          const x=t.transform[4],y=t.transform[5];
          if(last&&!text.endsWith('\n')){
            if(Math.abs(y-last.y)>Math.max(3,t.height*.6))text+='\n';
            else if(x-last.r>t.height*.2 && /[A-Za-z0-9]$/.test(text)&&/^[A-Za-z0-9]/.test(t.str))text+=' ';
          }
          text+=t.str+(t.hasEOL?'\n':'');
          last={r:x+t.width,y};
        }
        if(size+text.length>16000000)throw Error("PDF 文本过长，请分卷");
        if(text.trim()){pages.push(text.trim());size+=text.length}else empty++;
      } finally {page.cleanup()}
    }
    if(!size)throw Error("未找到文本层，扫描版 PDF 请先做 OCR");
    if(empty)postMessage({warning:'有 '+empty+' 页没有可提取文字'});
    return pages.join('\n\n');
  } finally {await task.destroy()}
}
function send(name,data){
  if(!data.length) throw Error("没有可读正文");
  const out=data.byteOffset||data.byteLength!==data.buffer.byteLength?data.slice():data;
  postMessage({name,data:out.buffer},[out.buffer]);
}
async function convert(name,data) {
  name=name.split(/[\\/]/).pop();
  if(!name||!supported.test(name))throw Error("不支持该文件类型");
  if(/\.(txt|epub)$/i.test(name))return send(name,data);
  const isCompound=data[0]===208&&data[1]===207;
  let text;
  if(/\.pdf$/i.test(name)){
    if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))throw Error('PDF 文件头无效');
    text=await pdf(data);
  } else if(isCompound)text=doc(data);
  else if(data[0]===80&&data[1]===75)text=docx(data);
  else throw Error("无法识别 Word 文件，请另存为 DOCX");
  text=text.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/\r\n?/g,'\n').trim();
  if(!text||!text.replace(/[\s\ufffd]/g,''))throw Error('没有可读正文');
  send(name.replace(/\.[^.]+$/,'.txt'),new TextEncoder().encode(text));
}
function wanted(name) {
  return !/(^|[\\/])(__MACOSX[\\/]|\.)|(^|[\\/])~\$/.test(name)&&supported.test(name);
}
function zipFiles(data){
  const entries=[];
  let count=0,total=0;
  const zip=new Unzip(f=>{
    if(++count>10000)throw Error('ZIP 条目超过 10000');
    if(!wanted(f.name))return;
    const parts=[];
    let size=0;
    f.ondata=(err,b,end)=>{
      if(err)throw err;
      size+=b.length;total+=b.length;
      if(size>128*MB||total>256*MB)throw Error('ZIP 解压超限，单项 128 MiB，合计 256 MiB');
      parts.push(b);
      if(end)entries.push([f.name,new Blob(parts)]);
    };
    f.start();
  });
  zip.register(UnzipInflate);
  for(let i=0;i<data.length;i+=16384)zip.push(data.subarray(i,i+16384),i+16384>=data.length);
  return entries;
}
function reason(e){
  const s=e.message||'';
  if(e.name==='PasswordException'||/password|encrypted/i.test(s))return '加密文件请先另存为未加密版本';
  if(/ERAR|unrar/i.test(e.reason||s))return 'RAR 损坏或缺少分卷，请先完整解压';
  return /[\u4e00-\u9fff]/.test(s)?s:'无法解析，请检查格式、加密状态或文件完整性';
}
async function run(name,data) {
  let found=0;
  async function child(path,bytes){
    try{await convert(path,bytes);found++}
    catch(e){postMessage({warning:path.split(/[\\/]/).pop()+' · '+reason(e)})}
  }
  if(/\.rar$/i.test(name)){
    if(data.length>64*MB)throw Error("RAR 超过 64 MiB，请先解压");
    const ex=await createExtractorFromData({data:data.buffer,wasmBinary});
    const {arcHeader,fileHeaders}=ex.getFileList();
    if(arcHeader.flags.volume)throw Error("分卷 RAR 请先完整解压");
    let total=0,count=0;
    for (const f of fileHeaders){
      if(++count>10000)throw Error("RAR 条目超过 10000");
      if(f.flags.directory||!wanted(f.name))continue;
      if(f.flags.encrypted)throw Error("RAR 内有加密文件，请先解压");
      total+=f.unpSize;
      if(!Number.isSafeInteger(f.unpSize)||f.unpSize<0||f.unpSize>64*MB||total>128*MB)throw Error("RAR 解压超限，单项 64 MiB，合计 128 MiB");
    }
    let written=0;
    const write=ex.write.bind(ex);
    ex.write=(fd,ptr,n)=>{if((written+=n)>128*MB)throw Error("RAR 解压超限");return write(fd,ptr,n)};
    for(const f of ex.extract({files:h=>!h.flags.directory&&wanted(h.name)}).files){
      if(f.extraction)await child(f.fileHeader.name,f.extraction.slice());
    }
  } else if(/\.zip$/i.test(name)){
    for(const [path,blob] of zipFiles(data))await child(path,new Uint8Array(await blob.arrayBuffer()));
  } else return convert(name,data);
  if(!found)throw Error('压缩包中没有可导入的书籍');
}
self.onmessage=async ({data:{name,file}})=>{
  try {
    const buffer=file instanceof ArrayBuffer?file:await file.arrayBuffer();
    await run(name,new Uint8Array(buffer));
    postMessage({done:true});
  } catch(e) {postMessage({error:reason(e)})}
};

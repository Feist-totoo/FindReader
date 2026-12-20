import { SaxesParser } from "saxes";
import * as CFB from "cfb";
import { unzipSync } from "fflate";

const decode=(bytes,charset='utf-8')=>new TextDecoder(charset).decode(bytes);
export function docx(data) {
  // Only the main story. No links, embedded files, macros, or external entities.
  const parts=unzipSync(data,{filter(f) {
    if(f.name!=='word/document.xml')return false;
    if(f.originalSize>32*1024*1024)throw Error("Word 正文超过 32 MiB");
    return true;
  }});
  const main=parts["word/document.xml"];
  if(!main)throw Error("DOCX 缺少 word/document.xml");
  const parser=new SaxesParser({xmlns:true});
  let text="", run=0, skip=0;
  parser.on("doctype",()=>{throw Error("不支持带 DTD 的 Word")});
  parser.on("opentag",({local})=>{
    if(["del","moveFrom","instrText"].includes(local))skip++;
    if(skip)return;
    if(local==="t")run++;
    if(local==="tab")text+="\t";
    if(local==="br"||local==="cr")text+="\n";
  });
  parser.on("text",s=>{if(run&&!skip)text+=s});
  parser.on("closetag",({local})=>{
    if(["del","moveFrom","instrText"].includes(local)){skip--;return}
    if(skip)return;
    if(local==="t")run--;
    if(local==="p"||local==="tr")text+="\n";
    if(local==="tc")text=text.replace(/\n$/,"")+"\t";
  });
  parser.write(decode(main,main[0]===255?'utf-16le':main[0]===254?'utf-16be':'utf-8')).close();
  return text;
}

// MS-DOC 97–2003: FIB -> CLX -> PlcPcd. Restrict to the main story (ccpText).
export function doc(data) {
  const c=CFB.read(data,{type:'array'});
  const get=name=>{
    const b=CFB.find(c,'/'+name)?.content;
    return b && (b instanceof Uint8Array?b:new Uint8Array(b));
  };
  if(get('EncryptedPackage')) throw Error("请先用 Word 另存为未加密文件");
  const word=get('WordDocument');
  if(!word)throw Error("无法识别 Word 文档，请另存为 DOCX");
  const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
  const w=view(word), flags=w.getUint16(10,true);
  if((flags&0x8100)!==0)throw Error("请先用 Word 另存为未加密文件");
  if(w.getUint16(0,true)!==0xa5ec||w.getUint16(2,true)<0xc1)
    throw Error("仅支持 Word 97 以后的 DOC，请另存为 DOCX");
  const table=get(flags&512?'1Table':'0Table');
  if(!table)throw Error("Word 表缺失");
  const begin=w.getUint32(0x1a2,true), size=w.getUint32(0x1a6,true);
  const clx=view(table.subarray(begin,begin+size)), max=w.getUint32(0x4c,true);
  let pos=0;
  while(clx.getUint8(pos)===1)pos+=3+clx.getUint16(pos+1,true);
  if(clx.getUint8(pos++)!==2)throw Error("DOC 缺少文本索引");
  const length=clx.getUint32(pos,true);pos+=4;
  const count=(length-4)/12;
  if(!Number.isInteger(count)||count<1||count>500000||pos+length>clx.byteLength)throw Error("DOC 索引损坏");
  const chunks=[];
  for(let i=0;i<count;i++) {
    const a=clx.getUint32(pos+4*i,true), b=Math.min(max,clx.getUint32(pos+4*i+4,true));
    if(a>=max)break;
    const fc=clx.getUint32(pos+4*(count+1)+8*i+2,true);
    const single=!!(fc&0x40000000), off=(fc&0x3fffffff)/(single?2:1), end=off+(b-a)*(single?1:2);
    if(a>b||end>word.length||max>24000000)throw Error("DOC 文本索引异常");
    chunks.push(decode(word.subarray(off,end),single?'windows-1252':'utf-16le'));
  }
  return chunks.join('').replace(/\x13[^\x14\x15]*(?:\x14|\x15)/g,'').replace(/[\x07\x0b\x0c\r]/g,'\n');
}

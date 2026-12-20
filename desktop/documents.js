// One disposable worker per document/archive. The renderer imports only TXT or EPUB.
async function extractDocuments(file, onBook) {
  const limit=/\.doc$/i.test(file.name)?24:/\.zip$/i.test(file.name)?100:64;
  if(file.size>limit*1024*1024) throw Error("超过 "+limit+" MiB，请分卷或先解压");
  const worker = new Worker("documents/convert.js");
  const issues=[];
  let pending=Promise.resolve();
  try {
    await new Promise((resolve,reject)=>{
      const stop=setTimeout(()=>{worker.terminate();reject(Error('文件解析超时'))},110000);
      worker.onerror=e=>{clearTimeout(stop);reject(Error("文档解析器无法启动"))};
      worker.onmessage=({data})=>{
        if(data.done||data.error){
          clearTimeout(stop);
          if(data.error)issues.push(data.error);
          resolve();
        } else if(data.warning)issues.push(data.warning);
        else if(typeof data.name==='string' && data.data instanceof ArrayBuffer) {
          const item=new File([data.data],data.name);
          pending=pending.then(()=>onBook(item)).catch(e=>issues.push(item.name+" · "+e.message));
        }
      };
      worker.postMessage({file,name:file.name});
    });
  } finally {
    worker.terminate();
    await pending;
  }
  return issues;
}
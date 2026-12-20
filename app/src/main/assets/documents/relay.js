// This page has no navigation or external content. Only the current input is visible.
(async()=>{
 const source=await (await fetch('/convert.js')).text();
 const worker=new Worker(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
 worker.onerror=e=>Host.fail("解析器未能启动，请更新 Android System WebView");
 worker.onmessage=({data:r})=>{
  if(r.error) return Host.fail(r.error);
  if(r.warning) return Host.warn(r.warning);
  if(r.done) return Host.done();
  if(typeof r.name!=='string'||!(r.data instanceof ArrayBuffer))return;
  try{
   Host.begin(r.name);
   const bytes=new Uint8Array(r.data);
   for(let i=0;i<bytes.length;i+=32768)Host.write(btoa(String.fromCharCode(...bytes.subarray(i,i+32768))));
   Host.end();
  }catch(e){worker.terminate();Host.fail("临时文件写入失败，请检查空间")}
 };
 worker.postMessage({name:Host.name(),file:await (await fetch('/input')).blob()});
})().catch(()=>Host.fail("无法加载本地解析器"));
// Loaded only in the Windows bundle, before the shared reader.
;(()=>{
 const host=window.chrome.webview
 const recognize=offlineOCR
 let models
 offlineOCR=async canvas=>{
  if(!models)models=Promise.all([...document.querySelectorAll('script[id^="ocr-"]')].map(async tag=>{
   const response=await fetch('https://data.yeflo.invalid/'+tag.id)
   if(!response.ok)throw Error('无法加载离线识别模型')
   tag.textContent=await response.text()
  })).catch(err=>{models=null;throw err})
  await models
  return recognize(canvas)
 }
 const requests=new Map(),refs=new WeakMap()
 let serial=0
 function call(kind,data={},files){
  return new Promise((resolve,reject)=>{
   const id=++serial,body={id,kind,...data}
   requests.set(id,{resolve,reject})
   try{
    if(files)host.postMessageWithAdditionalObjects(body,files)
    else host.postMessage(body)
   }catch(error){requests.delete(id);reject(error)}
  })
 }
 async function load(refs){
  const files=[]
  for(const ref of refs){
   const response=await fetch('https://data.yeflo.invalid/file/'+ref.token,{cache:'no-store'})
   if(!response.ok)throw Error('无法读取 PDF ('+response.status+')')
   files.push(Object.assign(new File([await response.blob()],ref.name,{type:'application/pdf'}),{ref}))
  }
  return files
 }
 let queue=Promise.resolve()
 function open(refs){
  queue=queue.then(async()=>{
   const files=await load(refs)
   while(!$('busy').hidden)await new Promise(r=>setTimeout(r,40))
   await addFiles(files)
  }).catch(e=>warn('未能读取文件：'+e.message))
  return queue
 }
 host.addEventListener('message',({data})=>{
  if(data.open)return open(data.open)
  const req=requests.get(data.id)
  if(!req)return
  requests.delete(data.id)
  if(data.error)req.reject(Error(data.error))
  else req.resolve(data.value)
 })
 // Bind identities to File objects, never to filenames or array positions.
 function track(files){
  for(const file of files){
   if(!/\.pdf$/i.test(file.name))continue
   const promise=call('identify',{},[file]).catch(()=>null)
   refs.set(file,promise)
  }
 }
 window.addEventListener('drop',e=>track(e.dataTransfer.files),true)
 window.addEventListener('change',e=>{if(e.target.id==='files')track(e.target.files)},true)
 window.yefloUpdate=()=>call('update')
 window.yefloFile={
  identify:async()=>null,
  async save(token,hash,bytes){
   const ticket=await call('begin',{token,hash})
   try{
    for(let i=0;i<bytes.length;i+=768*1024){
     let raw=''
     for(let j=i;j<Math.min(bytes.length,i+768*1024);j+=16384)
      raw+=String.fromCharCode(...bytes.subarray(j,Math.min(j+16384,bytes.length)))
     await call('append',{ticket,chunk:btoa(raw)})
    }
    await call('commit',{ticket})
   }finally{await call('abort',{ticket})}
  }
 }
 window.recentFiles={postMessage:async input=>{
  if(input.remember&&!input.token)return call('recent')
  const result=await call('recent',{token:input.token,remove:input.remove,open:input.open})
  if(input.open!=null)return open(result)
  return result
 }}
 if(location.search==='?open')document.documentElement.classList.add('openingPDF')
 window.addEventListener('DOMContentLoaded',async()=>{
  const original=addFiles
  addFiles=async(files,pos)=>{
   for(const file of files)if(refs.has(file))file.ref=await refs.get(file)
   return original(files,pos)
  }
  try{const files=await call('ready');if(files.length)await open(files)}
  finally{document.documentElement.classList.remove('openingPDF')}
 })
})()

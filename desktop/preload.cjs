const {contextBridge,webUtils,ipcRenderer}=require('electron')
let paths=[]
if(process.argv.includes('--yeflo-open'))contextBridge.exposeInMainWorld('yefloLaunch',async()=>{
 const files=await ipcRenderer.invoke('launch')
 paths=files.map(f=>({path:f.path,name:f.name,size:f.bytes.length}))
 return files.map(({name,bytes,ref})=>({name,bytes,ref}))
})
contextBridge.exposeInMainWorld('yefloUpdate',()=>ipcRenderer.invoke('check-update'))
contextBridge.exposeInMainWorld('yefloFile',{
 identify:(name,size,hash)=>{
  const i=paths.findIndex(f=>f.name===name&&f.size===size)
  const path=i<0?null:paths.splice(i,1)[0].path
  return path?ipcRenderer.invoke('identify',path,hash):null
 },
 save:(token,hash,bytes)=>ipcRenderer.invoke('save-current',token,hash,bytes)
})
ipcRenderer.on('open-more',(_,files)=>{
 paths=files.map(f=>({path:f.path,name:f.name,size:f.bytes.length}))
 window.dispatchEvent(new CustomEvent('open-more',{detail:files.map(({bytes,name,ref})=>({name,bytes,ref}))}))
})
function track(files){
 paths=Array.from(files||[],file=>({name:file.name,size:file.size,path:webUtils.getPathForFile(file)}))
}
window.addEventListener('drop',e=>track(e.dataTransfer.files),true)
window.addEventListener('change',e=>{if(e.target.id==='files')track(e.target.files)},true)
contextBridge.exposeInMainWorld('recentFiles',{postMessage:async input=>{
 if(input.remember&&input.token)return ipcRenderer.invoke('recent',{token:input.token})
 if(input.remember){
 const i=paths.findIndex(f=>f.name===input.remember&&f.size===input.size)
 return ipcRenderer.invoke('recent',{path:i<0?'':paths.splice(i,1)[0].path})
 }
 const result=await ipcRenderer.invoke('recent',input)
 if(result.bytes){
 paths=[result]
 window.dispatchEvent(new CustomEvent('open-more',{detail:[{name:result.name,bytes:result.bytes,ref:result.ref}]}))
 }
 return result
}})

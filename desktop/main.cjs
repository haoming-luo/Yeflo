const {app,BrowserWindow,dialog,Menu,ipcMain}=require('electron')
const path=require('path')
const crypto=require('node:crypto')
const pdfArgs=args=>args.slice(1).filter(arg=>path.isAbsolute(arg)&&/\.pdf$/i.test(arg))
const launch=pdfArgs(process.argv)
let forward
if(!app.requestSingleInstanceLock())app.quit()
else{
app.on('second-instance',(_,argv)=>{
 const files=pdfArgs(argv)
 if(forward)forward(files)
 else launch.push(...files)
})
app.whenReady().then(()=>{
 const win=new BrowserWindow({width:1240,height:850,minWidth:420,minHeight:400,icon:path.join(__dirname,'logo.png'),webPreferences:{additionalArguments:launch.length?['--yeflo-open']:[],preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
 const fs=require('fs'),history=path.join(app.getPath('userData'),'recent.json')
 let files=[]
 const originals=new Map()
 const digest=data=>crypto.createHash('sha256').update(data).digest('hex')
 async function identify(file,hash){
  const real=await fs.promises.realpath(file)
  if(!/\.pdf$/i.test(real))throw Error('不是 PDF 文件')
  if(hash&&digest(await fs.promises.readFile(real))!==hash)throw Error('文件已变更')
  const token=[...originals].find(([,value])=>value===real)?.[0]||crypto.randomUUID()
  originals.set(token,real)
  return {id:token,token}
 }
 async function read(file){
  const bytes=await fs.promises.readFile(file)
  return {name:path.basename(file),path:file,bytes,ref:await identify(file)}
 }
 win.webContents.once('did-finish-load',()=>{
  forward=async input=>{
   if(win.isMinimized())win.restore()
   win.focus()
   try{win.webContents.send('open-more',await Promise.all(input.map(read)))}
   catch{dialog.showErrorBox('打开失败','请检查 PDF 文件是否可读')}
  }
  if(launch.length)forward(launch.splice(0))
 })
 ipcMain.handle('identify',(e,file,hash)=>{
  if(e.senderFrame!==win.webContents.mainFrame||!hash)throw Error('无效请求')
  return identify(file,hash)
 })
 ipcMain.handle('save-current',async(e,token,hash,bytes)=>{
  const file=originals.get(token)
  if(e.senderFrame!==win.webContents.mainFrame||!file||!(bytes instanceof Uint8Array)||Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-')throw Error('无效文件')
  const tmp=path.join(path.dirname(file),'.yeflo-'+crypto.randomUUID()+'.tmp')
  const stat=await fs.promises.stat(file)
  await fs.promises.access(file,fs.constants.W_OK)
  const handle=await fs.promises.open(tmp,'wx',stat.mode&0o777)
  try{
   try{await handle.writeFile(bytes);await handle.sync()}finally{await handle.close()}
   if(digest(await fs.promises.readFile(file))!==hash)throw Error('原文件已在外部修改')
   await fs.promises.rename(tmp,file)
   return true
  }finally{await fs.promises.unlink(tmp).catch(()=>{})}
 })
 ipcMain.handle('launch',async e=>{
  if(e.senderFrame!==win.webContents.mainFrame)return []
  return Promise.all(launch.splice(0).map(read))
 })
 ipcMain.handle('check-update',async e=>{
  if(e.senderFrame!==win.webContents.mainFrame)return
  const version=app.getVersion()
  let message='暂时无法检查更新',offer=true
  try{
   const res=await fetch('https://api.github.com/repos/haoming-luo/Yeflo-PDF-Editor/releases/latest',{signal:AbortSignal.timeout(12000)})
   const tag=(await res.json()).tag_name
   if(!res.ok||!/^v\d+\.\d+\.\d+$/.test(tag))throw Error()
   offer=tag.slice(1).localeCompare(version,'en',{numeric:true})>0
   message=offer?'有新版本 Yeflo PDF 编辑器 '+tag:'没有可用更新'
  }catch{}
  const result=await dialog.showMessageBox(win,{message,detail:'当前版本 '+version,buttons:offer?['前往 GitHub','取消']:['好'],cancelId:offer?1:0})
  if(offer&&result.response===0)await require('electron').shell.openExternal('https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest')
 })
 try{files=JSON.parse(fs.readFileSync(history,'utf8')).filter(f=>typeof f==='string'&&/\.pdf$/i.test(f)).slice(0,10)}catch{}
 ipcMain.handle('recent',async(e,input)=>{
 if(e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid frame')
 if(Number.isInteger(input.open)){
 return read(files[input.open])
 }
 if(input.token)input.path=originals.get(input.token)
 if(input.path&&/\.pdf$/i.test(input.path))files=[input.path,...files.filter(f=>f!==input.path)].slice(0,10)
 if(Number.isInteger(input.remove)&&input.remove>=0)files.splice(input.remove,1)
 if(input.path||input.remove!=null)fs.writeFileSync(history,JSON.stringify(files),{mode:0o600})
 return files.map(f=>({name:path.basename(f),folder:path.basename(path.dirname(f))}))
 })
 Menu.setApplicationMenu(null)
 win.webContents.on('before-input-event',(event,key)=>{
  if(key.type!=='keyDown'||key.control||key.alt||key.meta||key.shift)return
  if(key.key==='F11'||(key.key==='Escape'&&win.isFullScreen())){
   event.preventDefault()
   if(!key.isAutoRepeat)win.setFullScreen(!win.isFullScreen())
  }
 })
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.webContents.on('will-prevent-unload',e=>{
 if(dialog.showMessageBoxSync(win,{message:'关闭文档并放弃未保存的修改？',buttons:['继续编辑','放弃修改'],cancelId:0})===1)e.preventDefault()
 })
 win.loadFile(path.join(__dirname,'Yeflo.html'))
})
app.on('window-all-closed',()=>app.quit())
}

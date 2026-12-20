// Desktop builds reopen the original file. The standalone browser keeps session references only.
const recentBridge=window.webkit?.messageHandlers?.recent||window.recentFiles
let sessionFiles=[]
if(window.yefloLaunch){
 document.documentElement.classList.add('openingPDF')
 window.addEventListener('DOMContentLoaded',async()=>{
  try{
   const input=await window.yefloLaunch()
   if(input.length)await addFiles(input.map(f=>Object.assign(new File([f.bytes],f.name,{type:'application/pdf'}),{ref:f.ref})))
  }catch{warn('未能读取文件，请重新打开')}
  finally{document.documentElement.classList.remove('openingPDF')}
 })
}
const updateStatus=document.createElement('div')
updateStatus.id='updateStatus';updateStatus.hidden=true
updateStatus.setAttribute('role','status')
document.body.append(updateStatus)
window.updateBusy=busy=>{
 const button=$('checkUpdate')
 button.disabled=busy;button.setAttribute('aria-busy',String(busy))
 button.textContent=busy?'检查中…':'检查更新'
 updateStatus.hidden=!busy||button.getClientRects().length>0
 updateStatus.textContent=busy?'正在检查更新…':''
}
$('checkUpdate').onclick=async e=>{
 if(e.currentTarget.disabled)return
 window.updateBusy(true)
 try{
  if(native)await window.webkit.messageHandlers.checkUpdate.postMessage(true)
  else if(window.yefloUpdate)await window.yefloUpdate()
  else window.open('https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest','_blank','noopener,noreferrer')
 }catch{warn('暂时无法连接 GitHub，请稍后重试')}
 finally{window.updateBusy(false)}
}
window.addEventListener('open-more',e=>addFiles(e.detail.map(f=>Object.assign(new File([f.bytes],f.name,{type:'application/pdf'}),{ref:f.ref}))))
function renderRecent(rows){
 const list=$('recentList')
 list.replaceChildren()
 if(!rows.length){
 let empty=document.createElement('p')
 empty.textContent='打开过的 PDF 会显示在这里'
 list.append(empty)
 }
 for(let [i,row] of rows.entries()){
 let line=document.createElement('div'),open=document.createElement('button'),del=document.createElement('button')
 open.innerHTML=icon('book')+'<span></span>'
 open.lastChild.textContent=row.name
 open.title=row.name+(row.folder?' · '+row.folder:'')
 open.onclick=async()=>{
 start=''
 if(recentBridge){
 try{await recentBridge.postMessage({open:i})}catch{warn('无法打开，请检查文件是否已移动或删除。')}
 }else addFiles([sessionFiles[i]])
 }
 del.innerHTML=icon('x');del.title='从最近浏览移除';del.setAttribute('aria-label','移除记录：'+row.name)
 del.onclick=async()=>{
 if(recentBridge)renderRecent(await recentBridge.postMessage({remove:i}))
 else{sessionFiles.splice(i,1);renderRecent(sessionFiles)}
 }
 line.append(open,del);list.append(line)
 }
}
async function rememberFile(file,ref){
 if(recentBridge){
 let payload={remember:file.name,size:file.size};if(ref)payload.token=ref.token

 try{renderRecent(await recentBridge.postMessage(payload))}catch{}
 }else{
 sessionFiles=[file,...sessionFiles.filter(f=>f.name!==file.name||f.size!==file.size)].slice(0,10)
 renderRecent(sessionFiles)
 }
}
if(recentBridge)recentBridge.postMessage({list:true}).then(renderRecent)
else renderRecent([])

const signMenu=$('signMenu')
function dismissSign(){
 if(signMenu.hidden)return
 signMenu.hidden=true;placement=null;btn('sign').setAttribute('aria-expanded','false')
}
actions.sign=()=>{
 if(!signMenu.hidden)return dismissSign()
 const rect=btn('sign').getBoundingClientRect()
 signMenu.innerHTML='<small>常用签名</small>'
 renderFavorites()
 for(let [i,src] of favorites.entries()){
 let b=document.createElement('button'),im=new Image()
 im.src=src;b.title='插入常用签名 '+(i+1);b.append(im)
 b.onclick=()=>{signMenu.hidden=true;btn('sign').setAttribute('aria-expanded','false');$('favorites').children[i].firstChild.click()}
 signMenu.append(b)
 }
 if(!favorites.length)signMenu.firstChild.textContent='尚无常用签名'
 let manage=document.createElement('button')
 manage.id='manageSign';manage.innerHTML=icon('plus')+'添加或管理签名…'
 manage.onclick=()=>{signMenu.hidden=true;btn('sign').setAttribute('aria-expanded','false');editSignature()}
 signMenu.append(manage);signMenu.hidden=false
 btn('sign').setAttribute('aria-expanded','true')
 signMenu.style.left=clamp(rect.left-12,12,innerWidth-signMenu.offsetWidth-12)+'px'
 signMenu.style.top=(rect.bottom+8)+'px'
}
window.addEventListener('pointerdown',e=>{if(!e.target.closest('#signMenu,[data-do=sign]'))dismissSign()},true)
window.addEventListener('keydown',e=>{if(!signMenu.hidden&&e.key==='Escape'){dismissSign();e.stopImmediatePropagation()}},true)
window.addEventListener('resize',dismissSign)
window.addEventListener('blur',dismissSign)

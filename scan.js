async function offlineOCR(c){
 if(window.loadLocalOCR)await window.loadLocalOCR($('ocr-source'))
 const url=URL.createObjectURL(new Blob([$('ocr-source').textContent],{type:'text/javascript'}))
 let worker,timer
 try{
 worker=new Worker(url)
 const {width,height}=c,pixels=c.getContext('2d').getImageData(0,0,width,height).data
 return await new Promise((resolve,reject)=>{
 worker.onmessage=async({data})=>{
  if(data.language){
   const model=$('ocr-'+data.language)
   if(!model)return reject(Error('Missing OCR model'))
   try{if(window.loadLocalOCR)await window.loadLocalOCR(model)}catch(e){reject(e);return}
   worker.postMessage({model:model.textContent})
  }else if(data.error)reject(Error(data.error))
  else resolve(data.rows)
 }
 worker.onerror=e=>reject(Error(e.message))
 timer=setTimeout(()=>reject(Error('OCR timeout')),90000)
 worker.postMessage({width,height,pixels},[pixels.buffer])
 })
 }finally{clearTimeout(timer);worker?.terminate();URL.revokeObjectURL(url)}
}
const scanButton=document.createElement('button')
scanButton.id='recognize';scanButton.hidden=true;scanButton.textContent='识别文字'
scanButton.title='在本机识别当前扫描页，识别结果仅用于本次阅读'
$('reading').prepend(scanButton)
let scanTimer,scanning=null
const attempted=new WeakSet()
function scanKey(p){return p.n+':'+p.r}
function needsOCR(el){
 if(!el?.done||!el.isConnected||!el.querySelector('canvas'))return false
 const txt=el.querySelector('.txt')
 if(!txt||txt.classList.contains('ocrLine'))return false
 const text=txt.textContent.trim()
 return !text||/^[-—·\s]*(第\s*)?\d{1,5}(\s*页)?[-—·\s]*$/.test(text)
}
function queueRecognition(){
 clearTimeout(scanTimer)
 if(grid||scanning||!pages.length)return
 scanTimer=setTimeout(()=>{
 if(grid||scanning||!pages.length||fastScroll)return
 const box=reader.getBoundingClientRect()
 for(let i of [at,readingOrder[localPage.get(at)+1],readingOrder[localPage.get(at)-1]]){
 let el=reader.children[i]
 if(!needsOCR(el)||attempted.has(el.item))continue
 let r=el.getBoundingClientRect()
 if(r.bottom>box.top&&r.top<box.bottom){recognizePage(el);break}
 }
 },350)
}
function updateRecognition(){
 let el=reader.children[at]
 scanButton.hidden=grid||!needsOCR(el)
 scanButton.disabled=!!scanning
 scanButton.textContent=scanning&&scanning===el?'识别中…':el&&attempted.has(el.item)?'重新识别':'识别文字'
 queueRecognition()
}
function restoreRecognition(el){
 let rows=origin(el.item).recognized?.get(scanKey(el.item))
 let txt=el.querySelector('.txt')
 if(!rows?.length||!txt||txt.classList.contains('ocrLine'))return
 txt.removeAttribute('data-main-rotation')
 txt.style.width=txt.style.height='100%'
 txt.classList.add('ocrLine')
 txt.grids=rows.grids
 const height=el.offsetHeight,width=el.offsetWidth
 txt.replaceChildren(...rows.map(row=>{
 let span=document.createElement('span')
 span.textContent=row.text
 span.style.left=row.x*100+'%';span.style.top=row.y*100+'%'
 span.style.fontSize=row.h*height+'px'
 return span
 }))
 const widths=Array.from(txt.children,span=>Math.max(1,span.offsetWidth))
 rows.forEach((row,i)=>txt.children[i].style.transform='scaleX('+row.w*width/widths[i]+')')
}
scanButton.onclick=()=>recognizePage(reader.children[at],true)
async function recognizePage(el,manual=false){
 if(scanning||!needsOCR(el))return
 let p=el.item,d=origin(p),token=session,key=scanKey(p)
 scanning=el;attempted.add(p);updateRecognition()
 try{
 let {w,h}=dims(p),pg=await d.view.getPage(p.n)
 if(token!==session||!el.isConnected)return
 let v=pg.getViewport({scale:2550/Math.max(w,h),rotation:(pg.rotate+p.r)%360})
 let c=document.createElement('canvas');c.width=v.width;c.height=v.height
 let original=el.querySelector('canvas')
 if(original&&Math.max(original.width,original.height)>=2050)c.getContext('2d').drawImage(original,0,0,c.width,c.height)
 else await pg.render({canvasContext:c.getContext('2d'),viewport:v,intent:'print'}).promise
 if(token!==session||!el.isConnected||!el.visible)return
 let rows
 try{
 rows=await liveTables.tableOCR(c)
 }finally{c.width=0}
 let doc=docs.find(doc=>doc.key===d.key)
 if(token!==session||!doc)return
 if(!rows.length){if(manual)warn('此页未识别到文字');return}
 {
 rows.sort((a,b)=>a.y-b.y)
 let lines=[]
 for(let r of rows){
 let line=lines.at(-1)
 if(!line||r.y-line[0].y>.46*Math.max(r.h,line[0].h))lines.push([r])
 else line.push(r)
 }
 rows=Object.assign(lines.flatMap(line=>line.sort((a,b)=>a.x-b.x)),{grids:rows.grids})
 }
 ;(doc.recognized??=new Map()).set(key,rows)
 for(let canvas of reader.querySelectorAll('.sheet>canvas')){
 let sheet=canvas.parentNode
 if(sheet.done&&origin(sheet.item).key===doc.key&&scanKey(sheet.item)===key)restoreRecognition(sheet)
 }
 if(!$('search').hidden)await findText()
 if(manual)warn('可拖选文字，复制后请核对识别结果')
 }catch(e){if(manual&&token===session)warn('未能识别此页，请稍后重试')}finally{
 if(!el.isConnected||!el.visible)attempted.delete(p)
 scanning=null;updateRecognition()
 }
}

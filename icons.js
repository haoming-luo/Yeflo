const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)],PDF=PDFLib.PDFDocument
const paths={
width:'M3 4v16M21 4v16M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3',
move:'M8 4h13M8 12h8M8 20h13M3 5v14M1 7l2-3 2 3M1 17l2 3 2-3',
list:'M3 6h1M3 12h1M3 18h1M8 6h13M8 12h13M8 18h13',
grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
join:'M5 3v5q0 4 7 6v7M19 3v5q0 4-7 6M8 17l4 4 4-4',
split:'M12 21v-6q0-4-8-7V3m0 0L1 6m3-3 3 3m5 9q0-4 8-7V3m0 0-3 3m3-3 3 3',
book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
folder:'M2 18V5q0-1 2-1h5l2 3h9q2 0 2 2v1M2 19l3-8h18l-3 9H3z',
help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17h.1',
sign:'M2 18C9 15 16 2 11 3S1 22 9 17c5-3 3-8 1-4s2 7 5 3 2 1 7-1M3 21h18',
shieldCheck:'M12 2.5C9.5 4.3 6.7 5.2 3.8 5.6v6.2c0 4.3 3.5 7.6 8.2 9.7 4.7-2.1 8.2-5.4 8.2-9.7V5.6C17.3 5.2 14.5 4.3 12 2.5ZM8.3 11.9l2.5 2.5 5-5.1',
side:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M9 4v16',
find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
undo:'M9 5 3 10l6 5M4 10h10q7 0 7 9',
redo:'M15 5l6 5-6 5M20 10H10q-7 0-7 9',
plus:'M12 4v16M4 12h16',minus:'M4 12h16',x:'M6 6l12 12M18 6 6 18',
export:'M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 3v12m-5-5 5 5 5-5',
text:'M4 7V4h16v3M12 4v16M8 20h8',image:'M3 4h18v16H3zM3 17l5-5 4 4 5-6 4 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
pen:'M3 21l1-5L17 3q1-1 3 1t1 3L8 20zM14 6l4 4',
marker:'M4 15 16 3l5 5L9 20zM6 17l-3 4h5M11 8l5 5',
rotate:'M4 8V3m0 5h5M4 8a9 9 0 0 1 16 3M4 13h12v8H4z',
focus:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
fit:'M5 3h14v18H5zM9 12h6M12 9v6',copy:'M8 8h12v13H8zM4 17V3h12',
bin:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
down:'M6 9l6 6 6-6',up:'M6 15l6-6 6 6'}
function icon(x){return x==='logo'?'<img width="32" height="32" src="data:image/png;base64,LOGO_DATA">':'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[x]+'"/></svg>'}
for(let el of all('[data-i]')){el.insertAdjacentHTML('afterbegin',icon(el.dataset.i));if(!el.textContent.trim())el.setAttribute('aria-label',el.title||el.dataset.do||el.dataset.i)}
let timer
function warn(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3200)}
function progress(s){$('busy').hidden=!s;$('busy').lastChild.textContent=s||''}
function msg(title,body,action,cb){
 let d=$('message');d.querySelector('h2').textContent=title;$('detail').textContent=body;$('ok').textContent=action||'好';d.querySelector('[data-close]').hidden=!cb;$('ok').onclick=()=>{d.close();cb?.()};d.showModal()
}
const title=i=>i<26?String.fromCharCode(65+i):'F'+(i+1)
const badge=p=>title(p.d)+' · '+p.n
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const native=window.webkit?.messageHandlers?.disk
let docs=[],pages=[],uid=0,selected=new Set(),anchor=0,at=0,grid=false,side=innerWidth>700,zoom='auto',scale=1,historyStack=[],future=[],drag=null,changed=false,tool='',active=null,format=0,start='',session=0
const current=()=>pages[at],rail=$('rail'),reader=$('reader'),board=$('grid')
const actions={}
function action(k){if(!$('busy').hidden||document.querySelector('dialog[open]')&&k!=='open')return;actions[k]?.()}
all('[data-do]').forEach(b=>b.onclick=()=>action(b.dataset.do))
all('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
function btn(k){return document.querySelector('[data-do="'+k+'"]')}
function markDirty(state){changed=state;window.webkit?.messageHandlers?.state?.postMessage(state)}
function origin(p){return docs[p.d]}
function dims(p){
 const sizes=origin(p).source.sizes,{w,h}=sizes[p.n]||sizes[1]
 return p.r%180?{w:h,h:w}:{w,h}
}
function pageSize(pg){
 const {width:w,height:h}=pg.getViewport({scale:1})
 return {w,h}
}
async function exportSource(doc){
 const source=doc.source
 if(!source.parse)source.parse=source.file.arrayBuffer().then(bytes=>
  PDF.load(bytes,{updateMetadata:false,parseSpeed:PDFLib.ParseSpeeds.Fastest})
 ).catch(error=>{source.parse=null;throw error})
 return source.parse
}
function position(el,m){Object.assign(el.style,{left:m.x*100+'%',top:m.y*100+'%',width:m.w*100+'%',height:m.h*100+'%'})}
let savedPages=[]
function expectedPages(){
 let keys=new Set(docs.map(d=>d.key)),saved=new Set(savedPages.map(p=>p.key))
 return savedPages.filter(p=>keys.has(p.key)).concat(docs.filter(d=>!saved.has(d.key)).flatMap(d=>d.items))
}
function differs(actual,expected){
 return actual.length!==expected.length||actual.some((p,i)=>{
 let q=expected[i]
 return p.id!==q.id||p.r!==q.r||p.folio!==q.folio||p.toc!==q.toc||(p.marks!==q.marks&&JSON.stringify(p.marks)!==JSON.stringify(q.marks))
 })
}
function syncDirty(){markDirty(differs(pages,expectedPages()))}
function snapshot(label){
 let el=reader.children[at]
 return {pages,at,docs,selected:new Set(selected),label,offset:el?.offsetHeight?(reader.scrollTop-el.offsetTop)/el.offsetHeight:null}
}
function checkpoint(label){
 historyStack.push(snapshot(label));if(historyStack.length>100)historyStack.shift();future=[]
}
function historyLabels(){
 btn('undo').title='撤销'+(historyStack.at(-1)?.label||'')+(apple?'（⌘Z）':'（Ctrl+Z）')
 btn('redo').title='重做'+(future.at(-1)?.label||'')+(apple?'（⇧⌘Z）':'（Ctrl+Shift+Z）')
}
function commit(next,index=at,files=docs,keep,label){
 checkpoint(label||(files!==docs?'插入文件':next.length>pages.length?'复制页面':next.length<pages.length?'移除页面':next.some((p,i)=>p.id!==pages[i].id)?'页面排序':'旋转页面'))
 pages=renumber(next);docs=files;selected=new Set(keep||[]);at=clamp(index,0,pages.length-1);syncDirty();refresh()
}
function revert(from,to){
 if(!from.length)return
 let a=from.pop(),prior=pages;to.push(snapshot(a.label))
 let marksOnly=!grid&&a.docs===docs&&a.pages.length===pages.length&&a.pages.every((p,i)=>p.id===pages[i].id&&p.r===pages[i].r&&p.folio===pages[i].folio&&p.toc===pages[i].toc)
 if(marksOnly){
 pages=a.pages;syncDirty();deselect()
 redrawChanges(prior)
 return
 }
 ;({pages,at,docs,selected}=a);syncDirty();refresh()
 if(!grid&&a.offset!=null){let el=reader.children[at];reader.scrollTop=el.offsetTop+el.offsetHeight*a.offset}
 warn((from===historyStack?'已撤销':'已重做')+a.label)
}
actions.undo=()=>revert(historyStack,future);actions.redo=()=>revert(future,historyStack)
actions.home=()=>{
 window.webkit?.messageHandlers?.thumbnail?.postMessage({clear:true})
 liveTables.clear()
 function reset(){dismissSign();cancelPinch();drawTabs(true);placement=null;clearTimeout(timer);$("toast").hidden=true;session++;savedPages=[];trail=[];$('back').hidden=true;showOutline=false;clearSignature();for(let url of thumbs.values())URL.revokeObjectURL(url);thumbs.clear();markDirty(false);for(let d of docs)d.view.destroy();docs=[];pages=[];selected.clear();historyStack=[];future=[];at=0;zoom='auto';side=innerWidth>700;wideSide=true;grid=false;start='';tool='';active=null;document.body.classList.remove('focus');$('work').hidden=true;$('home').hidden=false;reader.replaceChildren();board.replaceChildren();rail.replaceChildren();$('query').value='';$('search').hidden=true;clearSearch();$('ink').getContext('2d').clearRect(0,0,1560,555);$('words').value='';$('name').value='';joinDraft=null}
 if(changed)msg(docs.length>1?'关闭全部 PDF？':'关闭当前文档？','未导出的改动将丢失。','关闭文档',reset);else reset()
}
actions.help=()=>msg('Yeflo PDF 编辑器','拖入 PDF，开始阅读。\n选中文字，随手标注。\n在「整理」中拖动排序，另存为新 PDF。')
actions.open=async()=>{
 if(native||window.yefloFile||!window.showOpenFilePicker)return $('files').click()
 try{
  const handles=await showOpenFilePicker({multiple:true,types:[{description:'PDF',accept:{'application/pdf':['.pdf']}}]})
  await addFiles(await Promise.all(handles.map(async handle=>Object.assign(await handle.getFile(),{handle}))))
 }catch(e){if(e.name==='AbortError')start='';else $('files').click()}
}
document.querySelector('.hero').onclick=e=>{if(!e.target.closest('button'))actions.open()}
all('[data-start]').forEach(b=>b.onclick=()=>{start=b.dataset.start;if(start==='join'){start='';actions.join()}else actions.open()})
$('open').addEventListener('click',()=>start='',true)
$('files').oncancel=()=>start=''
$('files').onchange=e=>{let files=[...e.target.files];e.target.value='';addFiles(files)}
async function addFiles(files,pos=pages.length){
 if(!$('busy').hidden)return
 let join=$('combine').open;if(join)$('combine').close()
 let errors=[],extra=[],list=docs.slice(),initial=!docs.length,existing
 for(let file of files){
 try{
 progress('正在打开 '+file.name)
 if(file.ref?.id){
  const opened=list.find(d=>d.source.ref?.id===file.ref.id)
  if(opened){existing=opened;continue}
 }
 let raw=await file.arrayBuffer()
 const digestTask=fileDigest(raw)
 const hash=file.ref?.id?null:await digestTask
 const ref=file.ref??(native?await native.postMessage({identify:file.name,hash}):await window.yefloFile?.identify(file.name,file.size,hash))
 const handle=file.handle
 let same=false
 for(const d of list){
  const s=d.source
  if(ref&&s.ref)same=ref.id===s.ref.id
  else if(handle&&s.handle)same=await handle.isSameEntry(s.handle)
  else same=file.name===d.name&&(hash??await digestTask)===s.digest
  if(same){existing=d;break}
 }
 if(same)continue
 const source={file:new Blob([raw]),sizes:[],previewID:file.previewID,ref,handle,digest:hash}
 let view=await pdfjs.getDocument({data:new Uint8Array(raw),isEvalSupported:false,useSystemFonts:true,BinaryDataFactory:LocalPDFData,useWorkerFetch:false}).promise
 source.digest=await digestTask
 if(!view.numPages)throw Error()
 source.sizes[1]=pageSize(await view.getPage(1))
 let items=Array.from({length:view.numPages},(_,i)=>({id:++uid,n:i+1,d:list.length,r:0,marks:[]}))
 source.saved=items
 list.push({key:++uid,source,view,name:file.name,items,txt:new Map()})
 extra.push(...items);rememberFile(file,ref)
 }catch(e){console.error(e);errors.push(file.name)}
 }
 progress()
 if(extra.length){
 if(!initial&&!grid){rememberReading();zoom='auto';trail=[];$('back').hidden=true}
 $('home').hidden=true;$('work').hidden=false
 if(initial){docs=list;pages=extra;savedPages=[];at=0;grid=start==='grid';syncDirty();refresh()}
 else {commit([...pages.slice(0,pos),...extra,...pages.slice(pos)],pos,list,[extra[0].id]);warn('已加入 '+extra.length+' 页')}
 if(join||start==='join')actions.join(join);if(start==='split')actions.split()
 }
 if(existing&&!extra.length&&!join){
  let dest=pages.findIndex(p=>origin(p)===existing&&p.id===existing.last)
  if(dest<0)dest=pages.findIndex(p=>origin(p)===existing)
  if(dest>=0){switchDocument(dest);warn('文件已打开，已保留当前修改')}
  else warn('该文件的页面已移除，可撤销或关闭标签后重新打开')
 }
 start=''
 if(join&&!extra.length&&!errors.length)actions.join(true)
 if(errors.length&&join){actions.join(true);$('sample').textContent='无法打开：'+errors.join('、');return}
 if(errors.length)msg('以下文件无法打开',errors.join('\n')+'\n请检查文件是否加密，或是否为有效的 PDF。')
}
function refresh(){
 drawTabs();active=null;anchor=at;setTool('');actions.closeSearch()
 if(grid&&selected.size===1&&!pages.some(p=>selected.has(p.id)))selected.clear()
 if(!grid&&(!selected.size||!pages.some(p=>selected.has(p.id))))selected=new Set([current().id])
 let name=docs[0].name.replace(/\.pdf$/i,'')
 $('doc').firstChild.textContent=grid&&docs.length>1?name+' 等 '+docs.length+' 份文件':origin(current()).name.replace(/\.pdf$/i,'')
 $('doc').title=docs.map(d=>d.name).join('\n')
 $('doc').lastChild.textContent=pages.length+' 页'+(changed?'  ·  已修改':'')
 historyLabels();btn('undo').disabled=!historyStack.length;btn('redo').disabled=!future.length
 showView()
}

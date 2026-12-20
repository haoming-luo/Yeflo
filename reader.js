let pendingMatch=null,hudTimer,paintTimer,queue=[],workers=0,tracking=0,revision=0,queryId=0,results=[],hit=0
const thumbs=new Map()
const thumbKey=p=>[origin(p).key,p.n,p.r].join('-')
function storeThumb(key,url){
 if(thumbs.has(key)){URL.revokeObjectURL(thumbs.get(key));thumbs.delete(key)}
 thumbs.set(key,url)
 if(thumbs.size>200){
  const oldest=thumbs.keys().next().value
  URL.revokeObjectURL(thumbs.get(oldest));thumbs.delete(oldest)
 }
}
function quickPage(el){
 if(!el||el.firstChild)return
 const src=rail.children[el.index]?.querySelector('.thumb img')?.src||thumbs.get(thumbKey(el.item))
 if(!src)return
 const preview=new Image();preview.className='quickPreview';preview.src=src;el.prepend(preview)
}
let readingOrder=[],localPage=new Map()
function activeIndices(){
 return grid?pages.map((_,i)=>i):readingOrder
}
function activePages(){return grid?pages:readingOrder.map(i=>pages[i])}
function rememberReading(){
 if(grid||!pages.length||reader.children[at]?.item!==current())return
 let el=reader.children[at]
 origin(current()).spot={id:current().id,zoom,offset:(reader.scrollTop-el.offsetTop)/el.offsetHeight,x:reader.scrollLeft}
}
function switchDocument(dest){
 if(grid)return goto(dest,true)
 if(pages[dest].d===current().d)return
 rememberReading()
 actions.closeSearch();$('query').value='';trail=[];$('back').hidden=true
 deselect();setTool('');at=anchor=dest;selected=new Set([current().id])
 let spot=origin(current()).spot
 zoom=spot?.zoom??'auto'
 layout();syncSidebar();sync()
 if(spot?.id===current().id){
 let page=reader.children[at]
 reader.scrollTop=page.offsetTop+spot.offset*page.offsetHeight
 reader.scrollLeft=spot.x
 }
}
function touchHUD(){
 clearTimeout(hudTimer);$('hud').classList.remove('idle')
 hudTimer=setTimeout(()=>$('hud').classList.add('idle'),1900)
}
function syncSidebar(){
 rail.source=current().d
 if(showOutline){updateOutline();return}
 for(let el of rail.children)el.hidden=el.item.d!==rail.source
 reveal(rail,rail.children[at])
}
function showView(){
 closeTools()
 liveTables.clear()
 clearTimeout(settleTimer);fastScroll=false;lastScrollTime=0
 cancelPinch()
 document.body.classList.remove('focus')
 btn('read').classList.toggle('on',!grid);btn('grid').classList.toggle('on',grid)
 btn('side').disabled=grid;btn('find').disabled=grid
 $('reading').hidden=reader.hidden=$('hud').hidden=grid
 $('arrange').hidden=board.hidden=$('gridFoot').hidden=!grid
 document.querySelector('aside').hidden=grid||!side
 cancelPaint();queue=[];revision++;watch.disconnect();tiles.disconnect()
 board.replaceChildren();rail.replaceChildren();rail.source=null
 if(grid){reader.replaceChildren();populate(board);goto(at,true)}
 else{if(side){populate(rail);syncSidebar()};layout();goto(at,true)}
 updateOutline()
 sync()
}
actions.grid=()=>{if(grid)return;closeDrawer();selected.clear();deselect();grid=true;setTool('');actions.closeSearch();showView()}
actions.read=()=>{if(!grid)return;selected=new Set([current().id]);grid=false;showView()}
function keepSpot(change){
 let page=reader.children[at]
 if(!page)return change()
 let frac=(reader.scrollTop+reader.clientHeight*.4-page.offsetTop)/page.offsetHeight
 let u=(reader.scrollLeft+reader.clientWidth/2-page.offsetLeft)/page.offsetWidth
 change()
 let el=reader.children[at]
 if(!el)return
 tracking=performance.now()+140
 reader.scrollTop=el.offsetTop+frac*el.offsetHeight-reader.clientHeight*.4
 reader.scrollLeft=zoom==='width'||zoom==='fit'?0:el.offsetLeft+u*el.offsetWidth-reader.clientWidth/2
}
actions.side=()=>{if(!grid)keepSpot(()=>{side=!side;showView()})}
actions.focus=()=>keepSpot(()=>{document.body.classList.toggle('focus');actions.closeSearch();layout()})
function currentDirty(){
 if(!changed||grid||docs.length<2||!pages.length)return changed
 const d=origin(current())
 return differs(activePages(),expectedPages().filter(p=>(p.key??origin(p).key)===d.key))
}
function updateState(){
 let index=grid?at:localPage.get(at),count=grid?pages.length:readingOrder.length
 $('total').textContent='/ '+count
 if(!grid){$('doc').firstChild.textContent=origin(current()).name.replace(/\.pdf$/i,'');$('doc').lastChild.textContent=count+' 页'+(currentDirty()?' · 已修改':'')}
 if(document.activeElement!==$('page'))$('page').value=index+1
 $('scale').textContent=Math.round(scale*100)+'%'
 btn('prev').disabled=!index;btn('next').disabled=index===count-1
}
function sync(previous){
 syncTabs();updateRecognition()
 btn('clearSelection').disabled=!selected.size;btn('all').disabled=selected.size===pages.length
 for(let key of ['retain','copy'])btn(key).disabled=!selected.size||(key==='retain'&&selected.size===pages.length)
 for(let b of all('[data-do=rotate]'))b.disabled=!selected.size
 let tilesToSync=!grid&&Number.isInteger(previous)?[rail.children[previous],rail.children[at]].filter(Boolean):(grid?board:rail).children
 for(let el of tilesToSync){el.tabIndex=el.index===at?0:-1;el.classList.toggle('sel',selected.has(el.item.id));el.setAttribute('aria-pressed',String(selected.has(el.item.id)))}
 $('status').textContent=pages.length+' 页 · 已选 '+selected.size+' 页'
 btn('remove').disabled=!selected.size||selected.size===pages.length
 updateState()
}
function reveal(box,el){
 if(!el||box.hidden)return
 let a=box.getBoundingClientRect(),b=el.getBoundingClientRect()
 if(b.top<a.top||b.bottom>a.bottom)box.scrollTop+=b.top-a.top-(a.height-b.height)/2
}
function goto(i,keep=false){
 if(!grid&&!localPage.has(i))return
 at=clamp(i,0,pages.length-1)
 if(!keep){closeDrawer();deselect();selected=new Set([current().id]);anchor=at}
 if(grid)reveal(board,board.children[at])
 else{
 tracking=performance.now()+120
 if((zoom==='width'||zoom==='fit')&&Math.abs(dims(current()).w*scale-reader.children[at].offsetWidth)<1){
 let {w,h}=dims(current()),target=(reader.clientWidth-(native?40:46))/w
 if(zoom==='fit')target=Math.min(target,(reader.clientHeight-55)/h)
 if(Math.abs(target-scale)>.006)layout()
 }
 reader.scrollTop=reader.children[at].offsetTop-20
 const targetPage=reader.children[at]
 quickPage(targetPage)
 backgroundAfter=0;fastScroll=false;clearTimeout(settleTimer)
 if(!targetPage.done&&!targetPage.loading){
  for(let el of painting)if(el!==targetPage&&Math.abs(el.index-at)>1&&el.job){el.retry=true;el.job.cancel()}
  enqueue(targetPage,false)
 }
 if(side&&rail.source!==current().d)syncSidebar()
 reveal(rail,rail.children[at]);touchHUD()
 }
 sync()
}
actions.next=()=>goto(readingOrder[localPage.get(at)+1]);actions.prev=()=>goto(readingOrder[localPage.get(at)-1])
$('page').onfocus=e=>e.target.select()
$('page').onchange=e=>{let n=+e.target.value;if(Number.isInteger(n)&&n>0)goto(readingOrder[n-1]);e.target.value=localPage.get(at)+1}
$('page').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
function layout(preserve=false){
 clearTimeout(paintTimer)
 liveTables.clear()
 cancelPinch()
 if(grid||!pages.length)return
 readingOrder=pages.flatMap((p,i)=>p.d===current().d?[i]:[])
 localPage=new Map(readingOrder.map((i,j)=>[i,j]))
 let old=reader.children[at],frac=preserve&&old?(reader.scrollTop-old.offsetTop)/old.offsetHeight:0
 let readerCache=new Map()
 for(let canvas of reader.querySelectorAll('.sheet>canvas'))readerCache.set(canvas.parentNode.item,canvas)
 cancelPaint();watch.disconnect();reader.replaceChildren()
 let {w,h}=dims(current()),fitWidth=(reader.clientWidth-(native?40:46))/w
 scale=zoom==='auto'?Math.min(fitWidth,1.26):zoom==='width'?fitWidth:zoom==='fit'?Math.min(fitWidth,(reader.clientHeight-55)/h):zoom
 scale=clamp(scale,.04,6)
 let frag=document.createDocumentFragment()
 for(let [i,p] of pages.entries()){
 let dim=dims(p),el=document.createElement('div')
 el.item=p;el.index=i;el.className='sheet';el.hidden=!localPage.has(i)
 el.style.marginInline=zoom==='width'||zoom==='fit'?'auto':''
 el.style.width=dim.w*scale+'px';el.style.height=dim.h*scale+'px'
 let previous=readerCache.get(p)
 if(previous){el.append(previous);paintMarks(el)}
 el.oncontextmenu=e=>paperMenu(e,el);el.onpointerdown=e=>sheetPointer(e,el);frag.append(el)
 }
 reader.append(frag);for(let i of readingOrder)watch.observe(reader.children[i])
 enqueue(reader.children[at],false)
 tracking=performance.now()+120
 let el=reader.children[at]
 reader.scrollTop=el.offsetTop+frac*el.offsetHeight-(!preserve?20:0)
 reader.scrollLeft=zoom==='width'||zoom==='fit'?0:(reader.scrollWidth-reader.clientWidth)/2
 touchHUD();updateState()
}
function manualZoom(z){return clamp(z,Math.min(.4,scale),Math.max(4,scale))}
function setZoom(z){keepSpot(()=>{zoom=z;layout()})}
actions.width=()=>setZoom('width');actions.in=()=>setZoom(manualZoom(scale*1.15));actions.out=()=>setZoom(manualZoom(scale/1.15));actions.zoom=()=>setZoom(zoom==='width'?'fit':'width');actions.fit=()=>{zoom='fit';layout();goto(at,true)}
const moreTools=$('moreTools'),extraTools=$('extraTools')
function closeTools(){
 extraTools.hidden=true
 moreTools.setAttribute('aria-expanded','false')
}
moreTools.onclick=()=>{
 if(!extraTools.hidden)return closeTools()
 extraTools.replaceChildren()
 for(const original of $('arrange').querySelectorAll('button[data-do]')){
  if(getComputedStyle(original).display!=='none')continue
  const b=document.createElement('button')
  b.textContent=original.textContent
  b.disabled=original.disabled
  b.onclick=()=>{closeTools();moreTools.focus();original.click()}
  extraTools.append(b)
 }
 const r=moreTools.getBoundingClientRect()
 extraTools.style.right=Math.max(8,innerWidth-r.right)+'px'
 extraTools.style.top=r.bottom+4+'px'
 extraTools.hidden=false
 moreTools.setAttribute('aria-expanded','true')
}
const compactReader=matchMedia('(max-width:700px)')
let wideSide=true
function closeDrawer(){
 if(compactReader.matches&&side&&!grid){
  side=false
  document.querySelector('aside').hidden=true
 }
}
document.addEventListener('pointerdown',e=>{
 if(!extraTools.hidden&&!e.target.closest('#moreTools,#extraTools'))closeTools()
 if(e.target.closest('main'))closeDrawer()
},true)
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||document.querySelector('dialog[open]'))return
 if(!extraTools.hidden){closeTools();moreTools.focus()}
 else if(compactReader.matches&&side&&!grid)closeDrawer()
 else return
 e.stopImmediatePropagation();e.preventDefault()
},true)
compactReader.addEventListener('change',()=>{
 if(compactReader.matches){wideSide=side;side=false}
 else side=wideSide
 if(!pages.length||grid)return
 document.querySelector('aside').hidden=!side
 if(side){if(!rail.children.length)populate(rail);syncSidebar();updateOutline()}
 window.onresize()
})
window.onresize=()=>{
 closeTools()
 clearTimeout(paintTimer)
 if(grid||!pages.length)return
 const width=reader.clientWidth,height=reader.clientHeight
 paintTimer=setTimeout(()=>{
  if(!pages.length||grid||typeof zoom==='number')return
  const {w,h}=dims(current()),fit=(width-(native?40:46))/w
  const wanted=clamp(zoom==='auto'?Math.min(fit,1.26):zoom==='width'?fit:Math.min(fit,(height-55)/h),.04,6)
  if(Math.abs(wanted-scale)>.001)layout(true)
 },110)
}

reader.onmousemove=e=>{if(e.clientY>innerHeight-94)touchHUD()}
let settleTimer,fastScroll=false,lastScrollTime=0,lastScrollY=0
function resumePaint(){
 fastScroll=false
 queueRecognition()
 queue=queue.filter(([el])=>el.visible&&el.isConnected&&!el.done)
 queue.sort(([a,smallA],[b,smallB])=>Number(smallA)-Number(smallB)||Math.abs(a.index-at)-Math.abs(b.index-at))
 pump()
}
reader.onscroll=()=>{
 queueRecognition()
 touchHUD()
 if(grid||!pages.length||performance.now()<tracking)return
 let now=performance.now(),y=reader.scrollTop,dt=now-lastScrollTime
 let distance=Math.abs(y-lastScrollY)
 lastScrollTime=now;lastScrollY=y
 if(fastScroll||distance>reader.clientHeight*.65||dt<110&&distance>Math.max(65,dt*3)){
 fastScroll=true;clearTimeout(settleTimer);settleTimer=setTimeout(resumePaint,65)
 }
 let t=y+reader.clientHeight*.35,i=at
 let pos=localPage.get(i)
 if(t<reader.children[i].offsetTop||pos+1<readingOrder.length&&reader.children[readingOrder[pos+1]].offsetTop<t){
 let lo=0,hi=readingOrder.length
 while(lo+1<hi){
 let mid=(lo+hi)>>1
 if(reader.children[readingOrder[mid]].offsetTop<=t)lo=mid;else hi=mid
 }
 i=readingOrder[lo]
 }


 if(reader.scrollTop>10&&reader.scrollHeight-reader.clientHeight-reader.scrollTop<3)i=readingOrder.at(-1)
 if(i!==at){let previous=at;deselect();at=i;anchor=i;selected=new Set([current().id]);sync(previous);reveal(rail,rail.children[i])}
}
function populate(box){
 let frag=document.createDocumentFragment()
 for(let [i,p] of pages.entries()){
 let el=document.createElement('div'),{w,h}=dims(p)
 el.item=p;el.index=i;el.className='tile'
 if(box===rail)el.hidden=p.d!==current().d
 el.tabIndex=i===at?0:-1;el.setAttribute('role','button')
 el.setAttribute('aria-label','第 '+(i+1)+' 页，'+origin(p).name+' 原第 '+p.n+' 页')
 el.title=origin(p).name+' · 第 '+p.n+' 页'
 el.innerHTML='<div class="frame"><div class="thumb"></div></div><div class="cap">'+(box===rail?p.n:i+1)+(box===board&&docs.length>1?'<span>'+badge(p)+'</span>':'')+(p.marks.length?' ✎':'')+'</div>'
 let thumb=el.querySelector('.thumb');thumb.style.aspectRatio=w+'/'+h
 thumb.parentNode.style.aspectRatio=Math.max(.78,w/h)
 const cached=thumbs.get(thumbKey(p))
 if(cached){paintThumb(el,cached);el.done=true}
 if(w/h<.78)thumb.style.height='100%';else thumb.style.width='100%'
 if(box===rail){
 el.onpointerenter=()=>{
  clearTimeout(hoverPageTimer)
  hoverPageTimer=setTimeout(()=>{
   if(grid||fastScroll||!el.isConnected||!localPage.has(i))return
   const target=reader.children[i]
   if(!target||target.done||target.loading||target.visible)return
   if(warmPage&&warmPage!==target&&!warmPage.inView){
    warmPage.visible=false;warmPage.job?.cancel()
    if(!warmPage.loading){warmPage.replaceChildren();warmPage.done=false}
   }
   warmPage=target;enqueue(target,false)
  },65)
 }
 el.onpointerleave=()=>clearTimeout(hoverPageTimer)
 el.onclick=e=>{el.focus({preventScroll:true});pick(i,e);closeDrawer()}
 el.oncontextmenu=e=>e.preventDefault()
 el.ondragstart=e=>e.preventDefault()
 }else{
 el.onpointerdown=e=>beginDrag(e,el,box)
 el.ondblclick=()=>{at=i;actions.read();goto(i)}
 el.oncontextmenu=e=>menuAt(e,el)
 }
 frag.append(el)
 }
 box.append(frag);for(let el of box.children)tiles.observe(el)
}
function paintThumb(el,src){
 let a=el.querySelector('.thumb'),img=new Image();img.src=src;img.draggable=false;a.replaceChildren(img);paintFolio(a,el.item)
 for(let m of el.item.marks){let b=new Image();b.src=m.src;position(b,m);a.append(b)}
}
const painting=new Set()
let backgroundAfter=0,backgroundTimer,hoverPageTimer,warmPage
function cancelPaint(){
 clearTimeout(hoverPageTimer);warmPage=null
 for(let el of painting)if(!el.isConnected||!el.classList.contains('tile')||el.parentNode!==(grid?board:rail))el.job?.cancel()
}
function enqueue(el,small){
 el.visible=true
 if(el.loading||el.done||queue.some(([item])=>item===el))return
 if(!small&&el.index===at)queue.unshift([el,small])
 else queue.push([el,small])
 pump()
}
function pump(){
 if(fastScroll&&!grid){
  const sheet=reader.children[at]
  if(sheet&&!sheet.firstChild)quickPage(sheet)
  return
 }
 if(!grid&&reader.children[at]?.loading&&!reader.children[at].done)return
 const priority=(el,small)=>el===warmPage&&el.index!==at?1.5:Math.abs(el.index-at)*2+Number(small)
 queue.sort(([a,sa],[b,sb])=>priority(a,sa)-priority(b,sb))
 while(workers<(grid?4:2)&&queue.length){
 let [el,small]=queue.shift()
 if(!el.isConnected||el.loading||!el.visible||el.done)continue
 if(!grid&&el.index!==at&&performance.now()<backgroundAfter){
  queue.unshift([el,small]);clearTimeout(backgroundTimer)
  backgroundTimer=setTimeout(pump,Math.ceil(backgroundAfter-performance.now())+1)
  return
 }
 if(workers&&!grid&&el.index!==at&&[...painting].some(a=>a.index===at)){
  queue.unshift([el,small]);return
 }
 workers++;el.loading=true;painting.add(el)
 paintPage(el,small).catch(e=>{if(el.isConnected&&e.name!=='RenderingCancelledException'){console.error(e);el.title='此页预览失败';if(!small)warn('第 '+(el.index+1)+' 页预览失败')}}).finally(()=>{workers--;painting.delete(el);el.job=null;el.loading=false;if(el.visible&&el.isConnected&&el.retry&&!el.done){el.retry=false;enqueue(el,small)}pump()})
 if(!small&&el.index===at&&!grid)return
 }
}
const tiles=new IntersectionObserver(entries=>{for(let e of entries){if(e.isIntersecting)enqueue(e.target,true);else{e.target.visible=false;if(e.target.job){e.target.retry=true;e.target.job.cancel()}}}},{rootMargin:'260px'})
const watch=new IntersectionObserver(entries=>{
 for(let e of entries){
 let el=e.target
 el.inView=e.isIntersecting
 if(e.isIntersecting){
 if(!el.done&&el.isConnected)quickPage(el)
 enqueue(el,false)
 }
 else{el.visible=false;if(window.getSelection()?.containsNode(el,true))continue;if(el.job){el.retry=true;el.job.cancel()}if(el.done||el.firstChild&&!el.loading){el.replaceChildren();el.done=false}}
 }
},{root:reader,rootMargin:'420px'})
async function paintPage(el,small){
 let p=el.item,key=thumbKey(p),doc=origin(p)
 if(small&&thumbs.has(key)){paintThumb(el,thumbs.get(key));el.done=true;return}
 if(small&&doc.source.previewID&&!p.r){
  const jpg=await window.webkit.messageHandlers.thumbnail.postMessage({id:doc.source.previewID,page:p.n}).catch(()=>null)
  if(!el.isConnected||!el.visible){el.retry=true;return}
  if(jpg){
   const url='data:image/jpeg;base64,'+jpg
   storeThumb(key,url);paintThumb(el,url);el.done=true
   if(!doc.source.sizes[p.n]){
    const pg=await doc.view.getPage(p.n)
    if(!el.isConnected)return
    const size=pageSize(pg),first=doc.source.sizes[1]
    doc.source.sizes[p.n]=size
    if(size.w!==first.w||size.h!==first.h)updatePageGeometry(doc,p.n)
   }
   return
  }
 }
 let pg=await doc.view.getPage(p.n)
 if(!el.isConnected||!el.visible){el.retry=true;return}
 if(!doc.source.sizes[p.n]){
  const size=pageSize(pg),first=doc.source.sizes[1]
  doc.source.sizes[p.n]=size
  if(size.w!==first.w||size.h!==first.h)updatePageGeometry(doc,p.n)
 }
 let {w,h}=dims(p),s=small?440/Math.max(w,h):Math.min(scale*Math.max(2.2,devicePixelRatio*1.15),5200/Math.max(w,h),Math.sqrt(16000000/(w*h)))
 let rotation=(pg.rotate+p.r+360)%360,v=pg.getViewport({scale:s,rotation}),c=document.createElement('canvas')
 c.width=Math.ceil(v.width);c.height=Math.ceil(v.height)
 const full=small&&!grid&&reader.children[el.index]?.done&&reader.children[el.index].querySelector(':scope > canvas')
 if(full)c.getContext('2d').drawImage(full,0,0,c.width,c.height)
 else{
  el.job=pg.render({canvasContext:c.getContext('2d'),viewport:v,intent:native?'print':'display'})
  await el.job.promise;el.job=null
 }
 if(!el.isConnected||!el.visible){el.retry=true;return}
 if(small){
 let blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94));if(!blob||!el.isConnected)return;let url=URL.createObjectURL(blob);storeThumb(key,url)
 paintThumb(el,url);c.width=0
 }else{
 el.querySelector(":scope > canvas,:scope > .quickPreview")?.remove();el.prepend(c);paintMarks(el)
 let txt=document.createElement('div');txt.className='txt'
 let v2=pg.getViewport({scale,rotation})
 txt.style.setProperty('--total-scale-factor',scale)
 el.insertBefore(txt,c.nextSibling)
 try{
 const items=[]
 const source=pg.streamTextContent().pipeThrough(new TransformStream({transform(chunk,out){
  for(const item of chunk.items)if(item.str)items.push(item)
  out.enqueue(chunk)
 }}))
 let layer=new pdfjs.TextLayer({textContentSource:source,container:txt,viewport:v2})
 await layer.render()
 if(!doc.txt.has(p.n))doc.txt.set(p.n,searchIndex(items.map(t=>t.str)).text)
 if(!rotation)indexTextRuns(txt,layer.textDivs,items,pg,v2)
 await links(el,pg,v2)
 if(el.visible&&txt.childElementCount)liveTables.prepare(txt,pg,v2)
 }catch(e){txt.dataset.error=String(e);console.warn(e)}
 }
 if(!small&&el.isConnected){restoreRecognition(el);await document.fonts.ready;highlightText(el)}
 el.done=true;if(!small)updateRecognition()
 if(!el.visible&&!small){el.replaceChildren();el.done=false}
 if(!small&&el.index===at)backgroundAfter=performance.now()+70
 if(!small&&el.index===at&&side&&!showOutline&&el.visible&&el.isConnected){
  let tile=rail.children[el.index]
  if(tile&&!tile.done&&!tile.loading){
   const mini=document.createElement('canvas'),factor=440/Math.max(c.width,c.height)
   mini.width=Math.ceil(c.width*factor);mini.height=Math.ceil(c.height*factor)
   mini.getContext('2d').drawImage(c,0,0,mini.width,mini.height)
   const src=mini.toDataURL('image/jpeg',.94)
   storeThumb(key,src);paintThumb(tile,src);tile.done=true
  }
 }
 if(!small||grid)pg.cleanup()
}
function updatePageGeometry(doc,n){
 const root=grid?board:rail
 for(let [i,p] of pages.entries()){
  if(origin(p).source!==doc.source||p.n!==n)continue
  let {w,h}=dims(p),sheet=reader.children[i],thumb=root.children[i]?.querySelector('.thumb')
  if(thumb){
   thumb.style.aspectRatio=w+'/'+h
   thumb.parentNode.style.aspectRatio=Math.max(.78,w/h)
   thumb.style.height=w/h<.78?'100%':''
   thumb.style.width=w/h<.78?'':'100%'
  }
  if(sheet){
   let diff=h*scale-parseFloat(sheet.style.height)
   sheet.style.width=w*scale+'px';sheet.style.height=h*scale+'px'
   if(i<at&&!sheet.hidden)reader.scrollTop+=diff
  }
 }
}
function clearSearch(){pendingMatch=null;queryId++;results=[];hit=0;$('hits').textContent='';pageMatches.clear();all('.searchMark').forEach(n=>n.remove())}
actions.closeSearch=()=>{clearSearch();$('search').hidden=true}
actions.find=()=>{if(grid)actions.read();$('search').hidden=false;$('query').focus();$('query').select();findText()}
// Match normalized text, but retain UTF-16 offsets into the original PDF spans.
function searchIndex(parts,map=false){
 let text='',positions=[]
 for(let part of parts){
 let raw=map?part.data:part,offset=0
 for(let ch of raw){
 let folded=ch.normalize('NFKC').toLowerCase()
 if(!/^[\s\u00ad\u200b\ufeff]+$/u.test(folded)){
 text+=folded
 if(map)for(let j=0;j<folded.length;j++)positions.push({node:part,start:offset,end:offset+ch.length})
 }
 offset+=ch.length
 }
 }
 return {text,positions}
}
function highlightText(el){
 el.querySelectorAll('.searchMark').forEach(m=>m.remove())
 if($('search').hidden||!results.length)return
 let matches=pageMatches.get(el.index)
 if(!matches)return
 let nodes=[...el.querySelectorAll('.txt span')].map(n=>n.firstChild).filter(n=>n?.nodeType===3)
 if(!nodes.length)return
 let {positions}=searchIndex(nodes,true),box=el.getBoundingClientRect(),frag=document.createDocumentFragment()
 for(let m of matches){
 let a=positions[m.start],b=positions[m.end-1]
 if(!a||!b)continue
 let range=document.createRange()
 range.setStart(a.node,a.start);range.setEnd(b.node,b.end)
 for(let rect of range.getClientRects()){
 if(!rect.width||!rect.height)continue
 let mark=document.createElement('div')
 mark.className='searchMark'+(m.id===hit?' current':'')
 mark.dataset.hit=m.id
 position(mark,{x:(rect.left-box.left)/box.width,y:(rect.top-box.top)/box.height,w:rect.width/box.width,h:rect.height/box.height})
 frag.append(mark)
 }
 }
 el.append(frag)
 if(pendingMatch===el)showHit(el)
}
function showHit(el){
 let n=el.querySelector('.searchMark.current')
 if(!n)return
 pendingMatch=null
 let b=reader.getBoundingClientRect(),r=n.getBoundingClientRect()
 if(r.top<b.top+75||r.bottom>b.bottom-74)reader.scrollTop+=r.top-b.top-b.height*.4
 if(r.left<b.left||r.right>b.right)reader.scrollLeft+=r.left-b.left-b.width*.4
}
async function extractContent(page){
 const stream=page.streamTextContent().getReader(),items=[]
 try{
 while(true){
 let {value,done}=await stream.read()
 if(done)break
 items.push(...value.items)
 }
 }finally{stream.releaseLock()}
 return {items}
}
const pageMatches=new Map(),pendingText=new WeakMap()
function indexPage(d,n){
 if(d.txt.has(n))return d.txt.get(n)
 if(!pendingText.has(d))pendingText.set(d,new Map())
 const jobs=pendingText.get(d)
 if(!jobs.has(n))jobs.set(n,d.view.getPage(n).then(extractContent).then(content=>{
  const text=searchIndex(content.items.map(t=>t.str||'')).text
  d.txt.set(n,text)
  return text
 }).finally(()=>jobs.delete(n)))
 return jobs.get(n)
}
async function findText(){
 clearSearch()
 let id=queryId,q=searchIndex([$('query').value]).text
 if(!q)return
 $('hits').textContent='查找中'
 let found=[],byPage=new Map()
 for(let i of readingOrder){
 let p=pages[i],d=origin(p)
 let rows=d.recognized?.get(p.n+':'+p.r)
 if(!rows&&!d.txt.has(p.n)){
 try{
 await indexPage(d,p.n)
 }catch{if(id!==queryId)return;continue}
 }
 if(id!==queryId)return
 let text=rows?searchIndex(rows.map(r=>r.text)).text:d.txt.get(p.n)
 for(let j=text.indexOf(q);j>=0;j=text.indexOf(q,j+q.length)){
 let match={page:i,start:j,end:j+q.length,id:found.length}
 found.push(match)
 if(!byPage.has(i))byPage.set(i,[])
 byPage.get(i).push(match)
 }
 }
 await document.fonts.ready
 if(id!==queryId)return
 results=found
 for(let [i,ms] of byPage){pageMatches.set(i,ms);if(reader.children[i]?.done)highlightText(reader.children[i])}
 if(results.length)seek(0);else $('hits').textContent='0 个匹配'
}
function seek(delta){
 if(!results.length)return
 hit=(hit+delta+results.length)%results.length
 let i=results[hit].page
 $('hits').textContent=(hit+1)+' / '+results.length+' 个'
 if(at!==i)goto(i)
 let el=reader.children[i]
 pendingMatch=el
 for(let m of reader.querySelectorAll('.searchMark.current'))m.classList.remove('current')
 for(let m of el.querySelectorAll('[data-hit="'+hit+'"]'))m.classList.add('current')
 showHit(el)
}
actions.prevHit=()=>seek(-1);actions.nextHit=()=>seek(1)
$('query').oninput=findText;$('query').onkeydown=e=>{if(e.key==='Enter')seek(e.shiftKey?-1:1)}
$('density').oninput=e=>board.style.setProperty('--cell',e.target.value+'px')

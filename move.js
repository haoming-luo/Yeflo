let slot=document.createElement('div');slot.id='slot';slot.hidden=true;document.body.append(slot)
function gap(box,x,y){
 let b=box.getBoundingClientRect()
 if(!b.width||!b.height||x<b.left||x>b.right||y<b.top||y>b.bottom){slot.hidden=true;return null}
 let best=Infinity,r,index
 for(let tile of box.children){
 if(tile.hidden)continue
 let a=tile.getBoundingClientRect()
 if(a.bottom<b.top||a.top>b.bottom)continue
 let cost=Math.max(0,Math.abs(y-a.top-a.height/2)-a.height/2)*8+Math.abs(x-a.left-a.width/2)
 if(cost<best){best=cost;r=a;index=tile.index}
 }
 if(!r)return null
 let after=x>r.left+r.width/2
 let v=[after?r.right+10:r.left-12,r.top,3,r.height]
 ;['left','top','width','height'].forEach((k,i)=>slot.style[k]=v[i]+'px')
 let pos=index+Number(after)
 let tip=slot.firstChild||slot.appendChild(document.createElement('b'))
 tip.textContent=pos===pages.length?'放到文档末尾':'插到第 '+(pos+1)+' 页前'
 tip.style.left=clamp(v[0]+v[2]/2,76,innerWidth-76)+'px'
 tip.style.top=clamp(v[1]-34,8,innerHeight-40)+'px'
 slot.hidden=false;return pos
}
function pick(i,e){
 if(e.shiftKey){
 if(!grid&&!e.metaKey&&!e.ctrlKey)selected.clear()
 for(let j=Math.min(anchor,i);j<=Math.max(anchor,i);j++)if(grid||pages[j].d===pages[i].d)selected.add(pages[j].id)
 }else{
 let id=pages[i].id
 if(!grid)deselect()
 if(!grid&&!(e.metaKey||e.ctrlKey))selected.clear()
 if(grid&&selected.has(id)){selected.delete(id);anchor=i;goto(i,true);return}
 if(selected.has(id)&&selected.size>1){selected.delete(id);i=pages.findIndex(p=>selected.has(p.id))}
 else selected.add(id)
 anchor=i
 }
 goto(i,true)
}
// Dragging a page reorders it. Dragging the surrounding canvas selects pages.
let marquee
const band=document.createElement('div')
band.id='marquee';band.hidden=true;document.body.append(band)
function endBand(cancel=false){
 if(!marquee)return
 const m=marquee
 marquee=null;cancelAnimationFrame(m.frame);band.hidden=true
 if(board.hasPointerCapture(m.id))board.releasePointerCapture(m.id)
 if(cancel)selected=m.base
 else if(!m.moved&&!m.add)selected.clear()
 else if(m.last!=null)at=anchor=m.last
 sync()
}
function paintBand(){
 const m=marquee
 if(!m?.moved)return
 cancelAnimationFrame(m.frame)
 const r=m.rect
 let dy=m.y<r.top+30?m.y-r.top-30:m.y>r.bottom-30?m.y-r.bottom+30:0
 let old=board.scrollTop
 if(dy)board.scrollTop+=clamp(dy*.45,-22,22)
 let x=clamp(m.x,r.left,r.right),y=clamp(m.y,r.top,r.bottom)+board.scrollTop
 let left=Math.min(m.x0,x),right=Math.max(m.x0,x),top=Math.min(m.y0,y),bottom=Math.max(m.y0,y)
 let screenTop=Math.max(r.top,top-board.scrollTop)
 band.hidden=false
 Object.assign(band.style,{left:left+'px',top:screenTop+'px',width:right-left+'px',height:Math.max(0,Math.min(r.bottom,bottom-board.scrollTop)-screenTop)+'px'})
 let next=new Set(m.add?m.base:[])
 m.last=null
 for(let a of m.tiles){
 if(a.right<=left||a.left>=right||a.bottom<=top||a.top>=bottom)continue
 if(m.toggle&&m.base.has(a.id))next.delete(a.id)
 else next.add(a.id)
 if(m.last==null||y>=m.y0)m.last=a.i
 }
 if(next.size!==selected.size||[...next].some(id=>!selected.has(id))){selected=next;sync()}
 if(board.scrollTop!==old)m.frame=requestAnimationFrame(paintBand)
}
board.addEventListener('pointerdown',e=>{
 if(!grid||drag||marquee||e.target!==board||e.button!==0||e.pointerType==='touch')return
 const rect=board.getBoundingClientRect()
 if(e.clientX>=rect.left+board.clientWidth||e.clientY>=rect.top+board.clientHeight)return
 e.preventDefault();board.setPointerCapture(e.pointerId)
 marquee={rect,id:e.pointerId,x0:e.clientX,y0:e.clientY+board.scrollTop,initialY:e.clientY,
 base:new Set(selected),add:e.shiftKey||e.metaKey||e.ctrlKey,toggle:e.metaKey||e.ctrlKey,
 tiles:Array.from(board.children,t=>{
 let r=t.querySelector('.thumb').getBoundingClientRect()
 return {i:t.index,id:t.item.id,left:r.left,right:r.right,top:r.top+board.scrollTop,bottom:r.bottom+board.scrollTop}
 })}
})
board.addEventListener('pointermove',e=>{
 let m=marquee
 if(!m||m.id!==e.pointerId)return
 m.x=e.clientX;m.y=e.clientY
 if(!m.moved&&Math.hypot(m.x-m.x0,m.y-m.initialY)<4)return
 m.moved=true;paintBand()
})
board.addEventListener('pointerup',e=>{if(marquee?.id===e.pointerId)endBand()})
for(let event of ['pointercancel','lostpointercapture'])board.addEventListener(event,()=>endBand(true))
for(let event of ['blur','resize'])window.addEventListener(event,()=>endBand(true))
function beginDrag(e,el,box){
 if(!grid||box!==board||e.button!==0||drag)return
 let d=drag={x:e.clientX,y:e.clientY,pos:null,box,el}
 el.setPointerCapture(e.pointerId)
 el.onpointermove=f=>{
 if(d!==drag)return
 d.x=f.clientX;d.y=f.clientY
 if(!d.ghost&&Math.hypot(d.x-e.clientX,d.y-e.clientY)>6){
 if(!selected.has(el.item.id)){selected=new Set([el.item.id]);sync()}
 let g=d.ghost=document.createElement('div');g.id='ghost';g.classList.toggle('stack',selected.size>1)
 let im=el.querySelector('.thumb').cloneNode(true)
 im.style.width='100%';im.style.height='auto';g.style.width='112px';g.append(im)
 let count=document.createElement('b');count.textContent=selected.size;g.append(count);document.body.append(g)
 for(let tile of box.children)tile.classList.toggle('moved',selected.has(tile.item.id))
 function tick(){
 if(d!==drag)return
 let rect=box.getBoundingClientRect(),delta=d.y<rect.top+54?d.y-rect.top-54:d.y>rect.bottom-54?d.y-rect.bottom+54:0
 if(delta)box.scrollTop+=clamp(delta*.32,-21,21)
 g.style.left=d.x-55+'px';g.style.top=d.y-35+'px'
 d.pos=gap(box,d.x,d.y)
 requestAnimationFrame(tick)
 }
 tick()
 }
 if(d.ghost)d.pos=gap(box,d.x,d.y)
 }
 el.onpointerup=f=>{
 if(d!==drag)return
 let pos=d.ghost?gap(box,f.clientX,f.clientY):null
 stopDrag()
 if(!d.ghost){el.focus({preventScroll:true});pick(el.index,f);return}
 if(pos===null)return
 let rest=p=>!selected.has(p.id),group=pages.filter(p=>!rest(p)),left=pages.slice(0,pos).filter(rest)
 let next=[...left,...group,...pages.slice(pos).filter(rest)]
 if(next.every((p,i)=>p===pages[i]))return
 let before=new Map([...box.children].map(n=>[n.item.id,n.getBoundingClientRect()]))
 commit(next,left.length,docs,group.map(p=>p.id))
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
 for(let n of box.children){
 let start=before.get(n.item.id),end=n.getBoundingClientRect()
 if(end.bottom<0||end.top>innerHeight)continue
 let dx=start.left-end.left,dy=start.top-end.top
 n.animate(selected.has(n.item.id)?[{transform:'scale(.91)',opacity:.55},{transform:'scale(1)',opacity:1}]:[{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],{duration:240,easing:'cubic-bezier(.2,.75,.25,1)'})
 }
 }
 el.onpointercancel=stopDrag
}
function stopDrag(){
 drag?.ghost?.remove();drag=null;slot.hidden=true;all('.moved').forEach(n=>n.classList.remove('moved'))
}
window.addEventListener('blur',()=>{stopDrag();clearDrop()})
let external=null
function quickTarget(x,y){
 return !pages.length&&document.elementFromPoint(x,y)?.closest('[data-start]')
}
function clearDrop(){$('combine').classList.remove('over');all('.over').forEach(n=>n.classList.remove('over'));$('drop').hidden=true;slot.hidden=true;external=null}
window.ondragover=e=>{
 e.preventDefault()
 if($('combine').open){$('combine').classList.add('over');e.dataTransfer.dropEffect='copy';return}
 if(document.querySelector('dialog[open]')||!$('busy').hidden)return
 if(!Array.from(e.dataTransfer.types).includes('Files'))return
 e.dataTransfer.dropEffect='copy'
 if(!pages.length){
 let target=quickTarget(e.clientX,e.clientY)||document.querySelector('.hero')
 for(let n of all('.hero,[data-start]'))n.classList.toggle('over',n===target)
 return
 }
 external=pages.length&&grid?gap(board,e.clientX,e.clientY):null
 $('drop').hidden=external!=null
 $('target').textContent='打开 PDF'
}
window.ondragleave=e=>{if(!e.relatedTarget)clearDrop()}
window.ondrop=e=>{
 e.preventDefault();let pos=external??pages.length;clearDrop()
 if(document.querySelector('dialog[open]:not(#combine)'))return
 let files=[...e.dataTransfer.files];if(files.length){
 start=quickTarget(e.clientX,e.clientY)?.dataset?.start||''
 if(!native&&!window.yefloFile&&e.dataTransfer.items[0]?.getAsFileSystemHandle){
  const items=[...e.dataTransfer.items].filter(i=>i.kind==='file')
  Promise.all(items.map(i=>i.getAsFileSystemHandle().catch(()=>null))).then(handles=>{
   files.forEach((file,i)=>{if(handles[i]?.kind==='file')file.handle=handles[i]})
   addFiles(files,pos)
  })
 }else addFiles(files,pos)
 }
}
function menuAt(e,el){
 e.preventDefault()
 if(!selected.has(el.item.id))pick(el.index,{})
 let m=$('context');m.replaceChildren()
 for(let [k,name] of [['relocate','移动到…'],['extract','提取所选页面'],['rotate','逆时针旋转'],['copy','复制页面'],['remove','删除页面']]){
 let b=document.createElement('button');b.textContent=name;b.onclick=()=>{m.hidden=true;action(k)};m.append(b)
 }
 m.hidden=false;m.style.left=Math.min(innerWidth-m.offsetWidth-6,e.clientX)+'px';m.style.top=Math.min(innerHeight-m.offsetHeight-6,e.clientY)+'px'
}
window.addEventListener('pointerdown',e=>{if(!e.target.closest('#context'))$('context').hidden=true;if(!e.target.closest('#palette,[data-do=color]'))$('palette').hidden=true})
actions.clearSelection=()=>{selected.clear();anchor=at;sync()}
actions.all=()=>{selected=new Set(activePages().map(p=>p.id));sync()}
actions.remove=()=>{if(selected.size>=pages.length)return warn('请至少保留一页');commit(pages.filter(p=>!selected.has(p.id)))}
actions.copy=()=>{
 let extra=pages.filter(p=>selected.has(p.id)).map(p=>({...p,id:++uid,toc:p.toc?[]:undefined}))
 let pos=pages.findLastIndex(p=>selected.has(p.id))+1
 commit([...pages.slice(0,pos),...extra,...pages.slice(pos)],pos,docs,extra.map(p=>p.id))
}
actions.extract=()=>{actions.split();document.querySelector('[data-range=selected]').click()}
window.addEventListener('keydown',e=>{
 if(e.isComposing||document.querySelector('dialog[open]')||!$('busy').hidden)return
 if(marquee&&e.key!=='Escape'){e.preventDefault();return}
 if(e.key==='Escape'){
 if(marquee)return endBand(true)
 if(drag)return stopDrag()
 if(grid&&selected.size)return actions.clearSelection()
 if(!$('search').hidden)return actions.closeSearch()
 if(document.body.classList.contains('focus'))return actions.focus()
 setTool('');deselect();$('context').hidden=$('palette').hidden=true;return
 }
 const shortcut=apple?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey
 if(e.altKey||((e.ctrlKey||e.metaKey)&&!shortcut))return
 if(e.target.isContentEditable)return
 if(shortcut&&pages.length&&e.key.toLowerCase()==='g'){
  e.preventDefault();action(e.shiftKey?'findPrev':'findNext');return
 }
 if(shortcut&&e.key.toLowerCase()==='s'){
 e.preventDefault();if(!e.repeat&&pages.length)action(e.shiftKey?'saveAs':'saveCurrent');return
 }
 if((e.metaKey||e.ctrlKey)&&e.shiftKey&&!['z','+','='].includes(e.key.toLowerCase()))return
 if((e.metaKey||e.ctrlKey)&&pages.length&&['w','f'].includes(e.key.toLowerCase())){
 e.preventDefault();if(!e.repeat)action(e.key.toLowerCase()==='w'?'closeTab':'find');return
 }
 if(e.target.matches('input,textarea,select')||e.target.closest('button')&&['Enter',' '].includes(e.key))return
 let key=e.key.toLowerCase()
 if(e.metaKey||e.ctrlKey){
 let k={o:'open',f:'find',z:e.shiftKey?'redo':'undo',a:'all','=':'in','+':'in','-':'out',0:'fit'}[key]
 if(!apple&&key==='y')k='redo'
 if(window.yefloUpdate&&pages.length&&['1','2','3'].includes(key)){
  e.preventDefault();macAction(['read','grid','side'][Number(key)-1]);return
 }
 if(k&&(pages.length||k==='open')){e.preventDefault();action(k)}return
 }
 if(!pages.length)return
 if(key==='delete'||key==='backspace'){e.preventDefault();if(active)eraseMark();else if(grid)actions.remove()}
 if(active&&key.startsWith('arrow')){
 e.preventDefault();let {i,index}=active,ls=pages[i].marks.slice(),m={...ls[index]},d=dims(pages[i]),step=e.shiftKey?10:1
 m.x=clamp(m.x+(Number(key==='arrowright')-Number(key==='arrowleft'))*step/d.w,0,1-m.w)
 m.y=clamp(m.y+(Number(key==='arrowdown')-Number(key==='arrowup'))*step/d.h,0,1-m.h)
 ls[index]=m;change(i,ls,index);return
 }
 if(!grid&&rail.contains(document.activeElement)&&['arrowup','arrowdown'].includes(key)){
 e.preventDefault();let step=key==='arrowup'?-1:1,j=at+step;while(pages[j]&&pages[j].d!==current().d)j+=step;if(pages[j])goto(j);rail.children[at].focus({preventScroll:true});return
 }
 if(grid&&key.startsWith('arrow')){
 e.preventDefault()
 let span=getComputedStyle(board).gridTemplateColumns.split(' ').length
 let next=clamp(at+({arrowleft:-1,arrowright:1,arrowup:-span,arrowdown:span}[key]||0),0,pages.length-1)
 if(e.shiftKey)pick(next,e);else goto(next,true)
 board.children[next].focus({preventScroll:true});return
 }
 if(key==='arrowright')actions.next()
 if(key==='arrowleft')actions.prev()
 if(key==='enter'&&grid)actions.read()
 if((key==='pagedown'||key==='pageup')&&!grid){e.preventDefault();reader.scrollBy(0,(key==='pageup'?-1:1)*reader.clientHeight*.88)}
})

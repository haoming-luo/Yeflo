function redrawChanges(prior){
 for(let [i,p] of pages.entries()){
 if(prior[i]===p)continue
 let el=reader.children[i],tile=rail.children[i]
 el.item=p;paintMarks(el)
 if(tile){
 tile.item=p
 let src=tile.querySelector('img')?.src
 if(src)paintThumb(tile,src)
 }
 }
 $('doc').lastChild.textContent=pages.length+' 页'+(changed?' · 已修改':'')
 historyLabels();btn('undo').disabled=!historyStack.length;btn('redo').disabled=!future.length
 sync()
}
const keys={t:'text',i:'image',p:'pen',h:'highlight'}
const apple=navigator.platform.includes('Mac')
for(let [key,actionName] of Object.entries(keys)){
 let b=btn(actionName),shortcut=(apple?'⌘⇧':'Ctrl+Shift+')+key.toUpperCase()
 b.title=b.textContent.trim()+'（'+shortcut+'）'
 b.setAttribute('aria-label',b.title)
 b.dataset.hint=b.title

 b.setAttribute('aria-keyshortcuts',(apple?'Meta':'Control')+'+Shift+'+key)
}
window.addEventListener('keydown',e=>{
 if(!pages.length||e.altKey||!e.shiftKey||(apple?(!e.metaKey||e.ctrlKey):(!e.ctrlKey||e.metaKey))||e.isComposing||e.repeat||e.target.closest('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return
 let k=keys[e.key.toLowerCase()]
 if(k){e.preventDefault();e.stopImmediatePropagation();if(grid)actions.read();action(k)}
},true)
function indexTextRuns(txt,divs,items,pg,v){
 const greek='ΓΔΘΛΞΠΣΥΦΨΩαβγδεζηθικλμνξπρστυϕχψω'
 let i=0
 for(const span of divs){
  if(!span.textContent)continue
  const item=items[i++]
  if(!item||item.str!==span.textContent||Math.abs(item.transform[1])>.001)continue
  const name=pg.commonObjs.has(item.fontName)?pg.commonObjs.get(item.fontName)?.name||'':''
  const math=/(?:^|\+)(?:CMMI|CMSY|CMEX|CMR\d|MS[AB]M)|Math|Symbol/i.test(name)||/^[ℏ∂∇∫√∑]$/u.test(item.str)
  const [x,y]=v.convertToViewportPoint(item.transform[4],item.transform[5])
  const width=item.width*v.scale,h=item.height*v.scale
  if(!width||!h)continue
  const text=/CMMI/i.test(name)?item.str.replace(/[\x00-\x1f]/g,c=>greek[c.charCodeAt(0)]||c):item.str
  span.pdfRun={x,y,width,h,math,text}
  if(math)txt.hasMath=true
 }
 // Match the browser hit area to the PDF advance even when a fallback
 // font or justification makes the transparent text wider than the ink.
 // Batch reads before writes so a page requires only one layout pass.
 const fixes=[]
 for(const span of divs){
  const r=span.pdfRun
  if(!r||r.math||!r.text.trim()||span.dir==='rtl')continue
  const w=span.getBoundingClientRect().width
  if(w>0&&Math.abs(w-r.width)>.2)fixes.push([span,r.width/w])
 }
 for(const [span,factor] of fixes)span.style.scale=factor+' 1'
 // Attach floating accents to the math base below them, never to an
 // overlapping line of prose. Keep actual glyph bounds for the crop.
 if(txt.hasMath){
  const math=divs.map(s=>s.pdfRun).filter(r=>r?.math).sort((a,b)=>a.y-b.y)
  for(let i=0;i<math.length;i++){
   const r=math[i]
   if(r.text.length>2)continue
   for(let j=i+1;j<math.length;j++){
    const base=math[j],dy=base.y-r.y
    if(dy>1.6*r.h)break
    if(dy<.4*r.h||dy>base.h||base.h<r.h*1.12)continue
    if(Math.min(r.x+r.width,base.x+base.width)-Math.max(r.x,base.x)>.45*r.width){
     r.baseline=base.y;break
    }
   }
  }
 }
}
function visualSelection(d,end){
 const el=d.sheet,txt=el.querySelector('.txt')
 if(!txt||d.cell)return
 const a=d.start.node.parentNode.pdfRun,b=end.node.parentNode.pdfRun
 if(!a||!b)return
 const rect=el.getBoundingClientRect()
 let start=d.start,stop=end,first=a,last=b
 const h=Math.max(a.h,b.h)
 // Preserve document reading order when the endpoints span both columns.
 if((a.x+a.width<=rect.width*.5&&b.x>=rect.width*.5||b.x+b.width<=rect.width*.5&&a.x>=rect.width*.5)&&
    d.layout?.runs.some(r=>r.x>=rect.width*.5&&r.end-r.x>rect.width*.25)&&
    d.layout.runs.some(r=>r.end<=rect.width*.5&&r.end-r.x>rect.width*.25))return
 if(a===b?start.offset>stop.offset:a.y>b.y+h*.5||Math.abs(a.y-b.y)<=h*.5&&a.x>b.x){
  first=b;last=a;start=end;stop=d.start
 }
 const left=start.position??first.x,right=stop.position??last.x+last.width
 const runs=[]
 const lane=d.layout&&first!==last?selectionLane(d.layout,first,last,h):null
 const spans=d.spans??=Array.from(txt.querySelectorAll('span'))
 for(const span of spans){
  const r=span.pdfRun
  if(!r||!r.text.trim()||span.classList.contains('outsideColumn'))continue
  if(lane&&(r.x>=lane.right||r.x+r.width<=lane.left))continue
  const y=r.baseline??r.y
  if(y<first.y-h*.51||y>last.y+h*.51)continue
  if(Math.abs(y-first.y)<h*.51&&r.x+r.width<=left+.1||Math.abs(y-last.y)<h*.51&&r.x>=right-.1)continue
  const i=span===start.node.parentNode?start.offset:0,j=span===stop.node.parentNode?stop.offset:r.text.length
  if(j<=i)continue
  runs.push({...r,x:r===first?left:r.x,end:r===last?right:r.x+r.width,text:r.text.slice(i,j)})
 }
 const rows=[]
 for(const r of runs.sort((a,b)=>Number(a.math)-Number(b.math)||a.y-b.y)){
  const y=r.baseline??r.y
  let row=rows.find(l=>Math.abs(y-l.y)<h*.6)
  if(!row)rows.push(row={y,runs:[]})
  row.runs.push(r)
 }
 const lines=[],images=[]
 for(const row of rows.sort((a,b)=>a.y-b.y)){
  const list=row.runs.sort((a,b)=>a.x-b.x)
  // A typesetter may use a text font for a base inside a fraction.
  for(let i=1;i<list.length-1;i++){
   const g=list[i],prev=list[i-1],next=list[i+1]
   if(!g.math&&g.text.length===1&&prev.math&&next.math&&Math.abs(g.y-row.y)>.24*h&&
      g.x-prev.end<h*.85&&next.x-g.end<h*.55)g.math=true
  }
  let text='',edge=-Infinity
  for(let i=0;i<list.length;i++){
   const r=list[i]
   if(text&&r.x-edge>h*.13)text+=' '
   if(!r.math){text+=r.text;edge=r.end;continue}
   let group=[r]
   let groupEnd=r.end
   while(list[i+1]?.math&&list[i+1].x-groupEnd<h*.85){
    group.push(list[++i]);groupEnd=Math.max(groupEnd,list[i].end)
   }
   edge=Math.max(...group.map(g=>g.end))
   const raw=group.map(g=>g.text).join('')
   if(/[\x00-\x1f∫√∑]/.test(raw)||group.some(g=>Math.abs(g.y-r.y)>.22*h)){
    const top=Math.min(...group.map(g=>g.y-g.h*.88)),bottom=Math.max(...group.map(g=>g.y+g.h*.24))
    const key='\uFFFC'+images.length+'\uFFFC'
    images.push({key,el,x:r.x-1,y:top,w:edge-r.x+2,h:bottom-top})
    text+=key
   }else text+=raw.replace(/\s*(<=|>=|[=<>≤≥≈≠])\s*/gu,' $1 ').trim()
  }
  const l=rect.left+list[0].x,t=rect.top+row.y-h*.85,w=rect.left+Math.max(...list.map(g=>g.end))-l
  const rects=[new DOMRect(l,t,w,h*1.08)]
  for(const g of list){
   if(!g.math)continue
   const top=rect.top+g.y-g.h*.88,bottom=rect.top+g.y+g.h*.24
   if(top<t||bottom>t+h*1.08)rects.push(new DOMRect(rect.left+g.x,top,g.end-g.x,bottom-top))
  }
  lines.push({sheet:el,text,top:t,left:l,right:l+w,height:h,rects})
 }
 return {lines,images}
}
let visual
function clearVisual(){
 if(!visual)return
 visual.layer.remove();visual.el.classList.remove('visualSelection');visual=null
}
function paintSelection(d,end){
 clearVisual()
 const el=d.sheet,sel=getSelection()
 if(sel.isCollapsed||!el.contains(end.node))return
 const result=visualSelection(d,end)||{lines:selectedLines(),images:[]}
 if(!result.lines.length)return
 const layer=document.createElement('div'),box=el.getBoundingClientRect()
 layer.className='selectionPaint'
 for(const line of result.lines){
  let rects=[]
  for(const q of line.rects){
   const last=rects.at(-1)
   if(last&&q.left-last.right<line.height*1.35&&q.left>=last.left&&Math.abs(q.top-last.top)<1)last.right=Math.max(last.right,q.right)
   else rects.push({left:q.left,right:q.right,top:q.top,height:q.height})
  }
  for(const r of rects){
   const bar=document.createElement('i')
   bar.style.cssText='left:'+(r.left-box.left)+'px;top:'+(r.top-box.top)+'px;width:'+(r.right-r.left)+'px;height:'+r.height+'px'
   layer.append(bar)
  }
 }
 el.classList.add('visualSelection');el.append(layer)
 visual={...result,layer,el,anchor:sel.anchorNode,focus:sel.focusNode,a:sel.anchorOffset,b:sel.focusOffset}
}
document.addEventListener('selectionchange',()=>{
 const s=getSelection()
 if(visual&&(s.isCollapsed||visual.anchor!==s.anchorNode||visual.focus!==s.focusNode||visual.a!==s.anchorOffset||visual.b!==s.focusOffset))clearVisual()
 // WebKit can finalize a native word selection after pointerup. Repaint
 // using PDF coordinates without changing the selection or firing it again.
 if(visual||s.isCollapsed||!s.rangeCount||textDrag)return
 if(s.anchorNode!==s.focusNode){
  const a=s.anchorNode,b=s.focusNode
  const sheet=a.parentElement?.closest('.sheet')
  if(!sheet||!reader.contains(sheet)||!sheet.contains(b)||!a.parentElement.pdfRun||!b.parentElement.pdfRun)return
  const d={sheet,start:pdfCaret(sheet,a,s.anchorOffset)}
  const end=pdfCaret(sheet,b,s.focusOffset)
  selectColumn(d,end,sheet)
  paintSelection(d,end)
  return
 }
 const node=s.anchorNode,span=node?.parentElement
 if(node?.nodeType!==3||!span?.pdfRun||span.pdfRun.math||!reader.contains(span))return
 const range=s.getRangeAt(0),i=range.startOffset,j=range.endOffset
 if(!node.data.slice(i,j).trim())return
 const sheet=span.closest('.sheet')
 if(sheet)paintWord(sheet,node,i,j)
})
function selectedLines(){
 if(visual&&visual.el.isConnected&&!getSelection().isCollapsed)return visual.lines
 let sel=getSelection()
 if(!sel.rangeCount||sel.isCollapsed||!reader.contains(sel.anchorNode)||!reader.contains(sel.focusNode))return []
 let range=sel.getRangeAt(0),lines=[]
 for(let span of reader.querySelectorAll('.txt span')){
 if(span.classList.contains('outsideColumn'))continue
 let n=span.firstChild
 if(!n||n.nodeType!==3||!range.intersectsNode(n))continue
 let part=document.createRange()
 part.setStart(n,n===range.startContainer?range.startOffset:0)
 part.setEnd(n,n===range.endContainer?range.endOffset:n.length)
 let rect=part.getBoundingClientRect(),str=part.toString()
 if(!str.trim()||!rect.height||!rect.width)continue
 let sheet=span.closest('.sheet'),last=lines.at(-1)
 let same=last&&last.sheet===sheet&&Math.abs(last.top-rect.top)<.48*Math.max(rect.height,last.height)
 if(!same){
 lines.push({sheet,top:rect.top,left:rect.left,right:rect.right,height:rect.height,text:str,rects:[rect]})
 }else{
 let gap=rect.left-last.right
 last.text+=(gap>rect.height*.17?' ':'')+str
 last.right=rect.right
 last.rects.push(rect)
 }
 }
 return lines
}
function cleanText(s){
 return s.replace(/[\u00ad\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim()
 .replace(/([\p{Script=Han}，。；：、？！“”‘’（）《》]) +(?=[\p{Script=Han}，。；：、？！“”‘’（）《》])/gu,'$1')
 .replace(/^（\s*([0-9０-９]+)\s*）\s*/,'（$1）')
 .replace(/ +([,.;:!?，。；：？！、])/g,'$1')
 .replace(/\b(?:[A-Za-z] ){3,}[A-Za-z]\b/g,m=>m.replaceAll(' ',''))
}
function listStart(s){
 return /^(?:[（(]\s*(?:[0-9０-９]{1,3}|[一二三四五六七八九十百]+|[a-zA-Z])\s*[）)]|[0-9０-９]{1,3}[.．、)）](?![0-9０-９])|[一二三四五六七八九十百]+、|[①-⑳•●▪◆◦]|[-–—]\s+)/u.test(s)
}
function median(a){
 let v=a.slice().sort((a,b)=>a-b)
 return v[Math.floor((v.length-1)/2)]
}
function paragraphText(lines){
 let rows=lines.map(l=>({...l,text:cleanText(l.text)})).filter(l=>l.text)
 let out=''
 for(let [i,line] of rows.entries()){
 let str=line.text,prev=rows[i-1]
 if(prev){
 let h=Math.max(prev.height,line.height),dy=line.top-prev.top
 let local=rows.slice(Math.max(0,i-6),i+6).filter(r=>r.sheet===line.sheet&&Math.abs(r.height-line.height)<.28*h)
 let gaps=local.slice(1).map((r,j)=>r.top-local[j].top).filter(g=>g>.55*h&&g<2.4*h)
 let pitch=median(gaps)||1.22*h
 let edge=Math.max(...local.map(r=>r.right))
 let left=median(local.map(r=>r.left))??line.left
 let indent=line.left-left,shift=line.left-prev.left
 let short=edge-prev.right>h*1.5
 let stop=/[。！？.!?：:；;][”’」）》)]?$/.test(prev.text)
 let list=listStart(str),same=prev.sheet===line.sheet
 let section=same&&(dy>Math.max(1.55*h,1.32*pitch)||dy<-.6*h)
 let fontChange=prev.height/line.height>1.22||line.height/prev.height>1.22
 let endList=listStart(prev.text)&&shift<-.15*h&&shift>-1.6*h&&edge-prev.right>.8*h
 let newPara=same&&(endList||fontChange||stop&&(short||indent>1.2*h&&shift>.8*h)||short&&shift<-.85*h&&!listStart(prev.text))
 if(str.startsWith('\uFFFC')&&!stop)out+=' '
 else if(list)out+='\n'
 else if(section)out+='\n\n'
 else if(newPara)out+='\n'
 else if(/[-‑]$/.test(out)&&/^\p{L}/u.test(str)){
  // Join ordinary line-end splits, retaining common technical compound modifiers.
  const compound=/(?:^|\s)(?:\w+-)+\w+-$|\b(?:well|non|self|high|low|long|short|large|small|first|second|third|finite|time|room|cross|multi|pre|post|anti|quasi|two|three|one|in|out|near|far|temperature|stress|strain|frequency|energy|heat|state|real|full|open|single|double|electron|phonon|solid|steady)-$/i
  if(/[a-z]{3,}-$/.test(out)&&/^[a-z]/.test(str)&&!compound.test(out))out=out.slice(0,-1)
 }
 else if(!/[\p{Script=Han}，。；：、？！“‘（《]$/u.test(out)&&!/^[\p{Script=Han}，。；：、？！）》,.!?]/u.test(str))out+=' '
 }
 out+=str
 }
 return out
}
document.addEventListener('copy',e=>{
 if(!e.clipboardData||e.target.closest?.('textarea,input,[contenteditable]')||grid)return
 let text=paragraphText(selectedLines())
 if(!text)return
 e.preventDefault()
 if(visual?.images.length){
  let html=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')
  for(const f of visual.images){
   const src=f.el.querySelector(':scope > canvas'),scale=src.width/f.el.getBoundingClientRect().width
   const c=document.createElement('canvas')
   c.width=Math.ceil(f.w*scale);c.height=Math.ceil(f.h*scale)
   c.getContext('2d').drawImage(src,-Math.floor(f.x*scale),-Math.floor(f.y*scale))
   html=html.replace(f.key,'<img src="'+c.toDataURL()+'" width="'+Math.round(f.w*16/visual.lines[0].height)+'" style="vertical-align:middle" alt="公式">')
   text=text.replace(f.key,'[公式]')
  }
  e.clipboardData.setData('text/html',html)
 }
 e.clipboardData.setData('text/plain',text)
})
function highlightSelection(){
 let lines=selectedLines()
 if(!lines.length)return false
 let prior=pages,marks=new Map()
 let c=document.createElement('canvas');c.width=c.height=4
 let ctx=c.getContext('2d');ctx.fillStyle=(color==='#182439'?'#ffdb15':color)+'77';ctx.fillRect(0,0,4,4)
 let src=c.toDataURL()
 for(let line of lines){
 let el=line.sheet,r=el.getBoundingClientRect()
 if(!marks.has(el.index))marks.set(el.index,[])
 let runs=[]
 for(let q of line.rects){
 let last=runs.at(-1)
 if(last&&Math.abs(q.left-last.right)<q.height*.45&&Math.abs(q.top-last.top)<q.height*.22)last.right=q.right
 else runs.push({left:q.left,right:q.right,top:q.top,bottom:q.bottom})
 }
 for(let q of runs){
 let x=clamp((q.left-r.left)/r.width,0,1),y=clamp((q.top-r.top)/r.height,0,1)
 let w=clamp((q.right-r.left)/r.width,0,1)-x,h=clamp((q.bottom-r.top)/r.height,0,1)-y
 if(w>0&&h>0)marks.get(el.index).push({textInk:true,src,x,y,w,h})
 }
 }
 checkpoint('文字高亮')
 pages=pages.map((p,i)=>marks.has(i)?{...p,marks:[...p.marks,...marks.get(i)]}:p)
 getSelection().removeAllRanges();syncDirty();redrawChanges(prior)
 return true
}
btn('highlight').addEventListener('mousedown',e=>{if(selectedLines().length)e.preventDefault()})
actions.highlight=()=>{
 deselect()
 if(highlightSelection())return
 setTool(tool==='highlight'?'':'highlight')
}
let selecting=false
reader.addEventListener('pointerdown',e=>{selecting=e.pointerType==='touch'&&!e.altKey&&tool==='highlight'&&e.button===0&&!!e.target.closest('.txt span')},true)
window.addEventListener('pointerup',()=>{
 if(!selecting)return
 selecting=false
 requestAnimationFrame(()=>{if(tool==='highlight')highlightSelection()})
})
window.addEventListener('pointercancel',()=>selecting=false)

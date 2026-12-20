let color='#182439',stroke=false,dirty=false,editing=null
function setTool(k){
 if(k)liveTables.clear()
 reader.classList.toggle('selectInk',k==='highlight');tool=k;reader.classList.toggle('drawing',!!k)
 for(let t of ['pen','highlight'])btn(t).classList.toggle('on',tool===t)
}
function deselect(){active=null;all('.mark.active').forEach(m=>m.classList.remove('active'))}
for(let c of ['#182439','#145bdf','#e33932','#1d976b','#a849ce','#ed9814']){
 let b=document.createElement('button');b.style.background=c;b.title=c;b.onclick=()=>{color=c;$('dot').style.background=c;$('palette').hidden=true};$('palette').append(b)
}
actions.color=()=>{let b=btn('color').getBoundingClientRect();$('palette').hidden=!$('palette').hidden;$('palette').style.left=clamp(b.left-108,8,innerWidth-$("palette").offsetWidth-8)+'px';$('palette').style.top=b.bottom+6+'px'}
for(let k of ['pen','highlight'])actions[k]=()=>{deselect();setTool(tool===k?'':k)}
function change(i,list,index){
 let p=pages[i],q={...p,marks:list}
 checkpoint(list.length>pages[i].marks.length?'添加标记':list.length<pages[i].marks.length?'删除标记':'调整标记');historyLabels()
 pages=pages.slice();pages[i]=q;at=i;selected=new Set([q.id]);anchor=i
 syncDirty();$('doc').lastChild.textContent=pages.length+' 页'+(changed?' · 已修改':'')
 btn('undo').disabled=false;btn('redo').disabled=true;sync()
 active=index==null?null:{i,index}
 let el=reader.children[i];el.item=q;paintMarks(el)
 let tile=rail.children[i]
 if(tile){
 tile.item=q;let src=tile.querySelector('img')?.src;if(src)paintThumb(tile,src)
 }
}
function eraseMark(){if(active){let {i,index}=active;change(i,pages[i].marks.filter((_,j)=>j!==index))}}
function paintMarks(el){
 el.querySelectorAll('.mark').forEach(n=>n.remove());paintFolio(el,el.item)
 let i=el.index
 el.item.marks.forEach((m,index)=>{
 let box=document.createElement('div')
 box.className='mark'+(m.textInk?' textInk':'')+(active?.i===i&&active.index===index?' active':'')
 box.innerHTML='<img draggable="false"><button class="del" title="删除">×</button><div class="handle"></div>';box.firstChild.src=m.src
 if(m.area){
 box.classList.add('area')
 box.lastChild.dataset.edge='se'
 for(let edge of ['e','s','w','n','nw','ne','sw']){
 let grip=document.createElement('div');grip.className='handle';grip.dataset.edge=edge;box.append(grip)
 }
 }
 position(box,m);el.append(box)
 box.onpointerdown=e=>{
 if(e.button!==0)return
 e.stopPropagation();e.preventDefault();deselect();active={i,index};box.classList.add('active')
 if(e.target.classList.contains('del'))return eraseMark()
 let resize=e.target.classList.contains('handle'),rect=el.getBoundingClientRect(),a={...m}
 box.setPointerCapture(e.pointerId)
 box.onpointermove=f=>{
 let dx=(f.clientX-e.clientX)/rect.width,dy=(f.clientY-e.clientY)/rect.height
 if(resize&&m.area){
 let edge=e.target.dataset.edge
 let right=m.x+m.w,bottom=m.y+m.h
 if(edge.includes('e'))a.w=clamp(m.w+dx,6/rect.width,1-m.x)
 if(edge.includes('s'))a.h=clamp(m.h+dy,6/rect.height,1-m.y)
 if(edge.includes('w')){a.x=clamp(m.x+dx,0,right-6/rect.width);a.w=right-a.x}
 if(edge.includes('n')){a.y=clamp(m.y+dy,0,bottom-6/rect.height);a.h=bottom-a.y}
 }else if(resize){
 let k=clamp(1+(Math.abs(dx)>Math.abs(dy)?dx/m.w:dy/m.h),.012/m.w,Math.min((1-m.x)/m.w,(1-m.y)/m.h))
 a.w=m.w*k;a.h=m.h*k
 }else{a.x=clamp(m.x+dx,0,1-m.w);a.y=clamp(m.y+dy,0,1-m.h)}
 position(box,a)
 }
 box.onlostpointercapture=event=>{
 event.stopPropagation();box.onlostpointercapture=null
 box.onpointermove=null
 if(a.x!==m.x||a.y!==m.y||a.w!==m.w||a.h!==m.h){let list=pages[i].marks.slice();list[index]=a;change(i,list,index)}
 }
 }
 box.oncontextmenu=e=>markMenu(e,i,index,box,m)
 box.ondblclick=()=>{if(m.text)writing(m,{i,index})}
 })
}
function stamp(c,w,meta={}){
 let p=current(),dim=dims(p),h=w*dim.w/dim.h*c.height/c.width
 if(h>.9){w*=.9/h;h=.9}
 let a=reader.children[at].getBoundingClientRect(),b=reader.getBoundingClientRect()
 let x=clamp((b.left+b.width/2-a.left)/a.width-w/2,0,1-w),y=clamp((b.top+b.height/2-a.top)/a.height-h/2,0,1-h)
 if(placement?.page===p.id){
 x=clamp(placement.x,0,1-w);y=clamp(placement.y-h*.68,0,1-h)
 }else if(!editing){
 for(let j=0;j<8;j++){
 let prev=p.marks.find(q=>Math.abs(q.x+q.w/2-x-w/2)<.04&&Math.abs(q.y+q.h/2-y-h/2)<(q.h+h)/2)
 if(!prev)break
 y=prev.y+prev.h+.012
 if(y+h>1){y=.04;x=clamp(x+.035,0,1-w)}
 }
 }
 placement=null
 let m={src:c.toDataURL(),x,y,w,h,...meta}
 deselect();setTool('')
 if(editing){
 let {i,index}=editing,ls=pages[i].marks.slice()
 m.x=Math.min(1-w,ls[index].x);m.y=Math.min(1-h,ls[index].y);ls[index]=m;change(i,ls,index);editing=null
 }else change(at,[...p.marks,m],p.marks.length)
}
function writing(m={},ref=null){
 editing=ref;$('writing').querySelector('h2').textContent=ref?'修改文字':'添加文字'
 $('words').value=m.text||'';$('pt').value=m.pt||16;$('font').selectedIndex=m.font||0;$('color').value=m.color||color
 $('writing').showModal();$('words').focus()
}
$('writing').onclose=()=>editing=null
actions.text=()=>writing()
$('type').onclick=()=>{
 let text=$('words').value.trim();if(!text)return $('words').focus()
 let pt=clamp(+$('pt').value,6,180),font=$('font').selectedIndex,ink=$('color').value
 let c=document.createElement('canvas'),ctx=c.getContext('2d'),f=['64px sans-serif','bold 64px sans-serif','64px serif'][font]
 ctx.font=f;let lines=text.split('\n')
 c.width=Math.ceil(Math.max(...lines.map(t=>ctx.measureText(t).width)))+14;c.height=lines.length*90
 if(c.width>14000||c.height>14000||c.width*c.height>16000000){$('writing').querySelector('h2').textContent='文字过长，请分段添加';return}
 ctx.font=f;ctx.fillStyle=ink;lines.forEach((t,i)=>ctx.fillText(t,7,67+90*i))
 stamp(c,Math.min(.94,c.width*pt/64/dims(current()).w),{text,pt,font,color:ink});$('writing').close()
}
$('words').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('type').click()}
actions.image=()=>$('image').click()
$('image').onchange=async e=>{
 let f=e.target.files[0];if(!f)return;e.target.value=''
 return insertImage(f)
}
async function insertImage(f){
 let id=current()?.id
 let im=new Image();im.src=URL.createObjectURL(f)
 try{await im.decode();if(current()?.id!==id||grid)return;let c=document.createElement('canvas'),s=Math.min(1,3000/Math.max(im.width,im.height))
 c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);stamp(c,.38)}
 catch{warn('无法读取图片，请用 PNG 或 JPEG')}finally{URL.revokeObjectURL(im.src)}
}
let ink=$('ink'),pen=ink.getContext('2d')
$('wipe').onclick=()=>{signatureImage=null;strokes=[];drawSignature()}
function editSignature(){renderFavorites();$('saveSig').checked=false;chooseInk(color);$('wipe').click();$('pad').showModal()}




$('insert').onclick=()=>{
 if(!dirty)return
 let w=ink.width,h=ink.height,data=pen.getImageData(0,0,w,h).data,x=w,y=h,r=0,b=0
 for(let i=0;i<w*h;i++)if(data[i*4+3]){x=Math.min(x,i%w);y=Math.min(y,Math.floor(i/w));r=Math.max(r,i%w);b=Math.max(b,Math.floor(i/w))}
 if(x>r)return
 let c=document.createElement('canvas');c.width=r-x+10;c.height=b-y+10;c.getContext('2d').drawImage(ink,5-x,5-y);if($('saveSig').checked&&!rememberSignature(c))return;stamp(c,.22);$('pad').close()
}
function sheetPointer(e,el){
 if(e.button!==0)return
 deselect()
 let i=el.index
 at=i;selected=new Set([el.item.id]);sync();reveal(rail,rail.children[i])
 if(!tool||tool==='highlight'&&e.target.closest('.txt span')&&!e.altKey)return
 e.preventDefault();el.setPointerCapture(e.pointerId)
 let r=el.getBoundingClientRect(),s=Math.min(2,3800/Math.max(r.width,r.height)),c=document.createElement('canvas')
 c.className='layer';c.width=r.width*s;c.height=r.height*s;el.append(c)
 let ctx=c.getContext('2d'),x=(e.clientX-r.left)*s,y=(e.clientY-r.top)*s,l=x,t=y,right=x,b=y
 ctx.strokeStyle=color;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=Math.max(2,2*scale*s)
 ctx.beginPath();ctx.moveTo(x,y)
 el.onpointermove=f=>{
 let a=clamp((f.clientX-r.left)*s,0,c.width),v=clamp((f.clientY-r.top)*s,0,c.height)
 if(tool==='pen'){
 ctx.lineTo(a,v);ctx.stroke();l=Math.min(l,a);t=Math.min(t,v);right=Math.max(right,a);b=Math.max(b,v)
 }else{
 ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle=(color==='#182439'?'#ffdb15':color)+'60';ctx.fillRect(x,y,a-x,v-y)
 l=Math.min(x,a);t=Math.min(y,v);right=Math.max(x,a);b=Math.max(y,v)
 }
 }
 el.onlostpointercapture=event=>{
 if(event.target!==el)return
 el.onlostpointercapture=null
 el.onpointermove=null;c.remove()
 if(right-l+b-t<3)return
 let pad=ctx.lineWidth;l=Math.max(0,Math.floor(l-pad));t=Math.max(0,Math.floor(t-pad))
 let pic=document.createElement('canvas');pic.width=Math.min(c.width,Math.ceil(right+pad))-l;pic.height=Math.min(c.height,Math.ceil(b+pad))-t
 pic.getContext('2d').drawImage(c,-l,-t)
 let m={area:tool==='highlight',x:l/c.width,y:t/c.height,w:pic.width/c.width,h:pic.height/c.height,src:pic.toDataURL()}
 if(m.area){setTool('');warn('拖动边缘调整宽高，拖动中间移动')}
 change(i,[...el.item.marks,m],m.area?el.item.marks.length:null)
 }
}

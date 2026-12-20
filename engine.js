function ranges(s,n){
 if(!n)throw Error('请先添加页面')
 s=s.trim().replace(/[，、]/g,',').replace(/[–—~至]/g,'-')
 if(!s)return Array.from({length:n},(_,i)=>i+1)
 let ids=[]
 for(const part of s.split(',')){
 let m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
 if(!m)throw Error('请用逗号或短横线指定页码')
 let a=+m[1],b=+(m[2]||a)
 if(Math.min(a,b)<1||Math.max(a,b)>n)throw Error('页码范围为 1–'+n)
 for(let i=a;;i+=Math.sign(b-a)){ids.push(i);if(i===b)break}
 }
 return ids
}
function sequence(d,range){
 let original=d.items[0].d,existing=new Map()
 for(let p of pages)if(p.d===original&&!existing.has(p.n))existing.set(p.n,p)
 return ranges(range,d.items.length).map(n=>({...existing.get(n)||d.items[n-1],id:++uid}))
}
function groups(){
 let pool=activePages(),get=s=>ranges(s,pool.length).map(i=>pool[i-1])
 
 let k=format
 if(k===3){let parts=$('parts').value.split(/[;；]/);if(parts.some(p=>!p.trim()))throw Error('请填入每组页码');return parts.map(get)}
 let a=get($('range').value)
 if(!k)return [a]
 let n=+$('step').value
 if(!Number.isInteger(n)||n<1)throw Error('请输入正整数')
 let out=[]
 for(let i=0;i<a.length;i+=n)out.push(a.slice(i,i+n))
 return out
}
actions.rotate=async()=>{
 progress('正在旋转…')
 try{
 let next=[]
 for(let p of pages){
 if(!selected.has(p.id)){next.push(p);continue}
 let rotated=[]

 for(let m of p.marks){
 let img=new Image();img.src=m.src;await img.decode()
 let c=document.createElement('canvas');c.width=img.height;c.height=img.width
 let ctx=c.getContext('2d');ctx.translate(0,c.height);ctx.rotate(-Math.PI/2);ctx.drawImage(img,0,0)
 rotated.push({...m,text:null,x:m.y,y:1-m.x-m.w,w:m.h,h:m.w,src:c.toDataURL()})
 }
 next.push({...p,r:(p.r+270)%360,marks:rotated})
 }
 commit(next,at,docs,selected)
 }finally{progress()}
}
async function build(list,protectOriginal=false){
 let first=origin(list[0]),full=list.length===first.items.length&&list.every((p,i)=>origin(p)===first&&p.n===i+1)
 if(protectOriginal&&!full)throw Error('页面数量或顺序已改变，重建文档可能丢失链接、表单或附件，请另存副本')
 let out=full?await PDF.load(await first.source.file.arrayBuffer(),{updateMetadata:false,parseSpeed:PDFLib.ParseSpeeds.Fastest}):await PDF.create(),byDoc=new Map(),copies=new Map()
 if(protectOriginal&&['AcroForm','Perms','DSS'].some(key=>out.catalog.has(PDFLib.PDFName.of(key))))
  throw Error('文档含有表单或数字签名信息，重新写入可能使其失效，请另存副本')
 if(!full)list.forEach((p,i)=>{if(!byDoc.has(p.d))byDoc.set(p.d,[]);byDoc.get(p.d).push(i)})
 for(let [d,ids] of byDoc){
 let buckets=[],counts=new Map()
 for(let i of ids){
 let n=list[i].n,k=counts.get(n)||0
 counts.set(n,k+1);(buckets[k]??=[]).push(i)
 }
 for(let batch of buckets){
 let chunk=await out.copyPages(await exportSource(docs[d]),batch.map(i=>list[i].n-1))
 chunk.forEach((q,j)=>copies.set(batch[j],q))
 }
 }
 const fonts=new Map()
 for(let i=0;i<list.length;i++){
 let p=list[i],q=full?out.getPage(i):out.addPage(copies.get(i)),angle=(q.getRotation().angle+p.r+360)%360
 q.setRotation(PDFLib.degrees(angle))
 let {x,y,width:w,height:h}=q.getCropBox(),W=angle%180?h:w,H=angle%180?w:h
 if(p.folio)await drawFolio(out,q,p.folio,fonts,angle,x,y,W,H)
 for(let m of p.marks){
 let img=await out.embedPng(m.src),u=m.x*W,v=(1-m.y-m.h)*H
 let [a,b]=({0:[u,v],90:[w-v,u],180:[w-u,h-v],270:[v,h-u]})[angle]
 q.drawImage(img,{x:x+a,y:y+b,width:m.w*W,height:m.h*H,rotate:PDFLib.degrees(angle)})
 }
 }
 await writeBookmarks(out,list,full)
 return out.save()
}
async function fileDigest(raw){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),n=>n.toString(16).padStart(2,'0')).join('')
}
async function output(bytes,name,replace){
 let disk=window.webkit?.messageHandlers?.disk
 if(disk){
 try{await disk.postMessage({start:'1'})
 for(let i=0;i<bytes.length;i+=393216){
 let raw=''
 for(let j=i;j<Math.min(bytes.length,i+393216);j+=16384)raw+=String.fromCharCode(...bytes.subarray(j,j+16384))
 await disk.postMessage({part:btoa(raw)})
 }
 return await disk.postMessage(replace|| (name?{save:name}:{print:'1'}))}catch(e){await disk.postMessage({abort:'1'});throw e}
 }
 let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([bytes],{type:name.endsWith('.zip')?'application/zip':'application/pdf'}));document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);return true
}
function outputName(value,fallback){
 return value.trim().replace(/\.(pdf|zip)$/i,'').replace(/[\\/:*?"<>|]/g,'_').trim()||fallback
}
function markExported(list,direct=false){
 if(!native&&!direct)return
 if(list.length!==pages.length||!list.every((p,i)=>p===pages[i])){
 if(grid||list.length!==readingOrder.length||!list.every((p,i)=>p===pages[readingOrder[i]]))return
 let key=origin(current()).key,prior=expectedPages(),remaining=list.map(p=>({...p,key}))
 let updated=[],last=-1
 for(let old of prior){
 let k=old.key??origin(old).key
 if(k===key){if(remaining.length)updated.push(remaining.shift());last=updated.length}
 else updated.push({...old,key:k})
 }
 updated.splice(last<0?updated.length:last,0,...remaining)
 savedPages=updated;syncDirty()
 updateState()
 return
 }
 savedPages=pages.map(p=>({...p,key:origin(p).key}));markDirty(false)
 $('doc').lastChild.textContent=pages.length+' 页'
}
actions.saveCurrent=async()=>{
 if(!pages.length||!$('busy').hidden)return
 if(grid&&docs.length>1)return actions.saveAs()
 const list=activePages().slice(),doc=origin(list[0]),s=doc.source
 if(!s.ref&&!s.handle){
  return msg('无法直接写回原文件','当前打开方式没有原文件的写权限。可将修改另存为 PDF 副本。','另存为',actions.saveAs)
 }
 if(!differs(list,s.saved)){if(currentDirty())markExported(list,true);return warn('当前文件没有新的修改')}
 try{
  progress('正在保存 '+doc.name)
  if(s.handle&&await s.handle.requestPermission({mode:'readwrite'})!=='granted')throw Error('没有写入权限')
  const bytes=await build(list,true)
  const check=await PDF.load(bytes,{updateMetadata:false,throwOnInvalidObject:true})
  if(check.getPageCount()!==list.length)throw Error('输出页数校验失败')
  const hash=await fileDigest(bytes)
  if(s.ref&&native)await output(bytes,null,{replace:s.ref.token,expected:s.digest,count:String(list.length)})
  else if(s.ref)await window.yefloFile.save(s.ref.token,s.digest,bytes)
  else{
   if(await fileDigest(await (await s.handle.getFile()).arrayBuffer())!==s.digest)throw Error('原文件已在外部修改')
   const writer=await s.handle.createWritable()
   try{await writer.write(bytes);await writer.close()}catch(e){await writer.abort().catch(()=>{});throw e}
  }
  // Keep the immutable input for undo and rebuilding; never bake marks twice.
  s.digest=hash;s.saved=list
  markExported(list,true)
  warn('已保存 '+doc.name)
 }catch(e){
  msg('未覆盖原文件',(e.message||String(e))+'。当前修改已保留。','另存为',actions.saveAs)
 }finally{progress()}
}
actions.saveAs=async()=>{
 if(!pages.length||!$('busy').hidden)return
 const list=activePages()
 const base=grid&&docs.length>1?'合并文档':origin(list[0]).name.replace(/\.pdf$/i,'')+'_副本'
 const name=outputName(base,'文档副本')+'.pdf'
 try{
 progress('正在准备副本…')
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
 const bytes=await build(list)
 if(await output(bytes,name)){
 markExported(list)
 warn(native?'已另存为 PDF':'已导出 PDF 副本')
 }
 }catch(e){warn('另存失败：'+e.message)}finally{progress()}
}
$('save').onclick=async()=>{
 try{
 let g=groups(),name=outputName($('name').value,'Yeflo')
 $('exportBox').close();progress('正在生成 PDF…');await new Promise(r=>setTimeout(r,40))
 let data,ext='.pdf'
 if(g.length===1)data=await build(g[0])
 else{let zip=new JSZip();ext='.zip'
 for(let i=0;i<g.length;i++){progress('正在拆分 '+(i+1)+' / '+g.length);zip.file(name+'_'+String(i+1).padStart(3,'0')+'.pdf',await build(g[i]))}
 data=await zip.generateAsync({type:'uint8array'})}
 progress('正在保存…')
 if(await output(data,name+ext)){warn('已导出 '+g.length+' 份 PDF');if(g.length===1)markExported(g[0])}
 else $('exportBox').showModal()
 }catch(e){warn('导出失败 '+e.message);console.error(e)}finally{progress()}
}

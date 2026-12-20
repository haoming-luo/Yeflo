actions.closeTab=()=>pages.length&&closeSource(current().d)
actions.actual=()=>setZoom(1)
function nativeQuery(value){
 if(!value){actions.closeSearch();$('query').value='';return}
 if(!$('search').hidden&&$('query').value===value){seek(1);return}
 $('query').value=value;$('search').hidden=false;findText()
}
actions.print=async()=>{
 if(!native||!pages.length)return
 progress('正在准备打印…')
 try{await output(await build(activePages()),null)}catch(e){warn(String(e))}finally{progress()}
}
function macAction(k){
 if(k!=='sign')dismissSign()
 let el=document.activeElement
 if(['undo','redo','all'].includes(k)&&(el.matches('textarea,input')||el.isContentEditable)){
 document.execCommand(k==='all'?'selectAll':k);return
 }
 if(k==='open'&&$('combine').open)return actions.open()
 if(document.querySelector('dialog[open]')||!$('busy').hidden)return
 if(k==='help')return actions.help()
 if(k==='open'){start='';return window.webkit.messageHandlers.open.postMessage(true)}
 if(!pages.length){
 if(k==='closeTab'&&!$('home').hidden)window.webkit?.messageHandlers?.closeWindow?.postMessage(true)
 return
 }
 if(['image','pen','highlight','text','sign','focus','fit','in','out','side'].includes(k)&&grid)actions.read()
 action(k)
}
if(native){
 document.body.classList.add('native')
 let prev=''
 function send(){
 let info={blocked:!!document.querySelector('dialog[open]')||!$('busy').hidden,undoText:historyStack.at(-1)?.label||'',redoText:future.at(-1)?.label||'',name:pages.length?origin(current()).name:'',sub:pages.length?(grid?pages.length:readingOrder.length)+' 页'+(currentDirty()?' · 已修改':''):'',focus:document.body.classList.contains('focus'),grid,undo:!!historyStack.length,redo:!!future.length}
 let json=JSON.stringify(info)
 if(json!==prev){prev=json;window.webkit.messageHandlers.toolbar.postMessage(info)}
 }
 let observer=new MutationObserver(send)
 for(let n of all('dialog,#busy'))observer.observe(n,{attributes:true,attributeFilter:['open','hidden']})
 observer.observe(document.querySelector('header'),{subtree:true,attributes:true,childList:true})
 observer.observe($('tabs'),{subtree:true,attributes:true,childList:true})
 observer.observe(document.body,{attributes:true,attributeFilter:['class']})
 observer.observe($('work'),{attributes:true,attributeFilter:['hidden']})
 send()
}
if(!native)window.onbeforeunload=e=>{if(changed){e.preventDefault();e.returnValue=''}}
actions.findNext=()=>$('search').hidden?actions.find():seek(1)
actions.findPrev=()=>$('search').hidden?actions.find():seek(-1)
if(!apple)document.querySelector('kbd').textContent='Ctrl+O'
for(const [key,label,code] of [['find','查找','F'],['in','放大','+'],['out','缩小','−'],['fit','适合页面','0'],['side','切换侧栏','3'],['read','阅读','1'],['grid','整理','2']]){
 if(!native&&!window.yefloUpdate&&['side','read','grid'].includes(key))continue
 for(const button of all('button[data-do="'+key+'"]'))button.title=label+'（'+(apple?'⌘':'Ctrl+')+code+'）'
}
historyLabels()


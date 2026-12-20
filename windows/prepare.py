"""Package only the Windows copy; leave standalone Yeflo.html untouched."""
from pathlib import Path
from PIL import Image
import json
import sys
import re

root = Path(__file__).resolve().parent.parent
win = root / 'windows'
Image.open(root / 'logo.png').save(win / 'Yeflo.ico',sizes=[(i,i) for i in (16,24,32,48,64,128,256)])
page = (root / 'dist/Yeflo.html').read_text(encoding='utf8')
bridge = (win / 'bridge.js').read_text(encoding='utf8')
out = win / 'web'
out.mkdir(exist_ok=True)
def defer(match):
    (out / match[1]).write_text(match[2], encoding='utf8', newline='')
    return '<script type="text/plain" id="'+match[1]+'"></script>'
page,count=re.subn(r'<script(?: type="text/plain")? id="(ocr-[a-z_]+)"(?: type="text/plain")?>(.*?)</script>',defer,page,flags=re.S)
assert count==9
# Keep fonts, CMaps and image codecs offline without parsing a 3 MB JSON
# object on every launch. The shared PDF.js factory requests them by name.
import base64
resources=re.search(r'const packed=(\{.*?\});class LocalPDFData',page)
assert resources
assets=json.loads(resources[1])
for filename,data in assets.items():
    assert Path(filename).name==filename
    (out/filename).write_bytes(base64.b64decode(data))
factory="""class LocalPDFData{
 async fetch({filename}){
  if(!/^[a-z0-9_.-]+\\.(?:bcmap|ttf|pfb|wasm)$/i.test(filename))throw Error('Invalid PDF resource')
  const response=await fetch('/'+filename)
  if(!response.ok)throw Error('Missing PDF resource')
  return new Uint8Array(await response.arrayBuffer())
 }
}"""
page=page[:resources.start()]+factory+page[page.index('</script>',resources.end()):]
worker=re.search(r'<script type="text/plain" id="pdf-worker">(.*?)</script><script>const workerCode=.*?</script>',page,re.S)
assert worker
(out/'pdf-worker.js').write_text(worker[1]+'\nexport {WorkerMessageHandler};',encoding='utf8')
page=page[:worker.start()]+"<script>pdfjsLib.GlobalWorkerOptions.workerSrc='/pdf-worker.js'</script>"+page[worker.end():]
# Start module compilation while the reader scripts parse. PDF.js sends
# its own test message on attachment and still owns worker destruction.
warm="""<script>
let spareWorker
if(location.search==='?open'){
 try{
  const w=new Worker('/pdf-worker.js',{type:'module'})
  spareWorker=w
  function discard(){if(spareWorker===w){spareWorker=null;w.terminate()}}
  w.addEventListener('error',discard,{once:true})
  setTimeout(discard,10000)
 }catch{}
}
function readerWorker(url){
 const w=spareWorker
 spareWorker=null
 return w||new Worker(url,{type:'module'})
}
</script>"""
assert page.count('new Worker(pdfWorkerURL)')==1
page=page.replace('new Worker(pdfWorkerURL)','readerWorker(t)',1)
page=page.replace('<body>','<body>'+warm,1)
# Editing dependencies are not needed for the first readable page.
for lib in ['pdf-lib.min.js','jszip.min.js']:
    raw=(root/'vendor'/lib).read_text(encoding='utf8')
    inline='<script>'+raw.replace('</script','<\\/script')+'\n</script>'
    assert page.count(inline)==1
    page=page.replace(inline,'',1)
    (out/lib).write_text(raw,encoding='utf8')
page=page.replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'",1)
loader="""let PDF,editorLibrariesPromise
function editorReady(){
 if(!editorLibrariesPromise)editorLibrariesPromise=Promise.all(['pdf-lib.min.js','jszip.min.js'].map(name=>new Promise((resolve,reject)=>{
  const tag=document.createElement('script')
  tag.onload=resolve
  tag.onerror=()=>reject(Error('编辑组件加载失败'))
  tag.src='/'+name
  document.head.appendChild(tag)
 }))).then(()=>{PDF=PDFLib.PDFDocument}).catch(e=>{editorLibrariesPromise=null;throw e})
 return editorLibrariesPromise
}
"""
assert ',PDF=PDFLib.PDFDocument' in page
page=page.replace(',PDF=PDFLib.PDFDocument',';\n'+loader,1)
for entry in ['async function build(list,protectOriginal=false){','async function exportSource(doc){','else{let zip=new JSZip();']:
    assert page.count(entry)==1
    page=page.replace(entry,entry.replace('let zip=new JSZip();','')+'await editorReady();'+('let zip=new JSZip();' if 'JSZip' in entry else ''),1)
page=page.replace("worker-src blob:","worker-src 'self' blob:",1)
page = page.replace("default-src 'none';", "default-src 'none'; connect-src 'self' https://data.yeflo.invalid;", 1)
page = page.replace('<script>const pdfjs=','<script>(()=>{\n'+bridge+'\nconst pdfjs=',1)
end = page.index('</script>',page.index('const pdfjs='))
probe = ''
if '--test' in sys.argv:
    page=page.replace('<body>', """<body><script>
    console.error=e=>document.title='error '+e
    console.warn=e=>{if(String(e).includes('fake worker'))document.title='FAIL worker fallback'}
    window.addEventListener('error',e=>document.title='FAIL '+e.message+' line '+e.lineno)
    window.addEventListener('unhandledrejection',e=>document.title='FAIL '+e.reason)
    document.title='test '+navigator.userAgent
    </script>""",1)
    end = page.index('</script>',page.index('const pdfjs='))
    probe=(win/'probe.js').read_text(encoding='utf8')
page=page[:end]+"\nwindow.yefloCanClose=()=>!changed&&$('busy').hidden;\n"+probe+"\n})();"+page[end:]
(out / 'Yeflo.html').write_text(page, encoding='utf8', newline='')
print(json.loads((root / 'desktop/package.json').read_text())['version'])

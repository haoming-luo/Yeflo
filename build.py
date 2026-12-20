from pathlib import Path as P
import base64,json
def read(f):return P(f).read_text()

import html
root=P('vendor')
s='<template>'+html.escape('\n'.join(f+'\n'+read(root/f) for f in ['pdf-lib/LICENSE.md','pdfjs-dist/LICENSE','jszip/LICENSE.markdown'])+'\nPDF.js modified for inline offline loading.')+'</template>'
for f in ['pdf-lib.min.js','jszip.min.js']:
 s+='<script>'+read('vendor/'+f).replace('</script','<\\/script')+'\n</script>'
for lib in ['pdf.min.mjs','pdf.worker.min.mjs']:
 source=read('vendor/'+lib)
 if lib=='pdf.worker.min.mjs':
  worker=source.rsplit('export{',1)[0].replace('import.meta.url','location.href').replace('</script','<\\/script')
  s+='<script type="text/plain" id="pdf-worker">'+worker+'</script>'
  s+='<script>const workerCode=document.getElementById("pdf-worker").textContent;const pdfWorkerURL=URL.createObjectURL(new Blob([workerCode],{type:"text/javascript"}));pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([workerCode,"\\nexport {WorkerMessageHandler}"],{type:"text/javascript"}))</script>'
  continue
 # A local file has an opaque origin. Its own blob worker needs no CDN import wrapper.
 source=source.replace('PDFWorker._isSameOrigin(window.location,t)||','t.startsWith("blob:")||PDFWorker._isSameOrigin(window.location,t)||')
 assert source.count('new Worker(t,{type:"module"})')==1
 source=source.replace('new Worker(t,{type:"module"})','new Worker(pdfWorkerURL)')
 code=source.rsplit('export{',1)[0].replace('import.meta.url','location.href').replace('</script','<\\/script')
 s+='<script>(()=>{\n'+code+'\n})();</script>'
resources=[p for sub in ['cmaps','standard_fonts','wasm'] for p in (root/'pdfjs-dist'/sub).iterdir() if p.is_file()]
s+='<template>'+html.escape('\n'.join(read(p) for p in resources if p.name.startswith('LICENSE')))+'</template>'
s+='<script>const packed='+json.dumps({p.name:base64.b64encode(p.read_bytes()).decode() for p in resources if p.suffix in ['.bcmap','.ttf','.pfb','.wasm']})+';class LocalPDFData{async fetch({filename}){if(!Object.hasOwn(packed,filename))throw Error("Missing PDF resource");return Uint8Array.from(atob(packed[filename]),ch=>ch.charCodeAt(0))}}</script>'
s+='<script>const pdfjs=globalThis.pdfjsLib;\n'
s+='\n'.join(read(f+'.js') for f in ['icons','reader','move','engine','forms','marks','outline','gesture','links','ink','favorites','placement','peek','workbench','selection','table-geometry','table-transfer','tables','precision','scan','mac','home','publish'])+'\n</script>'
P('dist').mkdir(exist_ok=True)
page=read('layout.html').replace('LOGO_DATA',base64.b64encode(P('logo.png').read_bytes()).decode()).replace('/*styles*/',read('style.css')).replace('<!--art-->',read('paper.svg')).replace('<!--bundle-->',s)
for d in ['dist','dist/Yeflo.app/Contents/Resources']:
 if not P(d).exists():continue
 extra=''
 if d=='dist':
  o=root/'ocr'
  payload=read(o/'tesseract-core-simd-lstm.wasm.js')+'\n'+read('ocr-worker.js')
  # Keep language payloads outside worker source. Transfer only requested models.
  for lang in ['chi_sim','eng','fra','deu','spa','chi_tra','jpn','kor']:
   extra+='<script type="text/plain" id="ocr-'+lang+'">'+base64.b64encode((o/(lang+'.traineddata')).read_bytes()).decode()+'</script>'
  extra+='<template>'+html.escape('Tesseract.js-core 6.0.0 and tessdata_fast: '+read(o/'LICENSE'))+'</template><script id="ocr-source" type="text/plain">'+payload.replace('</script','<\\/script')+'</script>'
 head,sep,tail=page.replace('LOGO_DATA',base64.b64encode(P('logo.png').read_bytes()).decode()).rpartition('</body>')
 P(d+'/Yeflo.html').write_text(head+extra+sep+tail)


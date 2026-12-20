;(async()=>{
 const log=s=>document.title=s
 const delay=ms=>new Promise(r=>setTimeout(r,ms))
 const until=async(fn,label)=>{
  for(let i=0;i<160;i++){if(fn())return;await delay(100)}
  throw Error(label+' '+$('toast').textContent+' '+$('detail').textContent)
 }
 const ctrl=key=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true}))
 try{
  await until(()=>reader.querySelector('.txt span')&&pages.length===32,'load')
  log('rendered')
  const factory=new LocalPDFData()
  for(const filename of ['LiberationSans-Regular.ttf','78-EUC-H.bcmap','openjpeg.wasm']){
   if((await factory.fetch({filename})).length<100)throw Error('resource '+filename)
  }
  log('offline resources passed')
  await until(()=>$('toast').textContent.includes('已打开')&&docs.length===1,'duplicate')
  await actions.rotate()
  ctrl('s')
  await until(()=>!changed&&$('busy').hidden,'save')
  log('saved')
  await delay(1200)
  await actions.rotate()
  ctrl('s')
  await until(()=>$('message').open&&changed&&$('detail').textContent.includes('外部'),'external')
  $('message').close()
  log('external protection passed')
  const c=document.createElement('canvas')
  c.width=1000;c.height=320
  const ctx=c.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
  ctx.fillStyle='black';ctx.font='46px Arial'
  for(let i=0;i<4;i++)ctx.fillText('Thermal transport in materials',40,64+i*68)
  if(!/transport/i.test(JSON.stringify(await offlineOCR(c))))throw Error('OCR')
  log('offline OCR passed')
  ctrl('2')
  await until(()=>grid&&board.querySelector('.thumb img'),'grid')
  ctrl('1')
  await until(()=>!grid&&reader.querySelector('canvas'),'reader')
  log('grid thumbnails and shortcuts passed')
  for(const width of [340,1224]){
   const times=[]
   for(let n=1;n<=11;n++){
    const start=performance.now(),page=await docs[0].view.getPage(n)
    const canvas=document.createElement('canvas')
    canvas.width=width;canvas.height=Math.ceil(width*792/612)
    await page.render({canvasContext:canvas.getContext('2d'),viewport:page.getViewport({scale:width/612})}).promise
    await new Promise(r=>canvas.toBlob(r,'image/png'))
    times.push(performance.now()-start)
   }
   const sorted=times.slice(1).sort((a,b)=>a-b)
   log('benchmark PDF.js '+JSON.stringify({width,first:times[0],median:(sorted[4]+sorted[5])/2}))
   await delay(100)
  }
  log('DONE')
  await until(()=>docs.length===2&&docs.some(d=>d.name==='benchmark.pdf'),'second file')
  log('FORWARDED')
 }catch(e){log('FAIL '+e.message+' '+e.stack)}
})()

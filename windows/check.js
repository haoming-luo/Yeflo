const {chromium}=require('playwright-core')
const {PDFDocument}=require('pdf-lib')
const {spawn}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function check(){
 const pdf=await PDFDocument.create()
 for(let i=1;i<=32;i++){
  const pg=pdf.addPage([612,792])
  for(let j=0;j<32;j++)pg.drawText('Thermal transport in periodic structures. Page '+i,{x:50,y:730-j*21,size:13})
 }
 const file=path.resolve('dist','测试 document.pdf')
 fs.writeFileSync(file,await pdf.save())
 fs.copyFileSync(file,'dist/benchmark.pdf')
 const exe=path.resolve('dist/win/Yeflo.exe')
 const start=Date.now()
 const child=spawn(exe,[file],{env:{...process.env,YEFLO_CI:'1',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9237'}})
 let browser
 try{
  for(let i=0;i<100&&!browser;i++){
   if(child.exitCode!=null)throw Error(fs.existsSync('failure.log')?fs.readFileSync('failure.log','utf8'):'early exit '+child.exitCode)
   await wait(200)
   try{browser=await chromium.connectOverCDP('http://127.0.0.1:9237',{timeout:3000})}catch(e){if(i===90)console.log('test:',e.message)}
  }
  assert(browser,'WebView2 not running')
  const p=browser.contexts()[0].pages()[0]
  p.on('pageerror',e=>console.log('page error',e.message))
  p.on('console',e=>console.log(e.text().slice(0,280)))
  p.setDefaultTimeout(12000)
  console.log('runtime',browser.version(),p.url())
  await p.waitForFunction(()=>document.querySelector('#reader .txt span'))
  console.log('launch to text',Date.now()-start)
  assert.deepEqual(await p.evaluate(()=>[docs.length,pages.length,changed]),[1,32,false])
  await p.setInputFiles('#files',file)
  await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('已打开'))
  assert.equal(await p.evaluate(()=>docs.length),1)
  await p.evaluate(()=>actions.rotate())
  await p.keyboard.press('Control+s')
  await p.waitForFunction(()=>!changed&&$('busy').hidden)
  assert.equal((await PDFDocument.load(fs.readFileSync(file))).getPage(0).getRotation().angle%360!==0,true)
  console.log('launch, dedup, save passed')
  await p.evaluate(()=>actions.rotate())
  const bytes=Buffer.concat([fs.readFileSync(file),Buffer.from('\n% external change\n')])
  fs.writeFileSync(file,bytes)
  await p.keyboard.press('Control+s')
  await p.waitForFunction(()=>$('message').open&&changed)
  assert.deepEqual(fs.readFileSync(file),bytes)
  console.log('external edit protection passed')
  await p.evaluate(()=>$('message').close())
  const scanned=await p.evaluate(async()=>{
   const c=document.createElement('canvas')
   c.width=1000;c.height=320
   const ctx=c.getContext('2d')
   ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
   ctx.fillStyle='black';ctx.font='46px Arial'
   for(let i=0;i<4;i++)ctx.fillText('Thermal transport in materials',40,64+i*68)
   return (await offlineOCR(c)).map(r=>r.text).join(' ')
  })
  assert.match(scanned,/transport/i)
  console.log('offline OCR passed')
  await p.keyboard.press('Control+2')
  await p.waitForFunction(()=>grid&&board.querySelector('.thumb img'))
  await p.keyboard.press('Control+1')
  await p.waitForFunction(()=>!grid&&reader.querySelector('canvas'))
  console.log('grid thumbnails and shortcuts passed')
  console.log('benchmark PDF.js',await p.evaluate(async()=>{
   const result=[]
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
    result.push({width,first:times[0],median:(sorted[4]+sorted[5])/2})
   }
   return JSON.stringify(result)
  }))
 }finally{
  for(const name of ['stages.log','failure.log'])if(fs.existsSync(name))console.log('test:',fs.readFileSync(name,'utf8'))
  if(browser)await browser.close();child.kill()
 }
}
check().catch(e=>{console.error(e);process.exit(1)})

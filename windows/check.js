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
 const exe=path.resolve('dist/win/Yeflo.exe')
 const start=Date.now()
 const child=spawn(exe,[file],{env:{...process.env,YEFLO_CI:'1',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9237'}})
 let browser
 try{
  for(let i=0;i<100&&!browser;i++){
   if(child.exitCode!=null)throw Error(fs.existsSync('failure.log')?fs.readFileSync('failure.log','utf8'):'early exit '+child.exitCode)
   await wait(200)
   try{browser=await chromium.connectOverCDP('http://127.0.0.1:9237',{timeout:2000})}catch{}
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
 }finally{if(browser)await browser.close();child.kill()}
}
check().catch(e=>{console.error(e);process.exit(1)})

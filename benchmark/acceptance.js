// Run from the project root with Playwright and Chrome. No user documents.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:1150,height:760}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network request')})
  page.on('console',m=>{if(m.text().includes('fake worker'))errors.push(m.text())})
  await page.goto('file://'+process.cwd()+'/dist/Yeflo.html')
  const data=await page.evaluate(async()=>{
   const doc=await PDF.create()
   for(let i=0;i<64;i++){
    const pg=doc.addPage(i%2?[800,600]:[600,800])
    for(let n=0;n<18;n++)pg.drawText('Thermal transport in materials '+i+'-'+n,{x:35,y:550-n*23,size:13})
   }
   return Array.from(await doc.save())
  })
  fs.mkdirSync('qa',{recursive:true})
  fs.writeFileSync('qa/performance64.pdf',Buffer.from(data))
  await page.setInputFiles('#files','qa/performance64.pdf')
  await page.waitForFunction(()=>reader.children[0]?.done,null,{timeout:8000})
  const stats=await page.evaluate(async()=>{
   const assert=(ok,m)=>{if(!ok)throw Error(m)}
   const times=[]
   for(let i=0;i<3;i++){
    $('query').value='thermal'
    const t=performance.now()
    await findText()
    assert(results.length===64*18,'hits '+results.length)
    times.push(performance.now()-t)
   }
   actions.closeSearch()
   for(const [a,b,c] of [['high-','temperature','high-temperature'],['thermoelec-','tric','thermoelectric'],['承诺如下：','（1）内容','承诺如下：\n（1）内容']]){
    const line=(text,top)=>({text,left:10,right:200,top,height:14})
    assert(paragraphText([line(a,0),line(b,17)])===c,c)
   }
   const reversed=[...pages].reverse()
   await build(reversed,true).then(()=>{throw Error('unexpected write')},e=>assert(/顺序/.test(e.message),'reorder protection'))
   const out=await PDF.load(await build([pages[2],pages[1],pages[2]]))
   assert(out.getPageCount()===3&&out.getPage(1).getWidth()===800,'export')
   actions.home()
   const form=await PDF.create(),pg=form.addPage()
   form.getForm().createTextField('name').addToPage(pg)
   await addFiles([new File([await form.save()],'form.pdf')])
   await build(pages,true).then(()=>{throw Error('unexpected form overwrite')},e=>assert(/表单/.test(e.message),'form protection'))
   actions.home()
   return {searchMs:times}
  })
  console.log(stats)
  for(let i=0;i<10;i++){
   await page.evaluate(async i=>{
    for(let k=0;k<10;k++){
     const doc=await PDF.create()
     doc.addPage().drawText('Open and close '+i+'-'+k)
     await addFiles([new File([await doc.save()],'cycle.pdf')])
     if(docs.length!==1||changed)throw Error('unexpected open state')
     actions.home()
     if(docs.length||pages.length||reader.childElementCount)throw Error('retained document')
    }
   },i)
  }
  assert.deepEqual(errors,[])
  console.log('PASS: 100 open-close cycles, search, export, protection, offline')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

// Measure byte volume separately from layout complexity. No user files.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  for(const mb of [100,500]){
   const page=await browser.newPage()
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto('file://'+process.cwd()+'/dist/Yeflo.html')
   console.log(await page.evaluate(async mb=>{
    const d=await PDF.create()
    for(let i=0;i<64;i++)d.addPage().drawText('Page '+(i+1),{x:80,y:500})
    const data=await d.save({useObjectStreams:false})
    const latin=Array.from(data,b=>String.fromCharCode(b)).join('')
    const offset=Number(latin.match(/startxref\s+(\d+)/)[1])
    const block=new Blob([('%'+' '.repeat(126)+'\n').repeat(8192)])
    const tail=latin.slice(offset).replace(/startxref\s+\d+/,'startxref\n'+(offset+mb*block.size))
    const file=new File([data.slice(0,offset),...Array(mb).fill(block),tail],'volume.pdf')
    const frame=()=>new Promise(requestAnimationFrame)
    const start=performance.now()
    await addFiles([file])
    if(pages.length!==64)throw Error('open failed')
    while(!reader.children[0].done){
     if(performance.now()-start>15000)throw Error('first render timeout')
     await frame()
    }
    let t=await frame()
    const first=Math.round(t-start),deltas=[]
    for(let i=0;i<180;i++){
     reader.scrollTop+=24
     const now=await frame()
     deltas.push(now-t);t=now
    }
    if(reader.scrollTop<3000)throw Error('no scroll')
    return {mb,firstMs:first,p95FrameMs:Math.round(deltas.sort((a,b)=>a-b)[170])}
   },mb))
   assert.deepEqual(errors,[])
   await page.close()
  }
 }finally{await browser.close()}
})()

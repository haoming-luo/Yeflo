// Deterministic integration fixtures, not a real-world accuracy estimate.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage()
  await p.goto('file://'+process.cwd()+'/dist/Yeflo.html')
  const result=await p.evaluate(async()=>{
   let count=0
   const groups=['text','columns','table','forms','landscape']
   for(const kind of groups){
    for(let i=0;i<100;i++){
     const doc=await PDF.create(),width=kind==='landscape'?890:600+i,height=kind==='landscape'?490+i:790
     const pg=doc.addPage([width,height]),label=kind+'-'+i
     pg.drawText(label,{x:25+i,y:height-55,size:10+i%14})
     if(kind==='table'){
      const n=2+i%5
      for(let j=0;j<=n;j++){
       pg.drawLine({start:{x:30+j*70,y:80},end:{x:30+j*70,y:80+n*30}})
       pg.drawLine({start:{x:30,y:80+j*30},end:{x:30+n*70,y:80+j*30}})
       for(let k=0;k<n&&j<n;k++)pg.drawText(j+':'+k,{x:38+j*70,y:90+k*30,size:11})
      }
     }
     if(kind==='columns')for(let k=0;k<5+i%20;k++){
      for(let x of [40,320])pg.drawText('column '+x+' line '+k,{x,y:630-20*k,size:12})
     }
     if(kind==='forms')doc.getForm().createCheckBox('test'+i).addToPage(pg,{x:20,y:90})
     if(i%3===1)pg.setRotation(PDFLib.degrees(90))
     const raw=await doc.save({useObjectStreams:i%2===0})
     const view=await pdfjs.getDocument({data:raw,BinaryDataFactory:LocalPDFData,useWorkerFetch:false,isEvalSupported:false}).promise
     try{
      const page=await view.getPage(1)
      const info=await extractContent(page)
      if(!info.items.some(item=>item.str===label))throw Error(label)
      const v=page.getViewport({scale:.35})
      const c=document.createElement('canvas')
      c.width=Math.ceil(v.width);c.height=Math.ceil(v.height)
      const ctx=c.getContext('2d',{willReadFrequently:true})
      await page.render({canvasContext:ctx,viewport:v}).promise
      if(!ctx.getImageData(0,0,c.width,c.height).data.some((n,j)=>j%4===0&&n<200))throw Error('blank '+label)
      count++
     }finally{await view.destroy()}
    }
   }
   return count
  })
  assert.equal(result,500)
  console.log('PASS',result,'generated PDFs: load, text anchor, nonblank render, destroy')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

const {PDFDocument}=require('pdf-lib')
const {spawn}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
async function run(){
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
 const child=spawn(exe,[file],{env:{...process.env,YEFLO_CI:'1'}})
 let edited,again=false,forwarded=false
 try{
  for(let i=0;i<600;i++){
   await new Promise(r=>setTimeout(r,200))
   if(child.exitCode!=null)throw Error(fs.existsSync('failure.log')?fs.readFileSync('failure.log','utf8'):'exit '+child.exitCode)
   if(!fs.existsSync('stages.log'))continue
   const stages=fs.readFileSync('stages.log','utf8')
   if(stages.includes('FAIL'))throw Error(stages)
   if(stages.includes('rendered')&&!again){
    console.log('launch to text',Date.now()-start)
    again=true;spawn(exe,[file],{stdio:'ignore'}).unref()
   }
   if(stages.includes('saved')&&!edited){
    const bytes=fs.readFileSync(file)
    assert.notEqual((await PDFDocument.load(bytes)).getPage(0).getRotation().angle%360,0)
    edited=Buffer.concat([bytes,Buffer.from('\n% external change\n')])
    fs.writeFileSync(file,edited)
   }
   if(stages.includes('DONE')&&!forwarded){
    forwarded=true
    spawn(exe,[path.resolve('dist/benchmark.pdf')],{stdio:'ignore'}).unref()
   }
   if(stages.includes('FORWARDED')){
    assert.deepEqual(fs.readFileSync(file),edited)
    return
   }
  }
  throw Error('Timeout')
 }finally{
  child.kill()
  if(fs.existsSync('stages.log'))console.log(fs.readFileSync('stages.log','utf8'))
 }
}
run().catch(e=>{console.error(e);process.exit(1)})

// Add the same observation to disposable copies only. Leave the package untouched.
const fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process')
const progress=`<script>
const startTime=performance.now()
const check=setInterval(()=>{
 if(!document.querySelector('#reader .txt span'))return
 clearInterval(check)
 document.title='TIMING '+Math.round(performance.now()-startTime)
},20)
</script>`
fs.cpSync('dist/win','dist/temp-win',{recursive:true})
fs.cpSync('desktop','dist/electron/resources/app',{recursive:true})
fs.copyFileSync('logo.png','dist/electron/resources/app/logo.png')
const main='dist/electron/resources/app/main.cjs'
fs.appendFileSync(main,"\napp.on('browser-window-created',(_,win)=>win.on('page-title-updated',(_,title)=>{if(title.startsWith('TIMING'))require('node:fs').appendFileSync('stages.log',title+'\\n')}))")
function instrument(src,dest){
 fs.writeFileSync(dest,fs.readFileSync(src,'utf8').replace('<body>','<body>'+progress))
}
instrument('dist/Yeflo.html','dist/electron/resources/app/Yeflo.html')
instrument('dist/win/web/Yeflo.html','dist/temp-win/web/Yeflo.html')
async function measure(exe){
 fs.writeFileSync('stages.log','')
 const start=Date.now(),app=spawn(path.resolve('dist',exe),[path.resolve('dist/benchmark.pdf')],{env:{...process.env,YEFLO_CI:'1'}})
 try{
  for(let n=0;n<600;n++){
   await new Promise(r=>setTimeout(r,50))
   const match=/TIMING (\d+)/.exec(fs.readFileSync('stages.log','utf8'))
   if(match)return [Date.now()-start,+match[1]]
  }
  throw Error(exe+' startup timeout')
 }finally{
  app.kill()
  await new Promise(r=>setTimeout(r,1000))
 }
}
;(async()=>{
 const electron='electron/electron.exe',win='temp-win/Yeflo.exe'
 for(const exe of [electron,win,win,electron,electron,win,win,electron]){
  console.log('benchmark [launch, reader] ms',exe,await measure(exe))
 }
})().catch(e=>{console.error(e);process.exit(1)})

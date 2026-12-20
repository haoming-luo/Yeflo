// Injected into an unpacked test copy after the archive has been sealed.
app.on('browser-window-created',(_,window)=>{
 window.webContents.once('did-finish-load',async()=>{
  try{
   const result=await window.webContents.executeJavaScript(`(async()=>{
    for(let j=0;j<200&&!reader.querySelector('.txt span');j++)await new Promise(r=>setTimeout(r,50))
    if(!reader.querySelector('.txt span')||pages.length!==2)throw Error('PDF open')
    await actions.rotate()
    await actions.saveCurrent()
    if(changed||$('message').open)throw Error($('detail').textContent)
    actions.grid()
    for(let j=0;j<100&&!board.querySelector('img');j++)await new Promise(r=>setTimeout(r,50))
    return board.querySelectorAll('img').length
   })()`)
   if(!result)throw Error('grid thumbnails')
   console.log('PASS Linux: launch, render, rotate, save, grid')
   app.exit(0)
  }catch(e){console.error(e);app.exit(1)}
 })
})

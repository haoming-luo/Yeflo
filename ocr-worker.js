self.onmessage=async({data:{width,height,pixels}})=>{
 try{
 const mod=await TesseractCore()
 const loaded=new Set()
 async function load(lang){
 if(loaded.has(lang))return
 const b64=await new Promise(resolve=>{
  self.onmessage=e=>resolve(e.data.model)
  self.postMessage({language:lang})
 })
 const raw=atob(b64),buf=new Uint8Array(raw.length)
 for(let i=0;i<buf.length;i++)buf[i]=raw.charCodeAt(i)
 mod.FS.writeFile('/'+lang+'.traineddata',buf)
 loaded.add(lang)
 }
 const api=new mod.TessBaseAPI()
 const ptr=mod._malloc(width*height)
 for(let i=0;i<width*height;i++)mod.HEAPU8[ptr+i]=(pixels[4*i]*77+pixels[4*i+1]*150+pixels[4*i+2]*29)>>8
 let active=''
 async function read(lang,h){
  if(active!==lang){
   if(active)api.End()
   for(const name of lang.split('+'))await load(name)
   if(api.Init('/',lang,1)!==0)throw Error('OCR initialization failed')
   active=lang
  }
  api.SetPageSegMode(h<500?6:3)
  api.SetImage(ptr,width,h,1,width)
  api.SetSourceResolution(220)
  api.Recognize(null)
  return {lang,text:api.GetUTF8Text(),score:api.MeanTextConf()}
 }
 // Probe only the beginning of long pages. Don't run all models on full pages.
 let h=Math.min(height,800),probe=await read('chi_sim',h)
 if(h<height&&probe.text.trim().length<12)probe=await read('chi_sim',h=height)
 const initial=probe.text
 const han=(initial.match(/\p{Script=Han}/gu)||[]).length
 let lang='chi_sim'
 if((initial.match(/[a-zA-Z]/g)||[]).length>Math.max(2,han*2)){
  const t=initial.toLowerCase()
  const hints=[
   ['fra',/\b(?:le|les|des|une|du|dans|pour|avec|sur|est|et|par|aux|haute|que|ces|nous|cette|sont|dans)\b|[àèêçœ]|ique/g],
   ['deu',/\b(?:der|die|das|und|von|den|mit|ist|für|ein|eine|deshalb|auf)\b|[äöüß]|ung\b/g],
   ['spa',/\b(?:el|los|las|del|en|para|por|con|una|se|es|que)\b|[ñ¿¡]|ci[oó]n\b/g],
   ['eng',/\b(?:the|is|of|and|in|for|on|by|with|from|to|an|are|at|this|that|we)\b/g]]
  const best=hints.map(([name,re])=>[name,(t.match(re)||[]).length]).sort((a,b)=>b[1]-a[1])[0]
  lang=best[1]?best[0]:'eng'
  if(han>3)lang+='+chi_sim'
  else if(lang!=='eng')lang+='+eng'
 }else if(han>=3||probe.score<78){
  const candidates=han>=3&&probe.score>=78?['chi_tra']:['jpn','kor','chi_tra']
  for(const name of candidates){
   const test=await read(name,h)
   if(!test.text.trim())continue
   if(name==='jpn'&&!/[\u3040-\u30ff]/.test(test.text)||name==='kor'&&!/\p{Script=Hangul}/u.test(test.text))continue
   // Both Chinese models output their own script even on the same glyphs.
   // Switch only on a clear confidence gain, never on the output script.
   if(test.score>probe.score+(name==='chi_tra'?6:3)){probe=test;lang=name}
   if(lang!=='chi_sim'&&probe.score>88)break
  }
 }
 if(active!==lang||h!==height)await read(lang,height)
 let rows=[],lineKey='',lastRight=0
 for(let line of api.GetTSVText(0).split('\n')){
 const cols=line.split('\t')
 if(cols[0]==='4'){
 const [x,y,w,h]=cols.slice(6,10).map(Number)
 lineKey=cols.slice(1,5).join(':')
 lastRight=0
 continue
 }
 if(cols[0]!=='5'||!cols[11]?.trim()||lineKey!==cols.slice(1,5).join(':'))continue
 const [x,y,w,h]=cols.slice(6,10).map(Number)
 let word=cols[11].trim()
 // A line of OCR often runs across several cells. Preserve wide gutters.
 if(!lastRight||x-lastRight>Math.max(8,1.2*h)){
  rows.push({x:x/width,y:y/height,w:w/width,h:h/height,text:''})
 }
 let row=rows.at(-1)
 const gap=x-lastRight
 lastRight=x+w
 let bottom=Math.max(row.y+row.h,(y+h)/height)
 row.y=Math.min(row.y,y/height);row.h=bottom-row.y
 row.w=Math.max(row.w,(x+w)/width-row.x)
 const korean=/\p{Script=Hangul}$/u.test(row.text)&&/^\p{Script=Hangul}/u.test(word)
 if(row.text&&(!korean||gap>.2*h)&&/[\p{Script=Latin}\p{Script=Hangul}\d.,;:)]$/u.test(row.text)&&/^[\p{Script=Latin}\p{Script=Hangul}\d(°µμ]/u.test(word))row.text+=' '
 row.text+=word
 }
 self.postMessage({rows:rows.filter(r=>r.text&&r.w&&r.h)})
 }catch(e){self.postMessage({error:String(e)})}
}

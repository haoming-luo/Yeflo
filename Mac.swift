import Cocoa
import CryptoKit
import PDFKit
import Vision
import WebKit
import UniformTypeIdentifiers

final class PDFViewBrowser:WKWebView {
 var dropped:(([URL])->Void)?
 override func performDragOperation(_ sender:NSDraggingInfo)->Bool{
  let files=sender.draggingPasteboard.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL] ?? []
  dropped?(files)
  return super.performDragOperation(sender)
 }
}
// Let the toolbar handle window gestures over passive document metadata.
final class DocumentTitleRow:NSStackView {
 override func hitTest(_ point:NSPoint)->NSView?{
  let hit=super.hitTest(point)
  return hit is TabCloseButton ? hit:nil
 }
}
final class DocumentLabel:NSTextField {
 private var area:NSTrackingArea?
 private var delayed:DispatchWorkItem?
 private var tip:NSWindow?
 override func updateTrackingAreas(){
  super.updateTrackingAreas()
  if let area{removeTrackingArea(area)}
  let next=NSTrackingArea(rect:.zero,options:[.inVisibleRect,.activeInKeyWindow,.mouseEnteredAndExited],owner:self)
  addTrackingArea(next);area=next
 }
 func hideTip(){delayed?.cancel();tip?.orderOut(nil);tip=nil}
 override func mouseExited(with event:NSEvent){hideTip()}
 override func viewWillMove(toWindow newWindow:NSWindow?){hideTip();super.viewWillMove(toWindow:newWindow)}
 override func mouseEntered(with event:NSEvent){
  hideTip()
  let job=DispatchWorkItem{[weak self] in
   guard let self,let window=self.window,window.isKeyWindow,!self.stringValue.isEmpty,
         self.bounds.contains(self.convert(window.mouseLocationOutsideOfEventStream,from:nil)) else{return}
   let label=NSTextField(wrappingLabelWithString:self.stringValue)
   label.font = .systemFont(ofSize:12)
   label.preferredMaxLayoutWidth=350
   let anchor=window.convertToScreen(self.convert(self.bounds,to:nil))
   let size=label.fittingSize
   let rect=NSMakeRect(min(anchor.minX,(window.screen?.visibleFrame.maxX ?? anchor.maxX)-size.width-30),anchor.minY-size.height-28,size.width+18,size.height+10)
   let panel=NSWindow(contentRect:rect,styleMask:.borderless,backing:.buffered,defer:false)
   panel.isReleasedWhenClosed=false;panel.ignoresMouseEvents=true;panel.hasShadow=true
   panel.backgroundColor = .windowBackgroundColor
   label.frame=NSRect(origin:NSPoint(x:9,y:5),size:size)
   panel.contentView?.addSubview(label)
   panel.orderFront(nil);self.tip=panel
  }
  delayed=job;DispatchQueue.main.asyncAfter(deadline:.now()+0.3,execute:job)
 }
}
final class TabCloseButton:NSButton {
 private var hover:NSTrackingArea?
 override func updateTrackingAreas(){
  super.updateTrackingAreas()
  if let hover{removeTrackingArea(hover)}
  let area=NSTrackingArea(rect:.zero,options:[.inVisibleRect,.activeAlways,.mouseEnteredAndExited],owner:self)
  addTrackingArea(area);hover=area
 }
 override func mouseEntered(with event:NSEvent){highlightClose(true)}
 override func mouseExited(with event:NSEvent){highlightClose(false)}
 func highlightClose(_ on:Bool){
  image=NSImage(systemSymbolName:on ? "xmark.circle.fill":"xmark.circle",accessibilityDescription:"关闭当前文件")
  contentTintColor=on ? .labelColor:.secondaryLabelColor
  layer?.backgroundColor=on ? NSColor.labelColor.withAlphaComponent(0.09).cgColor:nil
 }
 override func mouseDown(with event:NSEvent){
  alphaValue=0.45
  super.mouseDown(with:event)
  alphaValue=1;highlightClose(false)
 }
}
final class App: NSObject, NSToolbarDelegate, NSToolbarItemValidation, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
 var win:NSWindow!
 var web:WKWebView!
 var data=Data()
 var dirty=false, ready=false, saving=false, importing=false, closing=false
 var pending=[URL]()
 var candidates=[URL]()

 private var originals=[String:URL]()
 private func digest(_ bytes:Data)->String{
  SHA256.hash(data:bytes).map{String(format:"%02x",$0)}.joined()
 }
 private func bindFile(_ input:URL)->[String:String]{
  let url=input.standardizedFileURL.resolvingSymlinksInPath()
  let token=originals.first(where:{$0.value==url})?.key ?? UUID().uuidString
  originals[token]=url
  return ["id":token,"token":token]
 }
 let thumbnailQueue=DispatchQueue(label:"Yeflo.thumbnails",qos:.userInitiated,attributes:.concurrent)
 var previews=[String:Data]()
 func thumbnail(_ input:[String:Any],reply:@escaping (Any?,String?)->Void){
  guard let id=input["id"] as? String,let bytes=previews[id],
        let index=input["page"] as? Int,index>0 else{reply(nil,nil);return}
  thumbnailQueue.async{
   let result:String?=autoreleasepool{
    guard let provider=CGDataProvider(data:bytes as CFData),let doc=CGPDFDocument(provider),
          index<=doc.numberOfPages,let page=doc.page(at:index) else{return nil}
    let bounds=page.getBoxRect(.cropBox)
    let factor=440/max(bounds.width,bounds.height)
    guard factor.isFinite,factor>0 else{return nil}
    let rotate=page.rotationAngle%180 != 0
    guard bounds.width.isFinite,bounds.height.isFinite,bounds.width>0,bounds.height>0 else{return nil}
    let w=Int(ceil((rotate ? bounds.height:bounds.width)*factor))
    let h=Int(ceil((rotate ? bounds.width:bounds.height)*factor))
    guard w>0,h>0,let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue) else{return nil}
    let dst=CGRect(x:0,y:0,width:w,height:h)
    ctx.setFillColor(gray:1,alpha:1);ctx.fill(dst)
    ctx.concatenate(page.getDrawingTransform(.cropBox,rect:dst,rotate:0,preserveAspectRatio:true))
    ctx.drawPDFPage(page)
    guard let image=ctx.makeImage() else{return nil}
    return NSBitmapImageRep(cgImage:image).representation(using:.jpeg,properties:[.compressionFactor:0.92])?.base64EncodedString()
   }
   DispatchQueue.main.async{reply(result,nil)}
  }
 }
 let recentKey="SimplePDF.recent.v1"
 var recent:[String] {
  get{UserDefaults.standard.stringArray(forKey:recentKey) ?? []}
  set{UserDefaults.standard.set(newValue,forKey:recentKey)}
 }
 func handleRecent(_ input:[String:Any],_ reply:(Any?,String?)->Void){
  if let i=input["remove"] as? Int,recent.indices.contains(i){recent.remove(at:i)}
  if let i=input["open"] as? Int,recent.indices.contains(i){
   let url=URL(fileURLWithPath:recent[i])
   guard FileManager.default.isReadableFile(atPath:url.path) else{reply(nil,"找不到文件");return}
   pending.append(url);receiveFiles()
  }
  if let id=input["token"] as? String,let url=originals[id]{

   recent=Array(([url.path]+recent.filter{$0 != url.path}).prefix(10))
  }else if let name=input["remember"] as? String,let size=input["size"] as? Int,
     let i=candidates.firstIndex(where:{$0.lastPathComponent==name && $0.pathExtension.lowercased()=="pdf" && (try? $0.resourceValues(forKeys:[.fileSizeKey]).fileSize)==size}){
   let path=candidates.remove(at:i).path
   recent=Array(([path]+recent.filter{$0 != path}).prefix(10))
  }
  reply(recent.map{let u=URL(fileURLWithPath:$0);return ["name":u.lastPathComponent,"folder":u.deletingLastPathComponent().lastPathComponent]},nil)
 }
 var blocked=false,showing=false, isGrid=false, undoable=false, redoable=false, hasSide=true
 let fileLabel=DocumentLabel(labelWithString:"")
 let pagesLabel=NSTextField(labelWithString:"")

 let zoomButtons=NSSegmentedControl()
 let tools=NSToolbar(identifier:"SimplePDF.toolbar")
 let modes=NSSegmentedControl(labels:["阅读","整理"],trackingMode:.selectOne,target:nil,action:nil)
 let entries:[String:(String,String)]=["side":("切换侧栏","sidebar.left"),"find":("查找","magnifyingglass"),"undo":("撤销","arrow.uturn.backward"),"redo":("重做","arrow.uturn.forward"),"open":("添加文件","plus"),"split":("导出","square.and.arrow.up")]
 func toolbarDefaultItemIdentifiers(_ toolbar:NSToolbar)->[NSToolbarItem.Identifier]{
  return [.init("side"),.init("document"),.flexibleSpace,.init("zoomGroup"),.space,.init("modes"),.space,.init("undo"),.init("redo"),.space,.init("open"),.init("split"),.space,.init("find")]
 }
 func toolbarAllowedItemIdentifiers(_ toolbar:NSToolbar)->[NSToolbarItem.Identifier]{toolbarDefaultItemIdentifiers(toolbar)}
 func toolbar(_ toolbar:NSToolbar,itemForItemIdentifier id:NSToolbarItem.Identifier,willBeInsertedIntoToolbar flag:Bool)->NSToolbarItem? {
  let item=NSToolbarItem(itemIdentifier:id)
  if id.rawValue=="document" {
   fileLabel.font = .systemFont(ofSize:13,weight:.semibold)
   pagesLabel.font = .systemFont(ofSize:11);pagesLabel.textColor = .secondaryLabelColor
   for label in [fileLabel,pagesLabel] {label.lineBreakMode = .byTruncatingTail;label.maximumNumberOfLines=1;label.setContentCompressionResistancePriority(.defaultLow,for:.horizontal)}
   let labels=NSStackView(views:[fileLabel,pagesLabel]);labels.orientation = .vertical;labels.alignment = .leading;labels.spacing=0
   labels.widthAnchor.constraint(equalToConstant:202).isActive=true
   let close=TabCloseButton(image:NSImage(systemSymbolName:"xmark.circle",accessibilityDescription:"关闭当前文件")!,target:self,action:#selector(closeTab))
   close.wantsLayer=true;close.layer?.cornerRadius=11
   close.widthAnchor.constraint(equalToConstant:22).isActive=true
   close.heightAnchor.constraint(equalToConstant:22).isActive=true
   close.isBordered=false;close.toolTip="关闭当前文件（⌘W）";close.contentTintColor = .secondaryLabelColor
   let badge=NSImageView(image:NSApp.applicationIconImage)
   badge.imageScaling = .scaleProportionallyUpOrDown
   badge.widthAnchor.constraint(equalToConstant:28).isActive=true
   badge.heightAnchor.constraint(equalToConstant:28).isActive=true
   let row=DocumentTitleRow(views:[badge,labels,close]);row.spacing=6
   item.label="当前文件";item.view=row;item.visibilityPriority = .low
  }else if id.rawValue=="zoomGroup" {
   zoomButtons.segmentCount=3;zoomButtons.trackingMode = .momentary
   for (i,symbol) in ["minus.magnifyingglass","1.magnifyingglass","plus.magnifyingglass"].enumerated(){
    let title=["缩小","实际大小","放大"][i]
    zoomButtons.setImage(NSImage(systemSymbolName:symbol,accessibilityDescription:title),forSegment:i)
    zoomButtons.setToolTip(title+["（⌘−）","","（⌘+）"][i],forSegment:i);zoomButtons.setWidth(34,forSegment:i)
   }
   zoomButtons.target=self;zoomButtons.action=#selector(zoomClick)
   item.view=zoomButtons;item.label="缩放"




  }else if id.rawValue=="modes" {
   modes.target=self;modes.action=#selector(switchMode(_:));modes.selectedSegment=isGrid ? 1:0
   modes.setWidth(46,forSegment:0);modes.setWidth(46,forSegment:1)
   item.label="视图";item.view=modes;item.visibilityPriority = .high
  }else if let (name,symbol)=entries[id.rawValue]{
   if id.rawValue=="side" {item.visibilityPriority = .high}
   item.label=name;item.toolTip=name;item.image=NSImage(systemSymbolName:symbol,accessibilityDescription:name)
   item.target=self;item.action=#selector(toolClicked(_:))
   if id.rawValue=="split" {
    item.visibilityPriority = .high
    let b=NSButton(title:"导出",target:self,action:#selector(exportCopy))
    b.bezelStyle = .rounded
    b.toolTip="导出 PDF"
    b.image=NSImage(systemSymbolName:"square.and.arrow.up",accessibilityDescription:"导出")
    b.imagePosition = .imageLeading
    b.sizeToFit();item.view=b
   }
  }
  return item
 }
 @objc func closeTab(){web.evaluateJavaScript("macAction('closeTab')")}
 @objc func zoomClick(){
  let i=zoomButtons.selectedSegment
  if (0...2).contains(i){web.evaluateJavaScript("macAction('" + ["out","actual","in"][i] + "')")}
 }



 @objc func exportCopy(){web.evaluateJavaScript("macAction('split')")}
 @objc func switchMode(_ sender:NSSegmentedControl){web.evaluateJavaScript(sender.selectedSegment==1 ? "macAction('grid')":"macAction('read')")}
 @objc func toolClicked(_ sender:NSToolbarItem){win.makeFirstResponder(web);web.evaluateJavaScript("macAction('"+sender.itemIdentifier.rawValue+"')")}
 func validateToolbarItem(_ item:NSToolbarItem)->Bool{
  if blocked{return false}
  switch item.itemIdentifier.rawValue {
   case "undo":return undoable
   case "redo":return redoable
   case "find","side":return !isGrid
   default:return true
  }
 }
 func syncBar(_ info:[String:Any]){
  let name=info["name"] as? String ?? ""
  let visible = !name.isEmpty && (info["focus"] as? Bool) != true
  blocked=info["blocked"] as? Bool ?? false
  modes.isEnabled = !blocked
  isGrid=info["grid"] as? Bool ?? false;undoable=info["undo"] as? Bool ?? false;redoable=info["redo"] as? Bool ?? false
  win.title=name.isEmpty ? "Yeflo PDF 编辑器":name

  fileLabel.hideTip();fileLabel.stringValue=name
  pagesLabel.stringValue=info["sub"] as? String ?? ""
  zoomButtons.isEnabled = !blocked && !isGrid
  win.subtitle=info["sub"] as? String ?? ""
  if visible != showing {
   showing=visible
   let frame=win.frame
   win.toolbar=visible ? tools:nil
   if !win.styleMask.contains(.fullScreen) && win.frame != frame {win.setFrame(frame,display:true)}
   win.titleVisibility = .hidden
  }
  modes.selectedSegment=isGrid ? 1:0
  for item in tools.items where ["undo","redo"].contains(item.itemIdentifier.rawValue) {
   let k=item.itemIdentifier.rawValue
   let text=(k=="undo" ? "撤销":"重做")+(info[k+"Text"] as? String ?? "")
   item.toolTip=text
   NSApp.mainMenu?.item(withTitle:"编辑")?.submenu?.items.first(where:{($0.representedObject as? String)==k})?.title=text
  }
  (tools.items.first(where:{$0.itemIdentifier.rawValue=="split"})?.view as? NSButton)?.isEnabled = !blocked
  tools.validateVisibleItems()
 }
 #if DEBUG
 var testing:Bool {CommandLine.arguments.contains("--integration")}
 var checking:Bool {CommandLine.arguments.contains("--check")}
 #else
 let testing=false,checking=false
 #endif
 func application(_ application:NSApplication,open urls:[URL]){
  pending.append(contentsOf:urls.filter{$0.pathExtension.lowercased()=="pdf"})
  if ready && win.isVisible {win.makeKeyAndOrderFront(nil)}
  receiveFiles()
 }
 func receiveFiles(){
  guard ready,!pending.isEmpty,!importing else{return}
  let urls=pending;candidates=urls
  pending=[];importing=true
  Task { @MainActor in
   defer {
    importing=false
    if !win.isVisible {win.makeKeyAndOrderFront(nil)}
    receiveFiles()
   }
   do{
    _=try await web.callAsyncJavaScript("if(document.querySelector('dialog[open]:not(#combine)')||!document.querySelector('#busy').hidden)throw Error('请完成当前操作后再打开文件');window.ownedImport=true;window.incoming=[];progress('打开 PDF…')",arguments:[:],in:nil,contentWorld:.page)
    for url in urls{
     let bytes=try Data(contentsOf:url)
     let id=UUID().uuidString
     if bytes.count<=100_000_000{
      while previews.values.reduce(0,{$0+$1.count})+bytes.count>160_000_000,let key=previews.keys.first{previews.removeValue(forKey:key)}
      previews[id]=bytes
     }
     _=try await web.evaluateJavaScript("window.chunks=[];true")
     for base in stride(from:0,to:bytes.count,by:786432){
      let str=bytes[base..<min(base+786432,bytes.count)].base64EncodedString()
      _=try await web.callAsyncJavaScript("if(Uint8Array.fromBase64)chunks.push(Uint8Array.fromBase64(data));else{let s=atob(data),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);chunks.push(b)}",arguments:["data":str],in:nil,contentWorld:.page)
     }
    _=try await web.callAsyncJavaScript("incoming.push(Object.assign(new File(chunks,name,{type:'application/pdf'}),{previewID:id,ref}));window.chunks=[]",arguments:["name":url.lastPathComponent,"id":id,"ref":bindFile(url)],in:nil,contentWorld:.page)
    }
    _=try await web.callAsyncJavaScript("""
     progress();await addFiles(window.incoming);window.incoming=[];window.ownedImport=false
     if(!grid&&pages.length&&!reader.children[at]?.querySelector('canvas')){
      const until=performance.now()+500
      while(!reader.children[at]?.querySelector('canvas')&&performance.now()<until)await new Promise(r=>setTimeout(r,12))
     }
    """,arguments:[:],in:nil,contentWorld:.page)
   }catch{
    _=try? await web.evaluateJavaScript("window.chunks=[];window.incoming=[];if(window.ownedImport)progress();window.ownedImport=false")
    #if DEBUG
    if ProcessInfo.processInfo.environment["SIMPLEPDF_TEST_FILE"] != nil {print(error);exit(7)}
    #endif
    NSAlert(error:error).runModal()
   }
  }
 }
 func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
  let allowed=Bundle.main.url(forResource:"Yeflo",withExtension:"html")?.standardizedFileURL
  decisionHandler(action.request.url?.standardizedFileURL == allowed ? .allow:.cancel)
 }
 func webView(_ view:WKWebView,didFinish navigation:WKNavigation!){
  ready=true
  #if DEBUG
  if checking,let path=ProcessInfo.processInfo.environment["YEFLO_COLD"]{
   guard !win.isVisible else{exit(11)}
   pending=[URL(fileURLWithPath:path)]
   view.evaluateJavaScript("rememberFile=()=>{};true")
   receiveFiles()
   Task { @MainActor in
    while !win.isVisible {try? await Task.sleep(nanoseconds:20000000)}
    let ok=try? await view.evaluateJavaScript("$('home').hidden && !!reader.querySelector('.sheet canvas')")
    print("Direct file launch",ok as Any);exit(ok as? Bool==true ? 0:12)
   }
   return
  }
  #endif
  if pending.isEmpty{win.makeKeyAndOrderFront(nil)}else{receiveFiles()}
  if testing {
   let file=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("qa/long.pdf")
   pending=[file];receiveFiles()
   DispatchQueue.main.asyncAfter(deadline:.now()+4){
    view.evaluateJavaScript("JSON.stringify([document.querySelector('#status').innerText,document.querySelector('.sheet canvas')?.width,document.querySelectorAll('#rail .thumb img').length,document.querySelector('#toast').innerText])"){r,e in
     print(r as Any,e as Any,self.win.title,self.tools.visibleItems?.map{$0.itemIdentifier.rawValue} ?? [])
     self.exportCopy()
     view.takeSnapshot(with:nil){image,error in
      if let data=image?.tiffRepresentation,let png=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]){try? png.write(to:URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("qa/mac.png"))}
      DispatchQueue.main.asyncAfter(deadline:.now()+0.5){
       view.evaluateJavaScript("document.querySelector('#exportBox').open"){r,e in
        print("Export dialog:",r as Any)
        exit((r as? Bool)==true ? 0:1)
       }
      }
     }
    }
   }
  }
  #if DEBUG
  if checking,let source=ProcessInfo.processInfo.environment["YEFLO_BENCH"]{
   win.makeKeyAndOrderFront(nil)
   NSApp.activate(ignoringOtherApps:true)
   view.callAsyncJavaScript("""
    window.benchStart=performance.now()
    window.bench={}
    rememberFile=()=>{}
    const add=addFiles
    addFiles=async(...a)=>{bench.bytes=performance.now()-benchStart;await add(...a);bench.layout=performance.now()-benchStart}
    new MutationObserver(()=>{
     if(!bench.canvas&&reader.querySelector('.sheet>canvas'))bench.canvas=performance.now()-benchStart
    }).observe(reader,{childList:true,subtree:true})
   """,arguments:[:],in:nil,in:.page){_ in
    self.pending=[URL(fileURLWithPath:source)];self.receiveFiles()
    view.callAsyncJavaScript("""
     const wait=async f=>{while(!f())await new Promise(resolve=>setTimeout(resolve,15))}
     await wait(()=>reader.firstChild?.done)
     bench.ready=performance.now()-benchStart
     await wait(()=>rail.querySelector('.thumb img'))
     bench.thumb=performance.now()-benchStart
     let target=rail.children[12]
     target.scrollIntoView({block:'center'})
     await wait(()=>target.querySelector('img'))
     target.dispatchEvent(new PointerEvent('pointerenter'))
     await new Promise(resolve=>setTimeout(resolve,120))
     let tick=performance.now();target.click()
     bench.instant=!!reader.children[12].querySelector('canvas,.quickPreview')
     await wait(()=>reader.children[12]?.done)
     bench.jump=performance.now()-tick
     bench.pitch=rail.children[1].offsetTop-rail.children[0].offsetTop
     tick=performance.now();actions.grid()
     await wait(()=>board.querySelectorAll('.thumb img').length>=6)
     bench.grid6=performance.now()-tick
     await wait(()=>board.querySelectorAll('.thumb img').length>=15)
     bench.grid15=performance.now()-tick
     await Promise.all(Array.from(board.querySelectorAll('.thumb img')).slice(0,15).map(i=>i.decode()))
     bench.decoded=performance.now()-tick
     return JSON.stringify(bench)
    """,arguments:[:],in:nil,in:.page){res in print(res);exit(0)}
   }
   return
  }
  if checking && CommandLine.arguments.contains("--tabs-test"){
   win.makeKeyAndOrderFront(nil)
   win.makeFirstResponder(view)
   NSApp.activate(ignoringOtherApps:true)
   Task { @MainActor in
    do{
     _=try await view.callAsyncJavaScript("""
      let files=[]
      for(let i of [3,5]){
       let d=await PDFLib.PDFDocument.create()
       for(let j=0;j<i;j++)d.addPage([600,800]).drawText('test')
       files.push(new File([await d.save()],i+'.pdf'))
      }
      await addFiles(files)
      await new Promise(r=>setTimeout(r,300))
      reader.scrollTop=reader.scrollHeight
      await new Promise(r=>setTimeout(r,200))
      actions.next()
      if(at!==2||readingOrder.length!==3)throw Error('end A '+at)
      $('tabs').children[1].firstChild.click()
      actions.prev()
      if(at!==3||$('page').value!=='1'||$('total').textContent!=='/ 5')throw Error('start B')
      await actions.rotate()
      $('tabs').children[0].firstChild.click()
      if(at!==2||reader.scrollHeight-reader.clientHeight-reader.scrollTop>2)throw Error('restore A')
      $('query').value='test';await findText()
      if(results.length!==3)throw Error('search')
      await actions.rotate()
     """,arguments:[:],in:nil,contentWorld:.page)
     let event=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[.command,.shift],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:self.win.windowNumber,context:nil,characters:"S",charactersIgnoringModifiers:"S",isARepeat:false,keyCode:1)!
     NSApp.sendEvent(event)
     for _ in 0..<50 {
      try await Task.sleep(nanoseconds:100000000)
      if try await view.evaluateJavaScript("savedPages.length===8 && $('busy').hidden") as? Bool == true{break}
     }
     _=try await view.callAsyncJavaScript("""
      if(!changed||savedPages.length!==8||!$('signMenu').hidden||$('exportBox').open)throw Error('save shortcut '+JSON.stringify([changed,savedPages.length,$('busy').hidden,$('toast').textContent]))
      closeSource(0)
      if(docs.length!==1||!changed)throw Error('save state')
      await actions.saveAs()
      if(changed)throw Error('dirty')
     """,arguments:[:],in:nil,contentWorld:.page)
     print("PASS tabs and Save As");exit(0)
    }catch{print(error);exit(7)}
   }
   return
  }
  if checking && CommandLine.arguments.contains("--publish-test"){
   view.callAsyncJavaScript("""
    const d=await PDFLib.PDFDocument.create()
    for(let i=0;i<5;i++)d.addPage([420,600]).setRotation(PDFLib.degrees(i?90*(i-1):0))
    await addFiles([new File([await d.save()],'研究报告.pdf')])
    actions.folio();$('numberFrom').value=2;numberPreview();$('applyNumber').click()
    await actions.toc()
    $('tocRows').firstChild.children[1].value='封面'
    addTocRow(2,'研究方法',1);addTocRow(4,'材料参数',2);validateToc();$('applyToc').click()
    if(!showOutline||!pages[3].toc.length)throw Error('outline')
    await actions.toc()
    let row=$('tocRows').firstChild
    row.lastChild.firstChild.click()
    let inserted=row.nextElementSibling
    inserted.children[0].value=3
    inserted.children[1].value='插入'
    inserted.lastChild.children[2].click()
    inserted.lastChild.children[1].click()
    if(tocValues()[1].title!=='插入')throw Error('move')
    validateToc();$('applyToc').click()
    let test=await pdfjs.getDocument({data:await build(pages)}).promise
    const bookmarks=await test.getOutline()
    if(bookmarks[1].title!=='插入'||await test.getPageIndex(bookmarks[1].dest[0])!==2||bookmarks[2].title!=='研究方法')throw Error('manual order')
    actions.undo()
    actions.undo()
    if(pages[3].toc)throw Error('undo')
    actions.redo()
    let bytes=await build(pages)
    let loaded=await pdfjs.getDocument({data:bytes.slice()}).promise
    let toc=await loaded.getOutline()
    if(toc[1].items[0].title!=='材料参数'||await loaded.getPageIndex(toc[1].items[0].dest[0])!==3)throw Error('destination')
    for(let i=0;i<5;i++){
     let pg=await loaded.getPage(i+1),items=(await extractContent(pg)).items
     if(items.map(t=>t.str).join('')!==(i?String(i):''))throw Error('number '+i)
    }
    const sub=await pdfjs.getDocument({data:await build([pages[3],pages[4]])}).promise
    const filtered=await sub.getOutline()
    if(filtered.length!==1||filtered[0].title!=='材料参数'||await sub.getPageIndex(filtered[0].dest[0])!==0)throw Error('subset')
    await output(bytes,'QA.pdf')
    return 'PASS'
   """,arguments:[:],in:nil,in:.page){result in print(result);if case .failure=result{exit(5)};exit(0)}
   return
  }
  if checking && CommandLine.arguments.contains("--merge-test"){
   Task { @MainActor in
    do{
     _=try await view.callAsyncJavaScript("""
      let files=[]
      for(let [i,name] of ['项目计划书.pdf','研究进展.pdf','会议纪要.pdf'].entries()){
       let pdf=await PDFLib.PDFDocument.create()
       for(let j=0;j<2;j++){
        let pg=pdf.addPage([420+i*20+j,600])
        pg.drawText(['Project Plan','Progress Report','Meeting Notes'][i],{x:48,y:480,size:27})
        pg.drawText('Page '+(j+1),{x:48,y:430,size:16})
       }
       files.push(new File([await pdf.save()],name))
      }
      start='grid';await addFiles(files)
      pick(1,{});pick(2,{});pick(4,{})
     """,arguments:[:],in:nil,contentWorld:.page)
     for step in ["01-grid","02-merge"]{
      if step=="02-merge"{_=try await view.evaluateJavaScript("actions.join()")}
      try await Task.sleep(nanoseconds:800000000)
      _=try await view.evaluateJavaScript("document.getAnimations().forEach(a=>a.finish());true")
      try await Task.sleep(nanoseconds:250000000)
      let shot=try await view.takeSnapshot(configuration:nil)
      let rep=NSBitmapImageRep(data:shot.tiffRepresentation!)!
      let prefix=CommandLine.arguments.contains("--after") ? "after-":"before-"
      try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"qa/"+prefix+step+".png"))
     }
     if CommandLine.arguments.contains("--after"){
      _=try await view.callAsyncJavaScript("""
       const check=(value,msg)=>{if(!value)throw Error(msg)}
       const mode=$('mergeMode').children
       const inputs=Array.from($('sources').querySelectorAll('input'))
       const rangesBefore=inputs.map(n=>n.value)
       function fill(i,v){inputs[i].value=v;inputs[i].dispatchEvent(new Event('input'))}
       fill(0,'2-1');fill(1,'1');fill(2,'1-2')
       mode[1].click()
       const interleaved=await PDFLib.PDFDocument.load(await build(mergePages()))
       check(interleaved.getPages().map(p=>p.getWidth()).join()==='421,440,460,420,461','interleave')
       check(mergeOrder([[1,3,5,6],[2,4]]).join()==='1,2,3,4,5,6','extra pages')
       check($('sample').textContent.includes('A2 → B1 → C1 → A1 → C2'),'preview')
       mode[0].click()
       rangesBefore.forEach((v,i)=>fill(i,v))
       const save=output
       output=async()=>false
       $('mergeName').value='Selected'
       await $('apply').onclick()
       check($('combine').open&&$('mergeName').value==='Selected'&&selected.size===3,'cancel')
       output=save
       await $('apply').onclick()
       check(!$('combine').open&&pages.length===6&&selected.size===3,'export')
       const r=board.getBoundingClientRect(),a=board.children[0].getBoundingClientRect(),b=board.children[1].getBoundingClientRect()
       const dispatch=(name,x,y)=>board.dispatchEvent(new PointerEvent(name,{pointerId:77,button:0,clientX:x,clientY:y,bubbles:true}))
       board.setPointerCapture=()=>{}
       dispatch('pointerdown',r.left+8,r.top+6)
       dispatch('pointermove',b.right-20,b.bottom-20)
       dispatch('pointerup',b.right-20,b.bottom-20)
       check(selected.size===2&&selected.has(pages[0].id)&&selected.has(pages[1].id),'marquee')
       dispatch('pointerdown',r.left+8,r.top+6)
       dispatch('pointermove',b.right+40,b.bottom-20)
       endBand(true)
       check(selected.size===2,'escape')
       actions.clearSelection()
       check(!selected.size&&btn('remove').disabled,'clear')
       const unnamed=Array.from(document.querySelectorAll('button')).filter(b=>!b.textContent.trim()&&!b.title&&!b.getAttribute('aria-label')).map(b=>b.outerHTML.slice(0,70))
       return unnamed.join(';')
      """,arguments:[:],in:nil,contentWorld:.page).map{print("Buttons without labels:",$0)}
     }
     if CommandLine.arguments.contains("--after"){
      self.win.setContentSize(NSSize(width:910,height:650))
      for key in ["folio","toc"]{
       _=try await view.callAsyncJavaScript("await actions[key]();if(key==='toc'){$('tocRows').firstChild.children[1].value='研究背景';addTocRow(3,'研究方法',1);addTocRow(4,'试验方案',2);validateToc()} document.getAnimations().forEach(a=>a.finish())",arguments:["key":key],in:nil,contentWorld:.page)
       try await Task.sleep(nanoseconds:450000000)
       let shot=try await view.takeSnapshot(configuration:nil)
       let rep=NSBitmapImageRep(data:shot.tiffRepresentation!)!
       try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"qa/"+key+".png"))
       _=try await view.evaluateJavaScript("document.querySelector('dialog[open]').close()")
      }
     }
     print("OK");exit(0)
    }catch{print(error);exit(7)}
   }
   return
  }
  if checking && CommandLine.arguments.contains("--table-test"){
   let scan=CommandLine.arguments.contains("--scan-table")
   let path=scan ? "qa/table-scan.pdf":"qa/word-test.pdf"
   pending=[URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent(path)]
   receiveFiles()
   view.callAsyncJavaScript("""
    for(let i=0;i<150&&(!reader.firstChild?.done||scan&&!reader.querySelector('.ocrLine'));i++)await new Promise(r=>setTimeout(r,100))
    if(idx)goto(idx)
    for(let i=0;i<40&&!reader.children[idx]?.done;i++)await new Promise(r=>setTimeout(r,100))
    let sheet=reader.children[idx],t=liveTables.analyze(sheet).tables[0]
    if(!t)throw Error("No table")
    liveTables.select({sheet,t})
    if(!scan&&!viaMenu&&!await liveTables.copy())throw Error("Copy failed")
    return JSON.stringify(tableTransfer.slice(t).map(r=>r.map(c=>c?.text)))
   """,arguments:["idx":CommandLine.arguments.contains("--merged") ? 1:0,"scan":scan,"viaMenu":CommandLine.arguments.contains("--via-menu")],in:nil,in:.page){result in
    print(result);if case .failure=result{exit(5)}
    if CommandLine.arguments.contains("--via-menu"){
     let previous=NSPasteboard.general.changeCount
     let item=NSApp.mainMenu!.items.flatMap{$0.submenu?.items ?? []}.first{($0.representedObject as? String)=="copy:"}!
     self.command(item)
     DispatchQueue.main.asyncAfter(deadline:.now()+0.5){
      guard NSPasteboard.general.changeCount != previous,
            NSPasteboard.general.string(forType:.html)?.contains("0.00321")==true else{exit(6)}
      print("Native menu copy passed");exit(0)
     }
    }else{exit(0)}
   }
   return
  }
  if checking && CommandLine.arguments.contains("--column-test"){
   view.callAsyncJavaScript("""
    let pdf=await PDFLib.PDFDocument.create(),pg=pdf.addPage([600,760])
    pg.drawLine({start:{x:150,y:720},end:{x:150,y:380},thickness:1})
    for(let i=0;i<10;i++){
      if(i===4||i===5)pg.drawText("LABEL"+i,{x:50,y:670-i*24,size:16})
      pg.drawText("right body "+i,{x:i===0?200:158,y:670-i*24,size:16})
    }
    await addFiles([new File([await pdf.save()],"Test.pdf")])
    for(let i=0;i<50&&!reader.firstChild?.done;i++)await new Promise(r=>setTimeout(r,100))
    let sheet=reader.firstChild,rows=[...sheet.querySelectorAll('.txt span')].filter(s=>s.textContent.startsWith("right"))
    let a=rows[0].firstChild,b=rows[9].firstChild
    reader.focus({preventScroll:true});getSelection().removeAllRanges()
    selectColumn({sheet,start:{node:a}},{node:b},sheet)
    getSelection().setBaseAndExtent(a,0,b,b.length)
    await new Promise(r=>setTimeout(r,100))
    let text=paragraphText(selectedLines())
    if(text.includes("LABEL")||text.split("right").length!==11)throw Error("copy "+JSON.stringify([text,sheet.querySelectorAll(".outsideColumn").length,getSelection().toString()]))
    if(!highlightSelection()||current().marks.some(m=>m.x<.24))throw Error("highlight")
    return "Column selection passed"
   """,arguments:[:],in:nil,in:.page){result in
    print(result);if case .failure=result{exit(5)};exit(0)
   }
   return
  }
  if checking && CommandLine.arguments.contains("--scan-test"){
   pending=[URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("qa/scan.pdf")]
   receiveFiles()
   view.callAsyncJavaScript("""
    for(let i=0;i<180&&!reader.querySelector('.ocrLine span');i++)await new Promise(r=>setTimeout(r,100))
    const target=[...reader.querySelectorAll('.ocrLine span')].find(s=>s.textContent.includes('项目'))
    if(!target)throw Error('No OCR match: '+scanButton.textContent)
    const offset=target.textContent.indexOf('项目'),range=document.createRange()
    range.setStart(target.firstChild,offset);range.setEnd(target.firstChild,offset+2)
    const b=range.getBoundingClientRect(),sheet=target.closest('.sheet')
    const left=textPoint(sheet,b.left+1,b.top+b.height/2),right=textPoint(sheet,b.right-1,b.top+b.height/2)
    getSelection().setBaseAndExtent(left.node,left.offset,right.node,right.offset)
    if(paragraphText(selectedLines())!=='项目')throw Error('selection')
    return 'Auto OCR passed'
   """,arguments:[:],in:nil,in:.page){ result in
    print(result);if case .failure=result{exit(5)};exit(0)
   }
   return
  }
  if checking && CommandLine.arguments.contains("--window-test"){
   Task { @MainActor in
    do{
     _=try await view.callAsyncJavaScript("let d=await PDFLib.PDFDocument.create();d.addPage().drawText('test test');await addFiles([new File([await d.save()],'QA.pdf')])",arguments:[:],in:nil,contentWorld:.page)
     try await Task.sleep(nanoseconds:400000000)
     let initial=self.win.frame
     self.win.makeKeyAndOrderFront(nil)
     self.win.makeFirstResponder(view)
     try await Task.sleep(nanoseconds:300000000)
     for entering in [true,false] {
      let event=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[.command,.control],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:self.win.windowNumber,context:nil,characters:"f",charactersIgnoringModifiers:"f",isARepeat:false,keyCode:3)!
      print("menu",NSApp.mainMenu!.performKeyEquivalent(with:event),self.win.isKeyWindow)
      try await Task.sleep(nanoseconds:1400000000)
      print("full screen",self.win.styleMask.contains(.fullScreen))
      guard self.win.styleMask.contains(.fullScreen)==entering else{exit(17)}
     }
     for key in ["f","r"] {
      let event=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[.control,.function],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:self.win.windowNumber,context:nil,characters:key,charactersIgnoringModifiers:key,isARepeat:false,keyCode:key=="f" ? 3:15)!
      NSApp.sendEvent(event)
      try await Task.sleep(nanoseconds:600000000)
      print(key,self.win.frame)
      guard self.win.frame == (key=="f" ? self.win.screen!.visibleFrame:initial) else{exit(16)}
     }
     guard NSApp.windowsMenu != nil,NSApp.mainMenu!.items.flatMap({$0.submenu?.items ?? []}).contains(where:{($0.representedObject as? String)=="toggleFullScreen:" && $0.keyEquivalentModifierMask == [.control,.command]}) else {exit(15)}
     @MainActor func doubleClickTitle(_ edge:Bool=false) async throws {
      let y=self.win.frame.height-(edge ? 2:16)
      let point=NSPoint(x:edge ? 510:150,y:y)
      let now=ProcessInfo.processInfo.systemUptime
      @MainActor func event(_ type:NSEvent.EventType)->NSEvent{
       NSEvent.mouseEvent(with:type,location:point,modifierFlags:[],timestamp:now,windowNumber:self.win.windowNumber,context:nil,eventNumber:1,clickCount:2,pressure:1)!
      }
      NSApp.postEvent(event(.leftMouseUp),atStart:true)
      NSApp.sendEvent(event(.leftMouseDown))
      try await Task.sleep(nanoseconds:650000000)
     }
     try await doubleClickTitle(true)
     let tall=self.win.frame,screenArea=self.win.screen!.visibleFrame
     print("edge",initial,tall,screenArea)
     guard tall.minY==screenArea.minY,tall.maxY==screenArea.maxY,tall.width==initial.width,tall.minX==initial.minX else{exit(13)}
     try await doubleClickTitle(true)
     guard self.win.frame==initial else{exit(14)}
     try await doubleClickTitle()
     let full=self.win.frame
     print("before",initial,"after",full,"available",self.win.screen!.visibleFrame)
     guard full != initial,!self.win.styleMask.contains(.fullScreen) else{exit(6)}
     try await doubleClickTitle()
     guard self.win.frame.equalTo(initial) else{print("restore failed",self.win.frame);exit(12)}
     try await doubleClickTitle()
     _=try await view.evaluateJavaScript("actions.focus()")
     try await Task.sleep(nanoseconds:400000000)
     let gap=try await view.evaluateJavaScript("innerHeight-reader.getBoundingClientRect().bottom")
     print("focus",self.win.frame,"gap",gap as Any)
     guard self.win.frame.equalTo(full),(gap as? Double)==0 else{exit(7)}
     for key in ["find"]{
      let item=NSApp.mainMenu!.items.flatMap{$0.submenu?.items ?? []}.first{($0.representedObject as? String)==key}!
      print(key,item.keyEquivalent)
      self.command(item)
      try await Task.sleep(nanoseconds:200000000)
      let ok=try await view.evaluateJavaScript(key=="find" ? "document.activeElement===$('query') && $('query').offsetWidth>100" : "!$('home').hidden && !pages.length")
      guard (ok as? Bool)==true else{exit(8)}
     }
     try await Task.sleep(nanoseconds:250000000)
     let close=NSApp.mainMenu!.items.flatMap{$0.submenu?.items ?? []}.first{($0.representedObject as? String)=="closeTab"}!
     guard close.keyEquivalent=="w" else{exit(11)}
     let keyDown=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:.command,timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:self.win.windowNumber,context:nil,characters:"w",charactersIgnoringModifiers:"w",isARepeat:false,keyCode:13)!
     NSApp.sendEvent(keyDown)
     try await Task.sleep(nanoseconds:300000000)
     guard !self.win.isVisible else{exit(9)}
     _=self.applicationShouldHandleReopen(NSApp,hasVisibleWindows:false)
     guard self.win.isVisible else{exit(10)}
     print("PASS");exit(0)
    }catch{print(error);exit(5)}
   }
   return
  }
  #endif
  if checking {
   view.callAsyncJavaScript("""
    let d=await PDFLib.PDFDocument.create()
    d.addPage([400,600]).drawText('Yeflo')
    d.addPage([600,400])
    await addFiles([new File([await d.save()],'Example.pdf')])
    for(let i=0;i<40&&!document.querySelector('.sheet canvas');i++)await new Promise(r=>setTimeout(r,100))
    if(!document.querySelector('.sheet canvas')) throw Error('no page')
    actions.text();document.querySelector('#words').value='阅读测试';document.querySelector('#type').click()
    const out=await build(pages)
    if((await PDFLib.PDFDocument.load(out)).getPageCount()!==2)throw Error('export')
    await output(out,'selfcheck.pdf')
    return [document.querySelector('.sheet canvas').width,document.querySelectorAll('.mark').length,document.querySelectorAll('#rail .tile').length,out.length]
   """,arguments:[:],in:nil,in:.page){result in
    print(result);if case .failure=result{exit(3)};exit(0)
   }
  }
 }
 func applicationDidFinishLaunching(_ note:Notification){
  if let url=Bundle.main.url(forResource:"SimplePDF",withExtension:"icns"),let icon=NSImage(contentsOf:url){NSApp.applicationIconImage=icon}
  let menu=NSMenu()
  NSApp.mainMenu=menu
  for (name,items) in [
   ("Yeflo",[("关于 Yeflo PDF 编辑器","aboutYeflo",""),("检查更新…","checkUpdate",""),("隐藏 Yeflo","hide:","h"),("退出 Yeflo","terminate:","q")]),
   ("文件",[("打开或追加 PDF…","open","o"),("合并文件…","join",""),("保存","saveCurrent","s"),("另存为…","saveAs","s"),("导出…","split",""),("打印…","print","p"),("关闭全部 PDF","home",""),("关闭当前标签","closeTab","w")]),
   ("编辑",[("撤销","undo","z"),("重做","redo","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","all","a"),("查找","find","f"),("查找下一个","findNext","g"),("查找上一个","findPrev","g")]),
   ("显示",[("阅读","read","1"),("整理页面","grid","2"),("显示或隐藏缩略图","side","3"),("放大","in","="),("缩小","out","-"),("适合页面","fit","0"),("专注阅读","focus",""),("进入全屏幕","toggleFullScreen:","f")]),
   ("标记",[("文字","text","t"),("图片","image","i"),("签名","sign",""),("画笔","pen","p"),("高亮","highlight","h")]),
   ("窗口",[("最小化","performMiniaturize:","m"),("铺满","fillWindow",""),("恢复之前的大小","restoreWindow","")]),("帮助",[("Yeflo PDF 编辑器使用帮助","help","")])] {
   let sub=NSMenu(title:name)
   menu.addItem(withTitle:name,action:nil,keyEquivalent:"").submenu=sub
   for (title,key,shortcut) in items {
    let custom = !key.hasSuffix(":") || key=="copy:" || key=="toggleFullScreen:"
    let entry=sub.addItem(withTitle:title,action:custom ? #selector(command(_:)):Selector(key),keyEquivalent:shortcut)
    if (name=="标记" && !shortcut.isEmpty) || key=="saveAs" || key=="redo" || key=="findPrev"{entry.keyEquivalentModifierMask=[.command,.shift]}
    if key=="toggleFullScreen:" {entry.keyEquivalentModifierMask=[.command,.control]}
    if key=="fillWindow" || key=="restoreWindow" {entry.toolTip=key=="fillWindow" ? "Fn ⌃ F":"Fn ⌃ R"}
    if custom {entry.target=self;entry.representedObject=key}
   }
   if name=="窗口" {NSApp.windowsMenu=sub}
  }
  let config=WKWebViewConfiguration()
  for channel in ["closeWindow","recent","disk","state","open","toolbar","recognize","tableCopy","thumbnail","checkUpdate"]{config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:channel)}
  let area=NSScreen.main!.visibleFrame
  win=NSWindow(contentRect:NSMakeRect(0,0,min(1240,area.width-50),min(850,area.height-58)),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
  win.title="Yeflo PDF 编辑器";win.titlebarSeparatorStyle = .none
  win.titleVisibility = .hidden
  win.toolbarStyle = .unified
  tools.delegate=self;tools.displayMode = .iconOnly
  win.collectionBehavior.insert(.fullScreenPrimary)
  win.minSize=NSSize(width:420,height:400)
  win.isReleasedWhenClosed=false
  let browser=PDFViewBrowser(frame:win.contentView!.bounds,configuration:config)
  browser.dropped={[weak self] urls in self?.candidates=urls}
  web=browser
  web.uiDelegate=self;web.navigationDelegate=self;web.allowsLinkPreview=false
  web.autoresizingMask=[.width,.height]
  win.contentView=web
  NSEvent.addLocalMonitorForEvents(matching:.keyDown){[weak self] event in
   if let self,self.win.isKeyWindow,self.win.attachedSheet==nil,
      event.charactersIgnoringModifiers?.lowercased()=="s" {
    let flags=event.modifierFlags.intersection([.command,.shift,.option,.control])
    if flags == [.command] || flags == [.command,.shift] {
     if !event.isARepeat {
      let key=flags.contains(.shift) ? "saveAs":"saveCurrent"
      self.web.evaluateJavaScript("macAction('"+key+"')")
     }
     return nil
    }
   }
   if let self,self.win.isKeyWindow,self.win.attachedSheet==nil,
      event.modifierFlags.intersection([.command,.option,.shift,.control,.function]) == [.control,.function],
      let k=event.charactersIgnoringModifiers?.lowercased(),["f","r"].contains(k){
    if !event.isARepeat {self.resizeWindow(fill:k=="f")}
    return nil
   }
   guard let self,self.win.isKeyWindow,self.win.attachedSheet==nil,
         event.modifierFlags.intersection(.deviceIndependentFlagsMask)==[.command],
         event.charactersIgnoringModifiers?.lowercased()=="w" else{return event}
   if !event.isARepeat {self.closeTab()}
   return nil
  }
  // AppKit owns title-bar gestures. Only extend the top resize edge
  // symmetrically, preserving horizontal position and width.
  NSEvent.addLocalMonitorForEvents(matching:.leftMouseDown){[weak self] event in
   guard let self,event.window===self.win,event.clickCount==2,
         self.win.attachedSheet==nil,!self.win.styleMask.contains(.fullScreen),
         event.modifierFlags.intersection([.control,.command,.option,.shift]).isEmpty,
         let screen=self.win.screen else{return event}
   let p=event.locationInWindow,f=self.win.frame,area=screen.visibleFrame
   guard p.y>=f.height-4,p.y<=f.height+4,p.x>16,p.x<f.width-16 else{return event}
   if abs(f.minY-area.minY)<1 && abs(f.maxY-area.maxY)<1 {
    guard let old=self.verticalRestore,old.screen==screen,old.frame.width==f.width else{return event}
    self.win.setFrame(NSMakeRect(f.minX,old.frame.minY,f.width,old.frame.height),display:true)
    self.verticalRestore=nil
   }else{
    self.verticalRestore=(screen,f)
    self.win.setFrame(NSMakeRect(f.minX,area.minY,f.width,area.height),display:true)
   }
   return nil
  }
  NSEvent.addLocalMonitorForEvents(matching:.otherMouseUp){[weak self] event in
   guard let self,event.window===self.win,self.win.attachedSheet==nil,
         event.buttonNumber==2,self.fileLabel.window != nil,let row=self.fileLabel.superview,
         row.bounds.contains(row.convert(event.locationInWindow,from:nil)) else{return event}
   self.closeTab()
   return nil
  }
  let url=Bundle.main.url(forResource:"Yeflo",withExtension:"html")!
  web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
  win.delegate=self;win.center();NSApp.activate(ignoringOtherApps:true)
  if checking || testing{DispatchQueue.main.asyncAfter(deadline:.now()+25){exit(4)}}
 }
 var verticalRestore:(screen:NSScreen,frame:NSRect)?
 func resizeWindow(fill:Bool){
  guard !win.styleMask.contains(.fullScreen),win.attachedSheet==nil,win.isZoomed != fill else{return}
  win.performZoom(nil)
 }
 var checkingUpdate=false
 @objc func validateMenuItem(_ item:NSMenuItem)->Bool{
  if let key=item.representedObject as? String,["fillWindow","restoreWindow"].contains(key){
   return win != nil && win.isVisible && !win.styleMask.contains(.fullScreen) && win.isZoomed != (key=="fillWindow")
  }
  return (item.representedObject as? String) != "checkUpdate" || !checkingUpdate
 }
 func checkUpdate(_ done:@escaping ()->Void = {}){
  guard !checkingUpdate else{done();return}
  checkingUpdate=true
  web.evaluateJavaScript("window.updateBusy?.(true)")
  Task { @MainActor in
   defer {
    checkingUpdate=false
    web.evaluateJavaScript("window.updateBusy?.(false)")
    done()
   }
   let current=Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "0"
   let alert=NSAlert()
   let releases=URL(string:"https://github.com/haoming-luo/Yeflo-PDF-Editor/releases/latest")!
   var offer=false
   do{
    var request=URLRequest(url:URL(string:"https://api.github.com/repos/haoming-luo/Yeflo-PDF-Editor/releases/latest")!,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:12)
    request.setValue("Yeflo/"+current,forHTTPHeaderField:"User-Agent")
    let (data,response)=try await URLSession.shared.data(for:request)
    guard (response as? HTTPURLResponse)?.statusCode==200,
          let release=try JSONSerialization.jsonObject(with:data) as? [String:Any],
          let tag=release["tag_name"] as? String,tag.range(of:"^v[0-9]+[.][0-9]+[.][0-9]+$",options:.regularExpression) != nil else{throw URLError(.badServerResponse)}
    offer=String(tag.dropFirst()).compare(current,options:.numeric) == .orderedDescending
    alert.messageText=offer ?  "有新版本 Yeflo PDF 编辑器 "+tag : "没有可用更新"
    alert.informativeText="当前版本 "+current+" · 最新发布 "+tag
   }catch{
    offer=true;alert.messageText="暂时无法检查更新"
    alert.informativeText="当前版本 "+current+"。可以稍后重试，或前往 GitHub 查看。"
   }
   if offer{alert.addButton(withTitle:"前往 GitHub");alert.addButton(withTitle:"取消")}
   else{alert.addButton(withTitle:"好")}
   if alert.runModal() == .alertFirstButtonReturn && offer{NSWorkspace.shared.open(releases)}
  }
 }
 @objc func command(_ sender:NSMenuItem){
  guard let k=sender.representedObject as? String else{return}
  if k=="aboutYeflo" {
   NSApp.orderFrontStandardAboutPanel(options:[.applicationName:"Yeflo PDF 编辑器"])
   return
  }
  if k=="checkUpdate"{checkUpdate();return}
  if k=="toggleFullScreen:"{win.toggleFullScreen(sender);return}
  if k=="fillWindow" || k=="restoreWindow"{resizeWindow(fill:k=="fillWindow");return}
  if k=="copy:" {
   if win.firstResponder is NSTextView {NSApp.sendAction(#selector(NSText.copy(_:)),to:nil,from:sender);return}
   web.evaluateJavaScript("!!(liveTables.selection()&&!document.querySelector('dialog[open]')&&!document.activeElement.closest('input,textarea,[contenteditable]')&&liveTables.copy())"){value,_ in
    if value as? Bool != true {NSApp.sendAction(#selector(NSText.copy(_:)),to:nil,from:sender)}
   }
   return
  }
  if k=="closeTab"{closeTab();return}
  if k=="home"{win.performClose(nil);return}
  if k=="open"{win.makeKeyAndOrderFront(nil)}
  if k=="join" && fileLabel.stringValue.isEmpty {win.makeKeyAndOrderFront(nil);web.evaluateJavaScript("action('join')");return}
  if k=="find"{win.makeFirstResponder(web)}
  web.evaluateJavaScript("macAction('"+k+"')")
 }
 func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?)->Void){
  let panel=NSOpenPanel()
  panel.allowsMultipleSelection=parameters.allowsMultipleSelection
  panel.allowedContentTypes=parameters.allowsMultipleSelection ? [.pdf] : [.png,.jpeg,.tiff,.webP,.heic]
  panel.beginSheetModal(for:win){result in
   if result == .OK && parameters.allowsMultipleSelection{self.candidates=panel.urls}
   completionHandler(result == .OK ? panel.urls:nil)
  }
 }
 func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void){
  guard message.frameInfo.isMainFrame else {replyHandler(nil,"无效请求");return}
  if message.name=="checkUpdate"{checkUpdate{replyHandler(true,nil)};return}
  if message.name=="thumbnail",let input=message.body as? [String:Any] {
   if input["clear"] as? Bool==true{previews.removeAll();replyHandler(true,nil);return}
   thumbnail(input,reply:replyHandler);return
  }
  if message.name=="tableCopy" {
   guard let input=message.body as? [String:String],let html=input["html"],let plain=input["plain"],
         html.utf8.count<16000000 else{replyHandler(nil,"表格过大，请分段复制");return}
   let item=NSPasteboardItem()
   item.setData(Data(html.utf8),forType:.html)
   item.setString(plain,forType:.string)
   let pasteboard=NSPasteboard.general
   pasteboard.clearContents()
   if pasteboard.writeObjects([item]){replyHandler(true,nil)}else{replyHandler(nil,"无法写入剪贴板")}
   return
  }
  if message.name=="closeWindow" {
   if win.isVisible && !importing && !saving && win.attachedSheet==nil {win.performClose(nil)}
   replyHandler(true,nil);return
  }
  if message.name=="recent",let input=message.body as? [String:Any]{handleRecent(input,replyHandler);return}
  if message.name=="recognize" {
   guard let bytes=message.body as? String,let data=Data(base64Encoded:bytes) else{replyHandler(nil,"无法读取页面");return}
   DispatchQueue.global(qos:.userInitiated).async{
    do{
     let request=VNRecognizeTextRequest()
     request.recognitionLevel = .accurate
     let supported=try request.supportedRecognitionLanguages()
     let languages=["en-US","fr-FR","ja-JP","ko-KR","zh-Hans","zh-Hant","de-DE","es-ES"].filter{supported.contains($0)}
     if !languages.isEmpty{request.recognitionLanguages=languages}
     request.automaticallyDetectsLanguage=true
     request.customWords=["thermomechanical","microstructure","viscoelasticity","elastoplasticity","anisotropy","thermodynamics","thermomécanique","viscoélasticité","élastoplasticité","microstructure","anisotropie","thermodynamique","MPa","GPa","kPa","MHz","kHz","μm"]
     request.usesLanguageCorrection=true
     try VNImageRequestHandler(data:data,options:[:]).perform([request])
     let rows:[[String:Any]]=(request.results ?? []).compactMap{ item in
      guard let line=item.topCandidates(1).first else{return nil}
      let r=item.boundingBox
      return ["text":line.string,"x":r.minX,"y":1-r.maxY,"w":r.width,"h":r.height]
     }
     DispatchQueue.main.async{replyHandler(rows,nil)}
    }catch{DispatchQueue.main.async{replyHandler(nil,"本机文字识别失败")}}
   };return
  }
  if message.name=="toolbar",let info=message.body as? [String:Any]{syncBar(info);replyHandler(true,nil);return}
  if message.name=="state" {dirty=message.body as? Bool ?? true;replyHandler(true,nil);return}
  if message.name=="open" {
   let panel=NSOpenPanel();panel.allowedContentTypes=[.pdf];panel.allowsMultipleSelection=true
   panel.beginSheetModal(for:win){res in
    if res == .OK {self.pending.append(contentsOf:panel.urls);self.receiveFiles()}
    replyHandler(res == .OK,nil)
   };return
  }
  guard let m=message.body as? [String:String] else {replyHandler(nil,"无效请求");return}
  if let name=m["identify"],let hash=m["hash"]{
   guard let index=candidates.firstIndex(where:{url in
    guard url.lastPathComponent==name,url.pathExtension.lowercased()=="pdf",
          let bytes=try? Data(contentsOf:url,options:.mappedIfSafe) else{return false}
    return digest(bytes)==hash
   }) else{replyHandler(nil,nil);return}
   let url=candidates.remove(at:index)

   replyHandler(bindFile(url),nil);return
  }
  if let token=m["replace"]{
   defer{saving=false;data=Data()}
   guard saving,let url=originals[token],url.pathExtension.lowercased()=="pdf",
         let count=Int(m["count"] ?? ""),count>0,PDFDocument(data:data)?.pageCount==count else{
    replyHandler(nil,"无法验证保存文件");return
   }
   do{
    let old=try Data(contentsOf:url,options:.mappedIfSafe)
    guard digest(old)==m["expected"] else{replyHandler(nil,"原文件已在外部修改");return}
    guard FileManager.default.isWritableFile(atPath:url.path) else{replyHandler(nil,"原文件只读");return}
    try data.write(to:url,options:.atomic)
    replyHandler(true,nil)
   }catch{replyHandler(nil,error.localizedDescription)}
   return
  }
  if m["start"] != nil {data=Data();saving=true}
  if m["abort"] != nil {data=Data();saving=false;replyHandler(true,nil);return}
  if let part=m["part"],let bytes=Data(base64Encoded:part){data.append(bytes)}
  if m["print"] != nil {
   defer {data=Data();saving=false}
   guard let doc=PDFDocument(data:data),let op=doc.printOperation(for:NSPrintInfo.shared,scalingMode:.pageScaleDownToFit,autoRotate:true) else{replyHandler(nil,"无法创建打印任务");return}
   op.showsPrintPanel=true
   replyHandler(op.run(),nil);return
  }
  if checking,m["save"] != nil{
   #if DEBUG
   if CommandLine.arguments.contains("--merge-test"){
    guard let pdf=PDFDocument(data:data),pdf.pageCount==3,(0..<3).map({Int(pdf.page(at:$0)!.bounds(for:.mediaBox).width)})==[421,440,460] else{exit(12)}
    print("PDFKit verified A2 B1 C1")
   }
   #endif
   print("Native export pages",PDFDocument(data:data)?.pageCount ?? 0)
   data=Data();saving=false;replyHandler(true,nil);return
  }
  guard let name=m["save"] else {replyHandler(true,nil);return}
  let panel=NSSavePanel();panel.nameFieldStringValue=name
  panel.allowedContentTypes=name.hasSuffix(".zip") ? [.zip] : [.pdf]
  panel.beginSheetModal(for:win){res in
   defer {self.data=Data();self.saving=false}
   guard res == .OK,let url=panel.url else {replyHandler(false,nil);return}
   let target=url.standardizedFileURL.resolvingSymlinksInPath()
   if self.originals.values.contains(where:{$0.standardizedFileURL.resolvingSymlinksInPath()==target}){
    replyHandler(nil,"请为副本选择其他文件名，以免覆盖原件。");return
   }
   do {try self.data.write(to:url,options:.atomic);replyHandler(true,nil)}
   catch {replyHandler(nil,error.localizedDescription)}
  }
 }
 func canClose()->Bool {
  if closing{return true}
  if saving||importing{return false}
  if !dirty{return true}
  let a=NSAlert();a.messageText="关闭当前文档？";a.informativeText="未导出的改动将丢失。"
  a.addButton(withTitle:"继续编辑");a.addButton(withTitle:"放弃改动")
  closing=a.runModal() == .alertSecondButtonReturn
  return closing
 }
 func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {false}
 func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{
  if !flag && ready && !importing && pending.isEmpty{win.makeKeyAndOrderFront(nil)}
  return true
 }
 func windowDidResignKey(_ notification:Notification){fileLabel.hideTip()}
 func windowDidEnterFullScreen(_ notification:Notification){updateFullScreenTitle(true)}
 func windowDidExitFullScreen(_ notification:Notification){updateFullScreenTitle(false)}
 func updateFullScreenTitle(_ full:Bool){
  NSApp.mainMenu?.items.flatMap{$0.submenu?.items ?? []}.first{($0.representedObject as? String)=="toggleFullScreen:"}?.title=full ? "退出全屏幕":"进入全屏幕"
 }
 func windowWillClose(_ notification:Notification){
  closing=false;dirty=false
  web.evaluateJavaScript("if(pages.length){markDirty(false);actions.home()}")
 }
 func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply {canClose() ? .terminateNow : .terminateCancel}
 func windowShouldClose(_ sender:NSWindow)->Bool {canClose()}
}
let app=NSApplication.shared
let delegate=App()
app.delegate=delegate
app.setActivationPolicy(.regular)
app.run()

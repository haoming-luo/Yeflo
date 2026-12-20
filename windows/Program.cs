using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.IO.Pipes;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program {
    internal static Task<CoreWebView2Environment> EnvironmentTask;
    [STAThread] static void Main(string[] args) {
        try{
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
            var user=WindowsIdentity.GetCurrent().User;
            string name="Yeflo."+user.Value+"."+Process.GetCurrentProcess().SessionId;
            using(var single=new Mutex(false,name)){
                bool owner;
                try{owner=single.WaitOne(0);}catch(AbandonedMutexException){owner=true;}
                if(!owner){
                    using(var client=new NamedPipeClientStream(".",name,PipeDirection.InOut,PipeOptions.Asynchronous,TokenImpersonationLevel.Identification)){
                        client.Connect(5000);
                        var bytes=System.Text.Encoding.UTF8.GetBytes(string.Join("\0",args));
                        client.Write(bytes,0,bytes.Length);
                        client.WriteByte(0);client.WriteByte(0);
                        var ack=client.ReadAsync(new byte[1],0,1);
                        if(!ack.Wait(5000)||ack.Result!=1)throw new IOException("未能连接到已打开的 Yeflo 窗口。");
                    }
                    return;
                }
                try{
                    Application.EnableVisualStyles();
                    SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
                    EnvironmentTask=CoreWebView2Environment.CreateAsync(null,Reader.Profile);
                    var reader=new Reader(args);
                    var acl=new PipeSecurity();
                    acl.AddAccessRule(new PipeAccessRule(user,PipeAccessRights.FullControl,AccessControlType.Allow));
                    using(var pipe=new NamedPipeServerStream(name,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,acl)){
                        reader.Shown+=async (_,__)=>await Forward(pipe,reader);
                        Application.Run(reader);
                    }
                }finally{single.ReleaseMutex();}
            }
        }catch(Exception ex){
            if(Environment.GetEnvironmentVariable("YEFLO_CI")=="1")File.WriteAllText("failure.log",ex.ToString());
            else MessageBox.Show(ex.Message,"Yeflo");
            Environment.ExitCode=1;
        }
    }
    static async Task Forward(NamedPipeServerStream pipe,Reader reader){
        var buffer=new byte[131072];
        while(!reader.IsDisposed){
            try{
                await pipe.WaitForConnectionAsync();
                int used=0;
                while(used<buffer.Length){
                    int n=await pipe.ReadAsync(buffer,used,buffer.Length-used);
                    if(n==0)break;
                    used+=n;
                    if(used>=2&&buffer[used-1]==0&&buffer[used-2]==0){
                        if(reader.IsDisposed)return;
                        reader.Open(System.Text.Encoding.UTF8.GetString(buffer,0,used-2).Split('\0'));
                        await pipe.WriteAsync(new byte[]{1},0,1);
                        await pipe.ReadAsync(buffer,0,1);
                        break;
                    }
                }
            }catch(ObjectDisposedException){return;}
            catch(IOException){if(reader.IsDisposed)return;}
            finally{
                try{if(pipe.IsConnected)pipe.Disconnect();}
                catch(IOException){}
                catch(ObjectDisposedException){}
            }
        }
    }
}

sealed class Reader : Form {
    const string Origin="https://yeflo.invalid/";
    const string Page=Origin+"Yeflo.html";
    readonly WebView2 view=new WebView2 { Dock=DockStyle.Fill };
    readonly JavaScriptSerializer json=new JavaScriptSerializer();
    readonly Dictionary<string,string> paths=new Dictionary<string,string>();
    readonly List<string> pending=new List<string>();
    readonly List<string> recent=new List<string>();
    public static readonly string Profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Yeflo","WebView2");
    readonly string history=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Yeflo","recent.json");
    CoreWebView2 Core=>view.CoreWebView2;
    bool ready,closing,full;
    FormWindowState prior;
    Rectangle bounds;
    string url;
    public Reader(IEnumerable<string> args) {
        Text="Yeflo"; Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        TraceStage("reader");
        MinimumSize=new Size(420,400); Size=new Size(1240,850); StartPosition=FormStartPosition.CenterScreen;
        Controls.Add(view);
        Open(args);
        Load+=async (_,__)=>{
            try{
                var startup=Start();
                try { recent.AddRange(json.Deserialize<string[]>(File.ReadAllText(history)).Where(IsPdf).Take(10)); }catch{}
                await startup;
            }catch(Exception ex){Fail(ex.Message);}
        };
        FormClosing+=ClosingReader;
        FormClosed+=(_,__)=>Abort();
    }
    void Fail(string error) {
        Environment.ExitCode=1;
        if(Environment.GetEnvironmentVariable("YEFLO_CI")=="1")File.WriteAllText("failure.log",error);
        else MessageBox.Show(this,error,"Yeflo");
        closing=true;Close();
    }
    static bool IsPdf(string file)=>!string.IsNullOrEmpty(file)&&Path.IsPathRooted(file)&&file.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase);
    static string Id()=>Guid.NewGuid().ToString("N");
    object Register(string path) {
        if(!IsPdf(path)||!File.Exists(path))throw new IOException("无法打开 PDF");
        path=Path.GetFullPath(path);
        string token=paths.FirstOrDefault(p=>StringComparer.OrdinalIgnoreCase.Equals(path,p.Value)).Key??Id();
        paths[token]=path;
        return new {id=token,token,name=Path.GetFileName(path)};
    }
    public void Open(IEnumerable<string> args) {
        var files=args.Where(IsPdf).ToArray();
        if(!ready){pending.AddRange(files);return;}
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();
        if(files.Length>0)Core.PostWebMessageAsJson(json.Serialize(new {open=files.Where(File.Exists).Select(Register).ToArray()}));
    }
    static void TraceStage(string stage){
        if(Environment.GetEnvironmentVariable("YEFLO_CI")=="1")
            File.AppendAllText("stages.log",DateTime.UtcNow.ToString("HH:mm:ss.fff")+" "+stage+"\n");
    }
    async Task Start() {
        TraceStage("start");
        var env=await Program.EnvironmentTask;
        TraceStage("environment");
        await view.EnsureCoreWebView2Async(env);
        TraceStage("initialized");
        var s=Core.Settings;
        s.AreDefaultContextMenusEnabled=false;
        s.AreDevToolsEnabled=false;
        if(Environment.GetEnvironmentVariable("YEFLO_CI")=="1")
            Core.DocumentTitleChanged+=(_,__)=>TraceStage(Core.DocumentTitle);
        s.AreBrowserAcceleratorKeysEnabled=false;
        s.IsZoomControlEnabled=false;
        s.IsPinchZoomEnabled=false;
        s.IsStatusBarEnabled=false;
        s.AreHostObjectsAllowed=false;
        url=Page+(pending.Count>0?"?open":"");
        Core.NavigationStarting+=(_,e)=>e.Cancel=e.Uri!=url||ready;
        Core.NewWindowRequested+=(_,e)=>e.Handled=true;
        Core.SetVirtualHostNameToFolderMapping("yeflo.invalid",Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"web"),CoreWebView2HostResourceAccessKind.Deny);
        const string Data="https://data.yeflo.invalid/";
        const string Headers="Cache-Control: no-store\r\nAccess-Control-Allow-Origin: https://yeflo.invalid";
        Core.AddWebResourceRequestedFilter(Data+"*",CoreWebView2WebResourceContext.All);
        Core.WebResourceRequested+=(_,e)=>{
            if(System.Text.RegularExpressions.Regex.IsMatch(e.Request.Uri,@"^https://data\.yeflo\.invalid/ocr-[a-z_]+$")){
                string name=new Uri(e.Request.Uri).Segments.Last();
                var page=File.OpenRead(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"web",name));
                e.Response=env.CreateWebResourceResponse(page,200,"OK","Content-Type: text/plain; charset=utf-8\r\n"+Headers);
                return;
            }
            TraceStage("resource "+e.ResourceContext);
            var token=new Uri(e.Request.Uri).AbsolutePath.Split('/').Last();
            if(e.Request.Uri==Data+"file/"+token&&e.Request.Method=="GET"&&paths.TryGetValue(token,out var file)){
                try{
                    var f=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);
                    e.Response=env.CreateWebResourceResponse(f,200,"OK","Content-Type: application/pdf\r\n"+Headers);return;
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
            e.Response=env.CreateWebResourceResponse(null,404,"Not found","");
        };
        Core.DownloadStarting+=(_,e)=>{
            var deferral=e.GetDeferral();
            e.Handled=true;
            BeginInvoke(new Action(()=>{
                try{
                    using(var dialog=new SaveFileDialog {FileName=Path.GetFileName(e.ResultFilePath),OverwritePrompt=true}){
                        while(dialog.ShowDialog(this)==DialogResult.OK){
                            if(!paths.Values.Contains(dialog.FileName,StringComparer.OrdinalIgnoreCase)){
                                e.ResultFilePath=dialog.FileName;return;
                            }
                            MessageBox.Show(this,"请为副本选择其他文件名，以免覆盖原件。","Yeflo");
                        }
                        e.Cancel=true;
                    }
                }catch{e.Cancel=true;}finally{deferral.Complete();}
            }));
        };
        Core.WebMessageReceived+=Message;
        bool held=false;
        view.KeyDown+=(_,e)=>{
            if(e.Modifiers!=Keys.None)return;
            if(e.KeyCode==Keys.F11||(full&&e.KeyCode==Keys.Escape)){
                e.Handled=true;
                if(!held)BeginInvoke(new Action(Toggle));
                held=true;
            }
        };
        view.KeyUp+=(_,e)=>held=false;
        view.LostFocus+=(_,e)=>held=false;
        Core.NavigationCompleted+=async (_,e)=>{
            if(Environment.GetEnvironmentVariable("YEFLO_CI")=="1")
                TraceStage("navigation "+e.IsSuccess+" "+await Core.ExecuteScriptAsync("JSON.stringify([location.href,typeof addFiles,document.title])"));
        };
        Core.Navigate(url);
    }
    void Toggle(){
        if(!full){
            prior=WindowState;bounds=prior==FormWindowState.Normal?Bounds:RestoreBounds;
            var screen=Screen.FromControl(this).Bounds;
            WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;Bounds=screen;
        }else{
            FormBorderStyle=FormBorderStyle.Sizable;Bounds=bounds;WindowState=prior;
        }
        full=!full;
    }
    async void ClosingReader(object sender,FormClosingEventArgs e){
        if(closing||!ready)return;
        e.Cancel=true;
        if(ticket!=null)return;
        try{
            if(await Core.ExecuteScriptAsync("window.yefloCanClose()")!="true" &&
               MessageBox.Show(this,"关闭并放弃未保存的修改？","Yeflo",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        }catch{ return; }
        closing=true;Close();
    }
    async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e){
        if(e.Source!=url)return;
        int id=0;
        try{
            var m=json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson);
            id=(int)m["id"];
            string Get(string k)=>m.TryGetValue(k,out var v)?v as string:null;
            TraceStage("message "+Get("kind"));
            object value=true;
            switch(Get("kind")){
                case "ready":
                    value=pending.Where(File.Exists).Select(Register).ToArray();pending.Clear();ready=true;break;
                case "identify":value=Register(((FileInfo)e.AdditionalObjects[0]).FullName);break;
                case "recent":
                    if(m.ContainsKey("open")){value=new[]{Register(recent[(int)m["open"]])};break;}
                    if(Get("token")!=null){
                        var f=paths[Get("token")];
                        recent.RemoveAll(x=>StringComparer.OrdinalIgnoreCase.Equals(x,f));
                        recent.Insert(0,f);if(recent.Count>10)recent.RemoveAt(10);
                    }else if(m.ContainsKey("remove"))recent.RemoveAt((int)m["remove"]);
                    if(Get("token")!=null||m.ContainsKey("remove")){
                        Directory.CreateDirectory(Path.GetDirectoryName(history));File.WriteAllText(history,json.Serialize(recent));
                    }
                    value=recent.Select(x=>new {name=Path.GetFileName(x),folder=Path.GetFileName(Path.GetDirectoryName(x))}).ToArray();break;
                case "update":await UpdateVersion();break;
                case "begin":value=Begin(paths[Get("token")],Get("hash"));break;
                case "append":case "commit":case "abort":
                    if(ticket==null||Get("ticket")!=ticket)throw new IOException("保存请求已失效");
                    if(Get("kind")=="abort")Abort();
                    else if(Get("kind")=="commit")await Commit();
                    else{
                        byte[] b=Convert.FromBase64String(Get("chunk"));
                        await stream.WriteAsync(b,0,b.Length);
                    }
                    break;
                default:throw new InvalidOperationException();
            }
            if(!IsDisposed)Core.PostWebMessageAsJson(json.Serialize(new {id,value}));
        }catch(Exception ex){if(!IsDisposed)Core.PostWebMessageAsJson(json.Serialize(new {id,error=ex.Message}));}
    }
    string ticket,tmp,target,expected;
    FileStream stream;
    string Begin(string path,string hash){
        if(ticket!=null)throw new IOException("正在保存");
        target=path;expected=hash;
        string name=Path.Combine(Path.GetDirectoryName(path),".yeflo-"+Id()+".tmp");
        stream=new FileStream(name,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,65536,true);
        tmp=name;return ticket=Id();
    }
    async Task Commit(){
        await Task.Run(()=>{
            stream.Flush(true);stream.Position=0;
            using(var reader=new BinaryReader(stream)){
                if(System.Text.Encoding.ASCII.GetString(reader.ReadBytes(5))!="%PDF-")throw new IOException("无效 PDF");
            }
            using(var file=new FileStream(target,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete))
            using(var sha=SHA256.Create()){
                if(BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant()!=expected)
                    throw new IOException("原文件已在外部修改");
                File.Replace(tmp,target,null);tmp=null;
            }
        });
    }
    void Abort(){
        stream?.Dispose();stream=null;
        if(tmp!=null)try{File.Delete(tmp);}catch(IOException){}
        tmp=null;ticket=null;
    }
    async Task UpdateVersion(){
        var current=typeof(Reader).Assembly.GetName().Version;
        string text="暂时无法检查更新";
        bool offer=true;
        try{
            using(var client=new HttpClient{Timeout=TimeSpan.FromSeconds(12)}){
                client.DefaultRequestHeaders.UserAgent.ParseAdd("Yeflo/"+current);
                string body=await client.GetStringAsync("https://api.github.com/repos/haoming-luo/Yeflo/releases/latest");
                var tag=(string)json.Deserialize<Dictionary<string,object>>(body)["tag_name"];
                offer=new Version(tag.TrimStart('v')+".0")>current;
                text=offer?"发现新版本 "+tag:"没有可用更新";
            }
        }catch{}
        if(MessageBox.Show(this,text+"\n当前版本 "+current.ToString(3),"Yeflo",offer?MessageBoxButtons.OKCancel:MessageBoxButtons.OK)==DialogResult.OK&&offer)
            Process.Start("https://github.com/haoming-luo/Yeflo/releases/latest");
    }
}

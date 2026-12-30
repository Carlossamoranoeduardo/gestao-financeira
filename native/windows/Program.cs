using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

internal static class Program {
 [STAThread] static void Main(){
  ApplicationConfiguration.Initialize();
  var raw=Assembly.GetExecutingAssembly().GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a=>a.Key=="PortalUrl")?.Value;
  if(!Uri.TryCreate(raw,UriKind.Absolute,out var origin)||origin.Scheme!="https"||origin.UserInfo!=""||origin.AbsolutePath!="/"||origin.Query!=""||origin.Fragment!=""){
   MessageBox.Show("URL HTTPS de produção inválida.");return;
  }
  Application.Run(new Portal(origin));
 }
}
internal sealed class Portal:Form{
 readonly Uri origin;readonly WebView2 web=new(){Dock=DockStyle.Fill};
 public Portal(Uri o){
  origin=o;Text="Gestão Financeira";Width=1250;Height=820;MinimumSize=new Size(760,500);
  Controls.Add(web);Shown+=async(_,_)=>await Initialize();
 }
 bool Trusted(string raw)=>Uri.TryCreate(raw,UriKind.Absolute,out var u)&&u.Scheme=="https"&&u.IdnHost==origin.IdnHost&&u.Port==origin.Port&&u.UserInfo=="";
 void OpenPayment(string raw){
  if(!Uri.TryCreate(raw,UriKind.Absolute,out var u)||u.Scheme!="https"||u.UserInfo!=""||!(u.IdnHost=="asaas.com"||u.IdnHost.EndsWith(".asaas.com",StringComparison.OrdinalIgnoreCase)))return;
  Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});
 }
 async Task Initialize(){
  try{
   await web.EnsureCoreWebView2Async();var c=web.CoreWebView2;
   c.Settings.AreDevToolsEnabled=false;c.Settings.AreHostObjectsAllowed=false;c.Settings.AreDefaultContextMenusEnabled=false;
   c.NavigationStarting+=(_,e)=>{if(!Trusted(e.Uri)){e.Cancel=true;if(e.IsUserInitiated)OpenPayment(e.Uri);}};
   c.NewWindowRequested+=(_,e)=>{e.Handled=true;if(Trusted(e.Uri))c.Navigate(e.Uri);else if(e.IsUserInitiated)OpenPayment(e.Uri);};
   c.PermissionRequested+=(_,e)=>e.State=Microsoft.Web.WebView2.Core.CoreWebView2PermissionState.Deny;
   c.WebMessageReceived+=(_,e)=>{
    if(!Trusted(e.Source))return;
    try{
     using var j=JsonDocument.Parse(e.WebMessageAsJson);
     var root=j.RootElement;var action=root.GetProperty("action").GetString();
     if(action=="print"){c.ShowPrintUI();return;}
     if(action!="csv")return;
     var text=root.GetProperty("data").GetString();if(text==null||text.Length>5_000_000)return;
     using var dlg=new SaveFileDialog{Filter="CSV (*.csv)|*.csv",FileName="gestao-financeira.csv"};
     if(dlg.ShowDialog(this)==DialogResult.OK)File.WriteAllText(dlg.FileName,text);
    }catch(Exception){MessageBox.Show("Não foi possível concluir a operação.");}
   };
   c.Navigate(origin.AbsoluteUri);
  }catch(Exception){MessageBox.Show("Instale o Microsoft Edge WebView2 Runtime e confira a URL do servidor.");Close();}
 }
}

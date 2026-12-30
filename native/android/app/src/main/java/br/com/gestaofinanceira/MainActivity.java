package br.com.gestaofinanceira;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintManager;
import android.webkit.*;
import android.widget.Toast;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private WebView web;
    private Uri portal;
    private String csvPending;
    private boolean trusted(Uri u) {
        return u != null && "https".equalsIgnoreCase(u.getScheme()) && u.getUserInfo()==null &&
            portal.getHost().equalsIgnoreCase(u.getHost()) && port(portal)==port(u);
    }
    private int port(Uri u){return u.getPort()==-1?443:u.getPort();}
    private boolean paymentSite(Uri u) {
        String h=u.getHost();
        return "https".equalsIgnoreCase(u.getScheme()) && u.getUserInfo()==null && h!=null &&
            (h.equalsIgnoreCase("asaas.com")||h.toLowerCase(java.util.Locale.ROOT).endsWith(".asaas.com"));
    }
    private boolean handle(Uri uri) {
        if(trusted(uri))return false;
        if(paymentSite(uri)){
            try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception ignore){message("Abra a fatura no navegador.");}
        }else message("Endereço externo não autorizado.");
        return true;
    }
    private void message(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        portal=Uri.parse(BuildConfig.PORTAL_URL);
        if(!"https".equalsIgnoreCase(portal.getScheme())||portal.getHost()==null){finish();return;}
        web=new WebView(this);setContentView(web);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);
        s.setSafeBrowsingEnabled(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !r.isForMainFrame()?!trusted(r.getUrl()):handle(r.getUrl());}
            @Override public void onReceivedSslError(WebView v,SslErrorHandler h,android.net.http.SslError error){h.cancel();message("Certificado HTTPS inválido.");}
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest r){r.deny();}
        });
        web.addJavascriptInterface(new NativeActions(),"GestaoAndroid");
        web.loadUrl(portal.toString());
    }
    public final class NativeActions {
        @JavascriptInterface public void exportCsv(String data){
            runOnUiThread(()->{
                if(!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl()))||data==null||data.length()>5000000||csvPending!=null)return;
                csvPending=data;
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv").putExtra(Intent.EXTRA_TITLE,"gestao-financeira.csv");
                try{startActivityForResult(i,71);}catch(Exception e){csvPending=null;message("Não foi possível salvar o CSV.");}
            });
        }
        @JavascriptInterface public void printContract(){
            runOnUiThread(()->{
                if(!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))return;
                PrintManager pm=(PrintManager)getSystemService(PRINT_SERVICE);
                pm.print("Contrato Gestão Financeira",web.createPrintDocumentAdapter("Contrato"),null);
            });
        }
    }
    @Override protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);
        if(req!=71)return;
        String text=csvPending;csvPending=null;
        if(result!=RESULT_OK||data==null||data.getData()==null||text==null)return;
        try(OutputStream out=getContentResolver().openOutputStream(data.getData())){if(out==null)throw new Exception();out.write(text.getBytes(StandardCharsets.UTF_8));message("Relatório salvo.");}catch(Exception e){message("Falha ao salvar relatório.");}
    }
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onDestroy(){csvPending=null;if(web!=null){web.removeJavascriptInterface("GestaoAndroid");web.destroy();}super.onDestroy();}
}

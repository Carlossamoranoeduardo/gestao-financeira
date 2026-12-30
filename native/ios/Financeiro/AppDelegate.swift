import UIKit
import WebKit

@main final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = PortalController()
        window?.makeKeyAndVisible()
        return true
    }
}

final class PortalController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView!
    private var origin: URL!
    private func trusted(_ url: URL?) -> Bool {
        guard let u = url, let o = origin else { return false }
        return u.scheme == "https" && u.host?.lowercased() == o.host?.lowercased() &&
          (u.port ?? 443) == (o.port ?? 443) && u.user == nil && u.password == nil
    }
    private func payment(_ u: URL) -> Bool {
        guard let h = u.host?.lowercased() else { return false }
        return u.scheme == "https" && u.user == nil && (h == "asaas.com" || h.hasSuffix(".asaas.com"))
    }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "PortalURL") as? String,
            let u = URL(string: raw), u.scheme == "https", u.host != nil, u.user == nil,
            (u.path.isEmpty || u.path == "/"), u.query == nil, u.fragment == nil else {
            let label = UILabel();label.text = "URL HTTPS não configurada.";label.sizeToFit();label.center = view.center;view.addSubview(label);return
        }
        origin = u
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "gestao")
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self;web.uiDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),web.bottomAnchor.constraint(equalTo:view.safeAreaLayoutGuide.bottomAnchor),web.leadingAnchor.constraint(equalTo:view.leadingAnchor),web.trailingAnchor.constraint(equalTo:view.trailingAnchor)])
        web.load(URLRequest(url:u))
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = action.request.url else { decisionHandler(.cancel);return }
        if trusted(u) { if action.targetFrame == nil { webView.load(action.request);decisionHandler(.cancel) } else { decisionHandler(.allow) };return }
        if action.navigationType == .linkActivated && payment(u) { UIApplication.shared.open(u) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = action.request.url { if trusted(u) { webView.load(action.request) } else if payment(u) && action.navigationType == .linkActivated { UIApplication.shared.open(u) } }
        return nil
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard trusted(frame.request.url) else { completionHandler();return }
        let a=UIAlertController(title:"Gestão Financeira",message:message,preferredStyle:.alert)
        a.addAction(UIAlertAction(title:"OK",style:.default){_ in completionHandler()});present(a,animated:true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard trusted(frame.request.url) else { completionHandler(false);return }
        let a=UIAlertController(title:"Confirme a operação",message:message,preferredStyle:.alert)
        a.addAction(UIAlertAction(title:"Cancelar",style:.cancel){_ in completionHandler(false)})
        a.addAction(UIAlertAction(title:"Confirmar",style:.default){_ in completionHandler(true)});present(a,animated:true)
    }
    func userContentController(_ userContentController:WKUserContentController, didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, trusted(message.frameInfo.request.url),trusted(web.url),
              let body=message.body as? [String:Any],let action=body["action"] as? String else {return}
        if action=="print" {
            let pc=UIPrintInteractionController.shared;pc.printFormatter=web.viewPrintFormatter();pc.present(animated:true);return
        }
        guard action=="csv",let text=body["data"] as? String,text.utf8.count<=5_000_000 else{return}
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString,isDirectory:true)
        let file=dir.appendingPathComponent("gestao-financeira.csv")
        do {
            try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
            try text.write(to:file,atomically:true,encoding:.utf8)
            let share=UIActivityViewController(activityItems:[file],applicationActivities:nil)
            share.popoverPresentationController?.sourceView=view
            share.completionWithItemsHandler={_,_,_,_ in try? FileManager.default.removeItem(at:dir)}
            present(share,animated:true)
        } catch {try? FileManager.default.removeItem(at:dir)}
    }
}

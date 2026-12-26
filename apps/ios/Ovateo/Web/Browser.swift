import SwiftUI
import WebKit

// Die Seite übernimmt ihre bestehenden Formulare, Sitzungsprüfung, Mediendarstellung und Chatlogik.
struct Browser: View {
    let page: Destination
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var model = WebModel()
    @State private var showExternal = false

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            VStack(spacing: 0) {
                ZStack(alignment: .top) {
                    MemberWebView(model: model, page: page, session: session)
                    if model.progress < 1 {
                        ProgressView(value: model.progress).progressViewStyle(.linear)
                    }
                    if let error = model.failure {
                        ContentUnavailableView {
                            Label("Seite nicht verfügbar", systemImage: "wifi.exclamationmark")
                        } description: {
                            Text(error)
                        } actions: {
                            Button("Erneut versuchen") { model.load(page.url) }.buttonStyle(.bordered)
                        }
                        .background(Color(uiColor: .systemBackground))
                    }
                }
            }
            .navigationTitle(page.title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schliessen", systemImage: "xmark") { dismiss() }
                }
                if model.canGoBack {
                    ToolbarItem(placement: .primaryAction) {
                        Button("Zurück", systemImage: "chevron.backward") { model.web?.goBack() }
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("Neu laden", systemImage: "arrow.clockwise") {
                        if model.web?.url != nil { model.web?.reload() } else { model.load(page.url) }
                    }
                }
            }
        }
        .sheet(item: $model.download, onDismiss: { model.cleanup() }) { file in
            FileShare(url: file.url)
        }
        .alert("Externe Seite öffnen?", isPresented: $showExternal, presenting: model.external) { url in
            Button("Öffnen") { UIApplication.shared.open(url) }
            Button("Abbrechen", role: .cancel) {}
        } message: { Text($0.host ?? $0.scheme ?? "") }
        .onChange(of: model.external) { _, url in if url != nil { showExternal = true } }
        .onChange(of: showExternal) { _, open in if !open { model.external = nil } }
        .problem($model.issue)
        .onDisappear { model.cleanup() }
    }
}

private struct FileShare: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

@MainActor @Observable private final class WebModel {
    struct Download: Identifiable { let id = UUID(); let url: URL }
    weak var web: WKWebView?
    var progress = 0.0
    var canGoBack = false
    var failure: String?
    var issue: String?
    var external: URL?
    var download: Download?
    var folder: URL?
    func load(_ url: URL) {
        failure = nil
        web?.load(URLRequest(url: url))
    }
    func cleanup() {
        if let folder { try? FileManager.default.removeItem(at: folder) }
        folder = nil
    }
}

private struct MemberWebView: UIViewRepresentable {
    let model: WebModel
    let page: Destination
    let session: Session

    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.allowsPictureInPictureMediaPlayback = true
        configuration.userContentController.addUserScript(WKUserScript(
            source: Self.layout, injectionTime: .atDocumentEnd, forMainFrameOnly: true
        ))
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        model.web = web
        context.coordinator.observe(web)
        model.load(page.url)
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) {}
    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        coordinator.observations.removeAll()
        web.navigationDelegate = nil
        web.stopLoading()
    }

    // Der native Rahmen ersetzt die Webnavigation. Kein JavaScript-Zugriff auf native APIs.
    static let layout = #"""
    (() => {
      const style = document.createElement('style');
      style.textContent = [
        '.studio.fan>.side,.studio.fan>.dock,.fan-page,.join-as,.gate-pic,.gate-in>.brand{display:none!important}',
        '.studio.fan{display:block!important;min-height:0!important}',
        '.studio.fan>main{margin:0 auto!important;width:100%!important;padding-bottom:20px!important}',
        '.gate{display:block!important;min-height:100dvh!important}.gate-in{min-height:0!important;padding-top:24px!important}',
        '.gate-box>div.stack:has(+.or),.gate-box>.or{display:none!important}',
        'a:is([href="/"],[href^="/studio"],[href^="/admin"],[href^="/start"],[href^="/seite"],[href^="/team"],[href^="/konto/seite"],[href="/registrieren"]){display:none!important}'
      ].join('\n');
      document.head.appendChild(style);
    })();
    """#

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKDownloadDelegate {
        private let parent: MemberWebView
        private var model: WebModel { parent.model }
        var observations = [NSKeyValueObservation]()
        private var downloaded: URL?
        init(_ parent: MemberWebView) { self.parent = parent }

        func observe(_ web: WKWebView) {
            observations = [
                web.observe(\.estimatedProgress, options: [.new]) { [weak self] web, _ in
                    Task { @MainActor in self?.model.progress = web.estimatedProgress }
                },
                web.observe(\.canGoBack, options: [.new]) { [weak self] web, _ in
                    Task { @MainActor in self?.model.canGoBack = web.canGoBack }
                },
                // Erfasst auch clientseitige Navigation über die History-API.
                web.observe(\.url, options: [.new]) { [weak self] web, _ in
                    Task { @MainActor in
                        guard let self, let url = web.url, url.scheme == "https" else { return }
                        if !Routes.allowed(url) {
                            web.stopLoading()
                            self.parent.session.destination = nil
                        }
                    }
                }
            ]
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if action.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
            if url.scheme == "blob", action.shouldPerformDownload {
                decisionHandler(.download)
                return
            }
            if Routes.primary(url), url.path.hasPrefix("/anmelden") || url.path == "/" {
                decisionHandler(.cancel)
                parent.session.destination = nil
                Task { await parent.session.verify() }
                return
            }
            guard Routes.allowed(url) else {
                decisionHandler(.cancel)
                if !Routes.belongsToOvateo(url) && (Routes.secure(url) || ["mailto", "tel"].contains(url.scheme)) {
                    model.external = url
                } else {
                    model.issue = "Dieses Ziel steht in der Mitglieder-App nicht zur Verfügung."
                }
                return
            }
            if action.shouldPerformDownload { decisionHandler(.download) }
            else if action.targetFrame == nil {
                decisionHandler(.cancel)
                webView.load(action.request)
            } else { decisionHandler(.allow) }
        }

        func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            let attachment = (response.response as? HTTPURLResponse)?
                .value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true
            decisionHandler(response.isForMainFrame && (attachment || !response.canShowMIMEType) ? .download : .allow)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            model.failure = nil
        }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            model.failure = "Die Seite wurde angehalten. Bitte lade sie erneut."
        }
        private func failed(_ error: Error) {
            let problem = error as NSError
            if problem.code == NSURLErrorCancelled || (problem.domain == "WebKitErrorDomain" && problem.code == 102) { return }
            model.failure = "Überprüfe deine Internetverbindung und lade die Seite erneut."
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }
        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }
        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                      completionHandler: @escaping (URL?) -> Void) {
            guard model.folder == nil else { completionHandler(nil); return }
            let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true,
                                                        attributes: [.protectionKey: FileProtectionType.complete])
                let name = (suggestedFilename as NSString).lastPathComponent
                let file = folder.appendingPathComponent(["", ".", "..", "/"].contains(name) ? "Download" : name)
                downloaded = file
                model.folder = folder
                completionHandler(file)
            } catch { completionHandler(nil); model.issue = "Der Download konnte nicht gespeichert werden." }
        }
        func downloadDidFinish(_ download: WKDownload) {
            if let downloaded { model.download = .init(url: downloaded) }
        }
        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            model.cleanup()
            model.issue = "Der Download ist fehlgeschlagen."
        }
    }
}

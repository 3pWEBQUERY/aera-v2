import SwiftUI
import WebKit

struct OfflineView: View {
    @Environment(Session.self) private var session
    var body: some View {
        List(session.shelf.stored) { item in
            if let url = session.shelf.article(item) {
                NavigationLink {
                    OfflineArticle(url: url).navigationTitle(item.title).navigationBarTitleDisplayMode(.inline)
                } label: {
                    VStack(alignment: .leading) {
                        Text(item.title).font(.headline)
                        Text(item.creator.name).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .swipeActions {
                    Button("Vom Gerät löschen", role: .destructive) { session.shelf.remove(item) }
                }
            }
        }.navigationTitle("Offline lesen")
            .overlay { if session.shelf.stored.isEmpty { ContentUnavailableView("Keine Downloads", systemImage: "arrow.down.circle") } }
    }
}

struct OfflineArticle: UIViewRepresentable {
    let url: URL
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    final class Coordinator: NSObject, WKNavigationDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(action.request.url?.isFileURL == true && action.navigationType == .other ? .allow : .cancel)
        }
    }
}

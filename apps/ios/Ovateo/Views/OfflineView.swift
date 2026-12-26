import SwiftUI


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

struct OfflineContent: Codable {
    struct Paragraph: Codable {
        let kind: String
        let text: String
        let spoiler: Bool
    }
    let title: String
    let author: String
    var paragraphs: [Paragraph]
    var images: [String]
}

struct OfflineArticle: View {
    let url: URL
    @State private var content: OfflineContent?
    @State private var failed = false
    var body: some View {
        ScrollView {
            if let content {
                LazyVStack(alignment: .leading, spacing: 16) {
                    Text(content.author).font(.subheadline).foregroundStyle(.secondary)
                    Text(content.title).font(.largeTitle.bold())
                    ForEach(content.images.indices, id: \.self) { i in
                        if content.images[i] == "bild-\(i).jpg",
                           let image = UIImage(contentsOfFile: url.deletingLastPathComponent().appending(path: content.images[i]).path) {
                            Image(uiImage: image).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 14))
                        }
                    }
                    ForEach(content.paragraphs.indices, id: \.self) { i in
                        let block = content.paragraphs[i]
                        if block.spoiler { DisclosureGroup("Spoiler anzeigen") { Text(block.text) } }
                        else { Text(block.text).font(block.kind == "heading" ? .title2.bold() : .body).lineSpacing(4) }
                    }
                }.textSelection(.enabled).padding(22).frame(maxWidth: 720)
            } else if failed { ContentUnavailableView("Download nicht verfügbar", systemImage: "doc.badge.ellipsis") }
            else { ProgressView() }
        }.task {
            do { content = try JSONDecoder().decode(OfflineContent.self, from: Data(contentsOf: url)) }
            catch { failed = true }
        }
    }
}

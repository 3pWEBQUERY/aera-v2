import SwiftUI

struct ForumWriting {
    var blocks = [WritingBlock]()
    var text = ""
    init(_ rows: [Record] = []) {
        blocks = rows.map { WritingBlock(kind: $0["kind"].string, content: $0["content"], locked: false) }
    }
    var empty: Bool { blocks.isEmpty && text.trimmedMarketText.isEmpty }
    var all: [WritingBlock] {
        guard !text.trimmedMarketText.isEmpty else { return blocks }
        return blocks + [WritingBlock(content: Record(["text": text]), locked: false)]
    }
    var plain: String { all.map(\.text).joined(separator: "\n") }
    func payload(maximum: Int = 20000) throws -> [[String: Any]] {
        let values = all
        guard values.count <= 200, plain.utf16.count <= maximum else {
            throw EditFailure("Kürze den Text oder entferne Abschnitte.")
        }
        return try values.map { block in
            guard !block.text.trimmedMarketText.isEmpty,
                ["paragraph", "quote", "heading", "list", "code"].contains(block.kind),
                block.content["styles"].array.count <= 2000
            else {
                throw EditFailure("Prüfe die leeren Abschnitte und die Formatierung.")
            }
            return ["kind": block.kind, "content": block.content.raw]
        }
    }
    static func mention(_ row: Record) -> Record? {
        let id = row["user_id"].string
        guard UUID(uuidString: id) != nil, !row.name.isEmpty else { return nil }
        let text = "@" + row.name
        return Record([
            "text": text, "styles": [["type": "mention", "user_id": id, "from": 0, "to": text.utf16.count]],
        ])
    }
}

struct ForumPeople: View {
    let forum: String
    let pick: (Record) -> Void
    @State private var query = ""
    @State private var data = MemberResource()
    @Environment(Session.self) private var session
    private var path: String {
        Routes.query("/forums/" + forum.segment + "/members", [("query", String(query.prefix(80)))])
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TextField("Person suchen", text: $query).textFieldStyle(.roundedBorder)
            if let issue = data.problem { Retry(error: issue) { await data.fetch(path, session.api) } }
            if data.loading { ProgressView().controlSize(.small) }
            if data.rows.isEmpty && !data.loading { Text("Keine Treffer").foregroundStyle(.secondary) }
            Records(data.rows.filter { ForumWriting.mention($0) != nil }) { person in
                Button {
                    pick(person)
                } label: {
                    Label(person.name, systemImage: "at").frame(maxWidth: .infinity, alignment: .leading).contentShape(
                        Rectangle())
                }
                .buttonStyle(.plain)
            }
        }.padding().frame(width: 275).task(id: path) {
            try? await Task.sleep(for: .milliseconds(240))
            if !Task.isCancelled { await data.fetch(path, session.api) }
        }
    }
}

struct ForumFields: View {
    let forum: String
    @Binding var writing: ForumWriting
    var compact = false
    var prompt = "Inhalt"
    @State private var editing: WritingBlock?
    @State private var quick = false
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            ForEach(writing.blocks) { part in
                HStack(alignment: .top) {
                    Group {
                        if part.kind == "code" {
                            Text(part.text).font(.body.monospaced()).textSelection(.enabled)
                        } else {
                            StyledBlock(kind: part.kind, content: part.content)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    if let i = writing.blocks.firstIndex(where: { $0.id == part.id }) {
                        Group {
                            Button("Bearbeiten", systemImage: "pencil") {
                                quick = false
                                editing = part
                            }
                            Button("Nach oben", systemImage: "arrow.up") { writing.blocks.swapAt(i, i - 1) }.disabled(
                                i == 0)
                            Button("Nach unten", systemImage: "arrow.down") { writing.blocks.swapAt(i, i + 1) }
                                .disabled(i + 1 == writing.blocks.count)
                            Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                                writing.blocks.remove(at: i)
                            }
                        }.labelStyle(.iconOnly).buttonStyle(.borderless)
                    }
                }
            }
            HStack(alignment: .bottom) {
                TextField(LocalizedStringKey(prompt), text: $writing.text, axis: .vertical)
                    .textFieldStyle(.roundedBorder).lineLimit(compact ? 1...5 : 2...12)
                Button("Formatieren", systemImage: "textformat") {
                    quick = true
                    editing = WritingBlock(content: Record(["text": writing.text]), locked: false)
                }.disabled(writing.blocks.count >= 200).labelStyle(.iconOnly).help(
                    "Formatieren, zitieren oder eine Person erwähnen")
            }
        }.sheet(item: $editing) { part in
            BlockWriter(part, restricted: false, forum: forum) { item in
                if quick {
                    writing.blocks.append(item)
                    writing.text = ""
                } else if let i = writing.blocks.firstIndex(where: { $0.id == item.id }) {
                    writing.blocks[i] = item
                }
            }
        }
    }
}

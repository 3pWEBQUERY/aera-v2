import SwiftUI

enum LinkPageBlocks {
    static let names = [
        "header": "Seitenkopf", "link": "Link", "spotlight": "Empfehlung", "folder": "Ordner",
        "quotes": "Zitate", "compare": "Bildvergleich", "heading": "Überschrift", "text": "Text",
        "socials": "Soziale Profile", "embed": "Medien", "pictures": "Bilder", "follow": "Folgen",
        "offers": "Angebote", "posts": "Beiträge", "dates": "Termine", "faq": "Fragen und Antworten",
        "countdown": "Countdown", "code": "Gutscheincode", "contact": "Kontaktkarte",
        "form": "Kontaktformular", "booking": "Terminbuchung",
    ]

    static func canAdd(_ kind: String, to sections: StudioField) -> Bool {
        guard sections.children.count < LinkImport.maxBlocks,
            sections.schema["item"]["choices"].array.contains(where: { $0["kind"].string == kind }) else { return false }
        if LinkImport.uniqueKinds.contains(kind), sections.children.contains(where: { $0.text == kind }) { return false }
        return kind == "header" || sections.children.first?.text == "header"
    }

    @discardableResult static func insert(_ kind: String, in sections: StudioField) -> StudioField? {
        guard canAdd(kind, to: sections) else { return nil }
        let field = StudioField(sections.schema["item"], Record([
            "kind": kind, "id": UUID().uuidString.lowercased(), "is_visible": true, "content": [String: Any](),
        ]), path: sections.path, key: sections.key)
        field.parent = sections
        sections.children.insert(field, at: kind == "header" ? 0 : sections.children.count)
        sections.edited = true
        sections.enabled = true
        return field
    }

    @discardableResult static func duplicate(_ source: StudioField, in sections: StudioField) -> StudioField? {
        guard let index = sections.children.firstIndex(where: { $0 === source }), index > 0,
              canAdd(source.text, to: sections) else { return nil }
        // Clone editor state as well as saved values, even while a URL or date is incomplete.
        func clone(_ old: StudioField) -> StudioField {
            let item = StudioField(old.schema, old.original, path: old.path, key: old.key)
            item.text = old.text
            item.flag = old.flag
            item.date = old.date
            item.edited = old.edited
            item.enabled = old.enabled
            item.children = old.children.map(clone)
            for child in item.children { child.parent = item }
            return item
        }
        let item = clone(source)
        item.child("id")?.text = UUID().uuidString.lowercased()
        item.child("id")?.edited = true
        item.parent = sections
        sections.children.insert(item, at: index + 1)
        sections.edited = true
        return item
    }

    @discardableResult static func move(_ source: UUID, to target: UUID, in sections: StudioField) -> Bool {
        guard source != target, let from = sections.children.firstIndex(where: { $0.id == source }),
              let to = sections.children.firstIndex(where: { $0.id == target }), min(from, to) > 0 else { return false }
        let item = sections.children.remove(at: from)
        sections.children.insert(item, at: to)
        sections.edited = true
        return true
    }

    static func validate(_ sections: StudioField) throws {
        guard sections.children.first?.text == "header", sections.children.count <= LinkImport.maxBlocks,
            LinkImport.uniqueKinds.allSatisfy({ kind in sections.children.filter { $0.text == kind }.count <= 1 })
        else { throw EditFailure("Der Seitenkopf muss ganz oben stehen. Prüfe die Reihenfolge der Bausteine.") }
    }
}

struct LinkBlockList: View {
    let sections: StudioField
    @State private var expanded: UUID?
    @State private var deleting: UUID?
    @State private var target: UUID?
    var body: some View {
        Section {
            ForEach(sections.children) { row in
                VStack(alignment: .leading, spacing: 10) {
                    rowHeader(row)
                    if row.id == expanded, let content = row.child("content") {
                        ForEach(content.children.filter { !$0.automatic }) { field in
                            StudioControl(field: field)
                        }
                    }
                }
                .padding(.vertical, 4)
                .background(target == row.id ? Color.accentColor.opacity(0.12) : Color.clear)
                .dropDestination(for: String.self) { values, _ in
                    guard let source = values.first.flatMap(UUID.init(uuidString:)) else { return false }
                    return LinkPageBlocks.move(source, to: row.id, in: sections)
                } isTargeted: { value in
                    if value && row.text != "header" { target = row.id }
                    else if target == row.id { target = nil }
                }
            }
            Menu("Baustein hinzufügen", systemImage: "plus.circle") {
                ForEach(sections.schema["item"]["choices"].array.map { $0["kind"].string }, id: \.self) { kind in
                    Button(LocalizedStringKey(LinkPageBlocks.names[kind] ?? kind)) {
                        expanded = LinkPageBlocks.insert(kind, in: sections)?.id
                    }.disabled(!LinkPageBlocks.canAdd(kind, to: sections))
                }
            }.disabled(sections.children.count >= LinkImport.maxBlocks)
        } header: {
            Text("Bausteine")
        } footer: {
            Text("Ziehe die Bausteine am Griff in die gewünschte Reihenfolge. Der Seitenkopf bleibt oben.")
        }
        .confirmationDialog("Baustein aus dem Entwurf entfernen?", isPresented: Binding(
            get: { deleting != nil }, set: { if !$0 { deleting = nil } }
        ), titleVisibility: .visible, presenting: deleting) { id in
            Button("Entfernen", role: .destructive) {
                sections.children.removeAll { $0.id == id && $0.text != "header" }
                sections.edited = true
            }
            Button("Abbrechen", role: .cancel) {}
        }
    }

    private func rowHeader(_ row: StudioField) -> some View {
        let index = sections.children.firstIndex { $0.id == row.id } ?? 0
        let content = row.child("content")
        let detail = content?.child("title")?.text.nonempty ?? content?.child("name")?.text.nonempty
            ?? content?.child("text")?.text.nonempty ?? content?.child("url")?.text.nonempty
        return HStack(spacing: 12) {
            if index > 0 {
                Image(systemName: "line.3.horizontal").foregroundStyle(.secondary).draggable(row.id.uuidString)
                    .accessibilityLabel("Verschieben")
            }
            if row.text == "header" {
                Label("Seitenkopf", systemImage: "person.crop.circle").labelStyle(.titleAndIcon).fontWeight(.medium)
            } else {
                Button {
                    expanded = expanded == row.id ? nil : row.id
                } label: {
                    HStack {
                        Image(systemName: expanded == row.id ? "chevron.down" : "chevron.right").frame(width: 12)
                        VStack(alignment: .leading) {
                            Text(LocalizedStringKey(LinkPageBlocks.names[row.text] ?? row.text)).fontWeight(.medium)
                            if let detail { Text(verbatim: detail).lineLimit(1).font(.caption).foregroundStyle(.secondary) }
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
            Spacer(minLength: 0)
            if let visible = row.child("is_visible") {
                Button(visible.flag ? "Ausblenden" : "Einblenden", systemImage: visible.flag ? "eye" : "eye.slash") {
                    visible.flag.toggle()
                    visible.edited = true
                }.help(visible.flag ? "Ausblenden" : "Einblenden")
            }
            if index > 0 {
                Button("Nach oben", systemImage: "arrow.up") {
                    if index > 1 { LinkPageBlocks.move(row.id, to: sections.children[index - 1].id, in: sections) }
                }.disabled(index == 1)
                Button("Nach unten", systemImage: "arrow.down") {
                    if index + 1 < sections.children.count {
                        LinkPageBlocks.move(row.id, to: sections.children[index + 1].id, in: sections)
                    }
                }.disabled(index + 1 == sections.children.count)
                Button("Duplizieren", systemImage: "plus.square.on.square") {
                    expanded = LinkPageBlocks.duplicate(row, in: sections)?.id
                }.disabled(!LinkPageBlocks.canAdd(row.text, to: sections)).help("Duplizieren")
                Button("Entfernen", systemImage: "trash", role: .destructive) { deleting = row.id }
            }
        }.labelStyle(.iconOnly).buttonStyle(.borderless)
    }
}

import SwiftUI

struct LinkImportTools: View {
    let sections: StudioField
    @State private var showing = false
    @State private var batch: LinkImport.Batch?
    var body: some View {
        Section("Link-Seite") {
            HStack {
                Button("Links importieren", systemImage: "square.and.arrow.down.on.square") { showing = true }
                if let batch {
                    Button("Import zurücknehmen", systemImage: "arrow.uturn.backward") {
                        batch.undo(in: sections)
                        self.batch = nil
                    }
                }
            }
        }.sheet(isPresented: $showing) {
            LinkImportView(sections: sections) { batch = $0 }
        }
    }
}

private struct LinkImportView: View {
    let sections: StudioField
    let complete: (LinkImport.Batch) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var input = ""
    @State private var preview: [LinkImport.Found] = []
    @State private var selected = Set<String>()
    @State private var issue: String?
    @State private var scanned = false
    @State private var known = Set<String>()
    private var choices: [LinkImport.Found] { preview.filter { selected.contains($0.id) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Links importieren").font(.title2.bold())
                Spacer()
                Button("Aus Zwischenablage", systemImage: "doc.on.clipboard", action: paste)
            }
            Text("Kopiere deine bisherige Link-Seite oder füge pro Zeile eine Adresse mit optionalem Titel ein.")
                .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            TextEditor(text: $input).font(.body.monospaced()).scrollContentBackground(.hidden)
                .padding(8).background(.background, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(.quaternary))
                .frame(height: 96).accessibilityLabel("Adressen und Titel")
            HStack {
                Button("Text prüfen") { scan(LinkImport.text(input)) }
                    .disabled(input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Spacer()
                if !preview.isEmpty {
                    Button("Alle auswählen") { selected = Set(preview.map(\.id)).subtracting(known) }
                    Button("Keine auswählen") { selected.removeAll() }
                }
            }
            if preview.isEmpty {
                ContentUnavailableView(scanned ? "Keine gültigen Links gefunden" : "Vorschau", systemImage: "link")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                List($preview) { $item in
                    let id = item.id
                    let duplicate = known.contains(id)
                    HStack(spacing: 12) {
                        Toggle("Übernehmen", isOn: Binding(
                            get: { selected.contains(id) },
                            set: { if $0 { selected.insert(id) } else { selected.remove(id) } }
                        )).labelsHidden().toggleStyle(.checkbox).accessibilityLabel(item.title)
                        VStack(alignment: .leading, spacing: 4) {
                            if item.network != nil {
                                Label(item.title, systemImage: "person.crop.circle").fontWeight(.medium)
                            } else {
                                TextField("Titel", text: $item.title).textFieldStyle(.plain).fontWeight(.medium)
                            }
                            Text(verbatim: item.url).font(.caption).lineLimit(1).truncationMode(.middle)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        if duplicate { Text("Bereits vorhanden").font(.caption) }
                    }.padding(.vertical, 4).disabled(duplicate)
                }.listStyle(.inset(alternatesRowBackgrounds: true)).clipShape(RoundedRectangle(cornerRadius: 8))
            }
            Divider()
            HStack {
                Text("\(selected.count) ausgewählt").foregroundStyle(.secondary)
                Spacer()
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("In den Entwurf übernehmen") {
                    do {
                        complete(try LinkImport.append(choices, to: sections))
                        dismiss()
                    } catch { issue = error.localizedDescription }
                }.buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction).disabled(selected.isEmpty)
            }
        }.padding(22).frame(minWidth: 570, idealWidth: 650, minHeight: 525, idealHeight: 640)
            .problem($issue)
    }

    private func scan(_ items: [LinkImport.Found]) {
        known = LinkImport.present(sections)
        preview = items
        selected = Set(items.map(\.id)).subtracting(known)
        scanned = true
    }

    private func paste() {
        let board = NSPasteboard.general
        let items = board.data(forType: .html).map(LinkImport.html) ?? []
        input = board.string(forType: .string) ?? ""
        scan(items.isEmpty ? LinkImport.text(input) : items)
    }
}

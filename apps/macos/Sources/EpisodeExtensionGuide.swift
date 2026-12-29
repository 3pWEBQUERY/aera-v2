import SwiftUI

struct EpisodeExtensionScopes: View {
    let row: Record
    private static let scopes = [
        "profile": "Profil", "episodes": "Folgen", "activity": "Aktivitäten", "sponsoring": "Sponsoring",
    ]
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                ForEach(row["scopes"].array, id: \.string) { right in
                    Text(LocalizedStringKey(Self.scopes[right.string] ?? right.string))
                }
            }.font(.caption.bold())
            if let date = row["last_used_at"].string.apiDate {
                HStack {
                    Text("Letzter Zugriff")
                    Text(date, format: .dateTime.day().month().year().hour().minute())
                }
            } else {
                Text("Noch nicht verwendet")
            }
        }.font(.caption).foregroundStyle(.secondary)
    }
}

enum EpisodeExtension: String, CaseIterable {
    case live = "ovateo-live"
    case check = "ovateo-check"
    var filename: String { rawValue + ".mjs" }
    var title: String { self == .live ? "Live-Titel für OBS" : "Bestehenden Zugang prüfen" }
    @MainActor func save() throws {
        guard let file = Bundle.main.url(forResource: rawValue, withExtension: "mjs") else { throw APIError.unexpected }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = filename
        guard panel.runModal() == .OK, let destination = panel.url else { return }
        try Data(contentsOf: file).write(to: destination, options: .atomic)
    }
}

struct EpisodeExtensionGuide: View {
    var body: some View {
        DisclosureGroup("Erweiterungen") {
            VStack(alignment: .leading, spacing: 16) {
                NavigationLink("Community in OBS") { LiveDirector() }
                Text(
                    "Du brauchst Node.js 22 oder neuer. Setze OVATEO_KEY als Umgebungsvariable und führe den Befehl im Download-Ordner aus."
                )
                ForEach(EpisodeExtension.allCases, id: \.rawValue) { tool in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(LocalizedStringKey(tool.title)).font(.headline)
                        if tool == .live {
                            Text(
                                "Der Live-Titel wird als Textdatei für OBS gespeichert und nach der Sendung geleert. Benötigt Leserechte für Folgen."
                            )
                        } else {
                            Text("Zeigt die aktiven Rechte an. Der Schlüssel bleibt verborgen.")
                        }
                        Text(verbatim: "node " + tool.filename).font(.system(.body, design: .monospaced)).textSelection(
                            .enabled)
                        ActionButton("Herunterladen", system: "arrow.down.circle") { try tool.save() }
                    }
                }
                Text("Daten abrufen").font(.headline)
                Text(verbatim: "curl -H \"Authorization: Bearer $OVATEO_KEY\" " + ExtensionProbe.endpoint)
                    .font(.system(.body, design: .monospaced)).textSelection(.enabled)
            }.padding(.vertical, 12)
        }
    }
}

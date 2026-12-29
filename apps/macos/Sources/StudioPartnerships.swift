import SwiftUI
import UniformTypeIdentifiers

enum SponsorBriefTransfer {
    static func validTicket(_ value: String?) -> Bool {
        guard let value, value.utf8.count == 36, value == value.lowercased() else { return false }
        return UUID(uuidString: value) != nil
    }
    // The browser ticket is only a reference to a private cookie and never authorizes a read.
    // Parse the text the owner explicitly selects instead. Preserve paragraphs in free-form answers.
    static func read(_ source: String) throws -> SponsorBrief {
        guard source.utf8.count <= 64_000, !source.contains("\0") else { throw APIError.rejected }
        let text = source.replacingOccurrences(of: "\r\n", with: "\n").trimmedMarketText
        var pieces = text.components(separatedBy: "\n\n")
        let title = pieces.removeFirst()
        let english = ["Brand or product", "Campaign goal", "Audience", "Formats and deliverables",
                       "Timing", "Budget and currency", "Usage rights and approval"]
        var titles = ["Kampagnenbriefing", "Campaign brief"]
        var headers = [String: Int]()
        for language in MacLanguage.options.map(\.0) {
            titles.append(MacLanguage.text("Kampagnenbriefing", language))
            for (index, label) in (SponsorBrief.labels + ["Branche"]).enumerated() {
                headers[MacLanguage.text(label, language)] = index
            }
        }
        for (index, label) in (english + ["Category for suggestions"]).enumerated() { headers[label] = index }
        headers["Branche für Vorschläge"] = 7
        guard titles.contains(title) else { throw APIError.rejected }
        var current = -1
        var values = [Int: String]()
        for piece in pieces {
            let rows = piece.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false)
            if rows.count == 2, let index = headers[String(rows[0])] {
                guard index > current else { throw APIError.rejected }
                current = index
                values[current] = String(rows[1])
            } else {
                guard current >= 0 else { throw APIError.rejected }
                values[current, default: ""] += "\n\n" + piece
            }
        }
        var draft = SponsorBrief()
        for index in draft.values.indices { draft.values[index] = values[index]?.trimmedMarketText ?? "" }
        if let category = values[7]?.trimmedMarketText.nonempty {
            let extra = ["Text": "writing", "Wissen": "education"]
            let found = Market.fields.first { field in
                field.0 == category.lowercased() || MacLanguage.options.contains { MacLanguage.text(field.1, $0.0) == category }
            }
            guard let field = extra[category] ?? found?.0 else { throw APIError.rejected }
            draft.field = field
        }
        guard draft.valid, !draft.empty else { throw APIError.rejected }
        return draft
    }
}

struct ImportedSponsorBrief: View {
    @Environment(Session.self) private var session
    @State private var imported: SponsorDocument?
    @State private var reading = false
    @State private var targeted = false
    @State private var issue = false
    var body: some View {
        List {
            Section("Briefing importieren") {
                Text("Wähle eine Ovateo-Datei oder ein Textbriefing aus oder ziehe die Datei hierher.")
                    .foregroundStyle(targeted ? Color.accentColor : Color.secondary)
                Button("Datei auswählen …", systemImage: "doc") {
                    let panel = NSOpenPanel()
                    panel.allowedContentTypes = [SponsorDocument.fileType, .plainText]
                    panel.allowsMultipleSelection = false
                    guard panel.runModal() == .OK, let url = panel.url else { return }
                    load(url)
                }.disabled(reading)
                Button("Briefing einfügen", systemImage: "doc.on.clipboard") {
                    let source = NSPasteboard.general.string(forType: .string) ?? ""
                    imported = try? .brief(SponsorBriefTransfer.read(source))
                    issue = imported == nil
                }.disabled(reading)
                if reading { ProgressView() }
                if issue { Text("Das ist kein gültiges Ovateo-Briefing.").foregroundStyle(.red) }
            }
            if let imported {
                switch imported {
                case .brief(let brief):
                    Section {
                        Text(brief.text(language: session.member?.locale ?? "de")).textSelection(.enabled)
                        NavigationLink("Entwurf prüfen") { SponsorBriefEditor(initialDraft: brief) }
                    }
                case .campaign(let listing): SponsorCampaignPreview(listing: listing)
                }
            }
            if !session.sponsorBrief.empty {
                NavigationLink("Gespeicherten Entwurf öffnen") { SponsorBriefEditor() }
            }
            if session.member == nil { SponsorCampaignButton() }
            else { NavigationLink("Neue Kampagne") { NewSponsorCampaign() } }
        }.navigationTitle("Kampagnenbriefing")
            .dropDestination(for: URL.self) { urls, _ in
                guard !reading, urls.count == 1, let url = urls.first, url.isFileURL else { return false }
                load(url)
                return true
            } isTargeted: { targeted = $0 }
    }

    private func load(_ url: URL) {
        reading = true
        issue = false
        imported = nil
        Task {
            defer { reading = false }
            imported = try? await SponsorDocument.load(url)
            issue = imported == nil
        }
    }
}

struct CreatorShareDraft {
    static let scopes = ["page", "post", "product", "course"]
    static let kinds = ["memberships", "posts", "products", "contact", "tips"]
    var recipient = ""
    var scope = "post"
    var target = ""
    var percent = ""
    var role = ""
    var kinds = Set<String>()
    var path: String? {
        ["post": "/posts?limit=50", "product": "/products?limit=100", "course": "/courses?limit=100"][scope]
    }
    static func net(_ row: Record) -> String {
        Market.money(row["amount_minor"].number - row["returned_minor"].number, row["currency"].string)
    }
    func body() throws -> [String: Any] {
        guard recipient.marketLength(1, 254), role.marketLength(0, 40),
              let points = Market.minor(percent), (100...9000).contains(points),
              Self.scopes.contains(scope) else { throw APIError.rejected }
        var fields: [String: Any] = ["to": recipient.trimmedMarketText, "scope": scope, "share_bps": points]
        if let label = role.trimmedMarketText.nonempty { fields["role"] = label }
        if scope == "page" {
            guard !kinds.isEmpty, kinds.isSubset(of: Set(Self.kinds)) else { throw APIError.rejected }
            fields["kinds"] = Self.kinds.filter { kinds.contains($0) }
        } else {
            guard UUID(uuidString: target) != nil else { throw APIError.rejected }
            fields[scope + "_id"] = target
        }
        return fields
    }
}

struct CreatorRevenueShares: View {
    @Environment(Session.self) private var session
    @State private var adding = false
    var body: some View {
        MemberList("/splits") { _, rows, reload in
            if DeskScope(session.member).secondFactor {
                Button("Umsatz teilen", systemImage: "plus") { adding = true }
                    .sheet(isPresented: $adding) { CreatorShareEditor(changed: reload) }
            } else { Label("Zweiter Faktor erforderlich", systemImage: "lock") }
            Records(rows, empty: "Keine Beteiligungen") { row in
                let name = row["partner"].name.nonempty ?? row["email"].string
                let target = row["target"].name.nonempty ?? row["kinds"].array.map { DeskText.label($0.string) }.joined(separator: " · ")
                Section {
                    MemberRow(title: name, subtitle: target, detail: Market.input(row["share_bps"].number) + " %")
                    LabeledContent("Status", value: row.status)
                    if let role = row["role"].string.nonempty { LabeledContent("Rolle", value: role) }
                    if let date = row["accepted_at"].date.nonempty { LabeledContent("Angenommen", value: date) }
                    if let date = row["expires_at"].date.nonempty { LabeledContent("Gültig bis", value: date) }
                    if ["active", "invited", "expired"].contains(row["status"].string) {
                        ActionButton(row["status"].string == "active" ? "Beenden" : "Zurückziehen",
                                     confirm: "Umsatzteilung beenden oder Einladung zurückziehen?", destructive: true) {
                            _ = try await session.api.record("/splits/" + row.id.segment, .delete)
                            await reload()
                        }
                    }
                }
            }
        }.navigationTitle("Umsatzteilung")
    }
}

private struct CreatorShareEditor: View {
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var draft = CreatorShareDraft()
    @State private var targets = MemberResource()
    @State private var saving = false
    var body: some View {
        Form {
            TextField("E-Mail oder Creator-Seite", text: $draft.recipient).privacySensitive()
            Picker("Geltungsbereich", selection: $draft.scope) {
                ForEach(CreatorShareDraft.scopes, id: \.self) { Text(DeskText.label($0)).tag($0) }
            }
            if let path = draft.path {
                if targets.loading { ProgressView() }
                if let issue = targets.problem { Retry(error: issue) { await targets.fetch(path, session.api) } }
                Picker("Inhalt", selection: $draft.target) {
                    Text("Bitte wählen").tag("")
                    ForEach(targets.rows.filter { $0["status"].string != "archived" }, id: \.id) { item in
                        Text(item.name.nonempty ?? item.id).tag(item.id)
                    }
                }
                if targets.cursor != nil { Button("Mehr laden") { Task { await targets.fetch(path, session.api, more: true) } } }
            } else {
                ForEach(CreatorShareDraft.kinds, id: \.self) { kind in
                    Toggle(DeskText.label(kind), isOn: Binding(
                        get: { draft.kinds.contains(kind) },
                        set: { if $0 { draft.kinds.insert(kind) } else { draft.kinds.remove(kind) } }
                    ))
                }
            }
            TextField("Umsatzanteil (1–90 %)", text: $draft.percent)
            TextField("Rolle", text: $draft.role)
            HStack {
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                ActionButton("Umsatz teilen", confirm: "Vereinbarung zur Umsatzteilung anbieten?") {
                    guard DeskScope(session.member).isOwner, DeskScope(session.member).secondFactor else { throw APIError.rejected }
                    saving = true
                    defer { saving = false }
                    _ = try await session.api.record("/splits", .post, draft.body())
                    await changed()
                    dismiss()
                }.disabled((try? draft.body()) == nil)
            }
        }.formStyle(.grouped).frame(width: 520, height: 460).disabled(saving).interactiveDismissDisabled(saving)
            .task(id: draft.scope) {
                draft.target = ""
                if let path = draft.path { await targets.fetch(path, session.api) }
            }
    }
}

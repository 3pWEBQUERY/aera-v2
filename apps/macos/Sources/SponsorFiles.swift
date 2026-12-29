import Darwin
import SwiftUI
import UniformTypeIdentifiers

// Documents contain only editable values. No cookies, IDs, revisions, links back to the account or publishing actions.
enum SponsorDocument: Equatable {
    case brief(SponsorBrief)
    case campaign(MarketListing)

    static let fileType = UTType(exportedAs: "com.ovateo.sponsoring-brief", conformingTo: .json)
    private static let fields = ["brand", "goal", "audience", "deliverables", "timing", "budget", "rights"]
    private static let campaignKeys: Set<String> = [
        "brand", "title", "field", "brief", "deliverables", "rights", "budget", "currency", "deadline",
        "months", "exclusive", "destination"
    ]

    func encoded() throws -> Data {
        let object: [String: Any]
        switch self {
        case .brief(let brief):
            guard brief.values.count == Self.fields.count, brief.valid, !brief.empty else { throw APIError.rejected }
            var data = Dictionary(uniqueKeysWithValues: zip(Self.fields, brief.values))
            data["field"] = brief.field
            object = ["format": "ovateo-brief/1", "data": data]
        case .campaign(let campaign):
            guard Self.canTransfer(campaign) else { throw APIError.rejected }
            let data = try JSONSerialization.jsonObject(with: JSONEncoder().encode(campaign))
            object = ["format": "ovateo-campaign/1", "data": data]
        }
        let bytes = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
        guard bytes.count <= 64_000 else { throw APIError.rejected }
        return bytes
    }

    static func decode(_ bytes: Data) throws -> SponsorDocument {
        guard bytes.count <= 64_000,
              let envelope = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              envelope.count == 2, let data = envelope["data"] as? [String: Any],
              let format = envelope["format"] as? String else { throw APIError.rejected }
        switch format {
        case "ovateo-brief/1":
            guard let values = data as? [String: String], Set(values.keys) == Set(fields + ["field"]) else {
                throw APIError.rejected
            }
            let brief = SponsorBrief(values: fields.map { values[$0] ?? "" }, field: values["field"] ?? "")
            guard brief.valid, !brief.empty else { throw APIError.rejected }
            return .brief(brief)
        case "ovateo-campaign/1":
            guard Set(data.keys).isSubset(of: campaignKeys) else { throw APIError.rejected }
            let values = try JSONSerialization.data(withJSONObject: data)
            let campaign = try JSONDecoder().decode(MarketListing.self, from: values)
            guard canTransfer(campaign) else { throw APIError.rejected }
            return .campaign(campaign)
        default: throw APIError.rejected
        }
    }

    // Incomplete drafts may be restored for editing. The normal stricter listing rules still apply when saving.
    private static func canTransfer(_ item: MarketListing) -> Bool {
        let values = [item.brand, item.title, item.brief, item.deliverables, item.rights]
        guard values.contains(where: { !$0.trimmedMarketText.isEmpty }),
              zip(values, [80, 100, 1600, 650, 450]).allSatisfy({ !$0.0.contains("\0") && $0.0.utf16.count <= $0.1 }),
              item.field.isEmpty || Market.fields.contains(where: { $0.0 == item.field }),
              Market.currencies.contains(item.currency), (0...99_999_999).contains(item.budget),
              (1...12).contains(item.duration),
              item.destination == nil || item.destinationURL != nil else { return false }
        if item.deadline.isEmpty { return true }
        guard item.deadline.utf8.count == 10, let date = Market.date(item.deadline) else { return false }
        return Market.day(date) == item.deadline
    }

    nonisolated static func read(_ url: URL) throws -> Data {
        guard url.isFileURL, (url.host ?? "").isEmpty || url.host == "localhost",
              ["txt", "ovateobrief"].contains(url.pathExtension.lowercased()) else { throw CocoaError(.fileReadCorruptFile) }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let descriptor = Darwin.open(url.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard descriptor >= 0 else { throw CocoaError(.fileReadCorruptFile) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(descriptor, &info) == 0, (info.st_mode & S_IFMT) == S_IFREG,
              (1...64_000).contains(info.st_size),
              let data = try handle.read(upToCount: 64_001), data.count == info.st_size else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return data
    }

    func write(to url: URL) throws {
        guard url.isFileURL, url.pathExtension.lowercased() == "ovateobrief" else { throw APIError.rejected }
        let bytes = try encoded()
        // Stage the entire file privately so no readable intermediate file exists in a shared folder.
        let manager = FileManager.default
        let folder = try manager.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: url, create: true)
        defer { try? manager.removeItem(at: folder) }
        let temp = folder.appendingPathComponent("Ovateo.ovateobrief")
        guard manager.createFile(atPath: temp.path, contents: bytes, attributes: [.posixPermissions: 0o600]) else {
            throw APIError.rejected
        }
        if manager.fileExists(atPath: url.path) {
            let info = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            guard info.isRegularFile == true, info.isSymbolicLink == false else { throw APIError.rejected }
            _ = try manager.replaceItemAt(url, withItemAt: temp, options: .usingNewMetadataOnly)
        } else {
            try manager.moveItem(at: temp, to: url)
        }
    }

    static func load(_ url: URL) async throws -> SponsorDocument {
        let data = try await Task.detached(priority: .userInitiated) { try read(url) }.value
        if url.pathExtension.lowercased() == "txt", let text = String(data: data, encoding: .utf8) {
            return .brief(try SponsorBriefTransfer.read(text))
        }
        return try decode(data)
    }
}

struct SponsorFileExport: View {
    let document: SponsorDocument
    @Environment(\.locale) private var locale
    @State private var failed = false

    var body: some View {
        Button("Als Ovateo-Datei sichern …", systemImage: "square.and.arrow.down") {
            let panel = NSSavePanel()
            panel.allowedContentTypes = [SponsorDocument.fileType]
            panel.nameFieldStringValue = "Ovateo.ovateobrief"
            panel.message = MacLanguage.text(
                "Diese Datei enthält deinen privaten Entwurf im Klartext. Wähle einen geschützten Speicherort.",
                locale.language.languageCode?.identifier ?? "de")
            guard panel.runModal() == .OK, let url = panel.url else { return }
            do {
                try document.write(to: url)
            } catch { failed = true }
        }
        .disabled((try? document.encoded()) == nil)
        .alert("Der Entwurf konnte nicht gespeichert werden.", isPresented: $failed) {
            Button("OK") {}
        }
    }
}

@MainActor @Observable
final class SponsorFileInbox {
    struct Preview: Identifiable {
        let id = UUID()
        let document: SponsorDocument?
        var editable: Bool {
            if case .brief? = document { return true }
            return false
        }
    }
    static let shared = SponsorFileInbox()
    var preview: Preview?
    private var reading = false
    func open(_ url: URL) {
        guard url.isFileURL, url.pathExtension.lowercased() == "ovateobrief", preview == nil, !reading else { return }
        reading = true
        Task {
            defer { reading = false }
            preview = Preview(document: try? await SponsorDocument.load(url))
        }
    }
}

extension View {
    func sponsorFileInbox() -> some View {
        modifier(SponsorFilePresentation())
    }
}

private struct SponsorFilePresentation: ViewModifier {
    @Bindable private var inbox = SponsorFileInbox.shared
    @Environment(Session.self) private var session

    func body(content: Content) -> some View {
        content.sheet(item: $inbox.preview) { item in
            NavigationStack {
                Group {
                    if let document = item.document {
                        switch document {
                        case .brief(let draft):
                            SponsorBriefEditor(initialDraft: draft, onHandoff: { inbox.preview = nil })
                        case .campaign(let listing):
                            Form {
                                SponsorCampaignPreview(listing: listing, onHandoff: { inbox.preview = nil })
                            }.formStyle(.grouped).navigationTitle("Entwurf prüfen")
                        }
                    } else {
                        ContentUnavailableView("Das ist kein gültiges Ovateo-Briefing.", systemImage: "doc.badge.ellipsis")
                    }
                }
                .toolbar {
                    if !item.editable {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Schließen") { inbox.preview = nil }
                        }
                    }
                }
            }.frame(minWidth: 640, idealWidth: 720, minHeight: 460, idealHeight: 608)
        }
        .onChange(of: session.member?.id) { previous, _ in
            if previous != nil { inbox.preview = nil }
        }
    }
}

struct SponsorCampaignPreview: View {
    let listing: MarketListing
    var onHandoff: (() -> Void)?
    var body: some View {
        Section("Entwurf prüfen") {
            LabeledContent("Marke", value: listing.brand)
            LabeledContent("Kampagnentitel", value: listing.title)
            LabeledContent("Branche") { Text(LocalizedStringKey(Market.field(listing.field))) }
            LabeledContent("Briefing", value: listing.brief)
            LabeledContent("Leistungen", value: listing.deliverables)
            LabeledContent("Nutzungsrechte", value: listing.rights)
            LabeledContent("Gesamtbudget", value: Market.money(listing.budget, listing.currency))
            LabeledContent("Bewerbung bis", value: listing.deadline)
            if !listing.validDeadline {
                Text("Prüfe die Bewerbungsfrist im Formular.").foregroundStyle(.orange)
            }
            LabeledContent("Laufzeit", value: listing.durationText)
            if listing.exclusive == true { Label("Branchenexklusivität", systemImage: "checkmark") }
            if let url = listing.destination { LabeledContent("Werbelink", value: url) }
        }
        Section {
            SponsorCampaignButton(imported: listing, onHandoff: onHandoff)
        } footer: {
            Text("Du erstellst eine neue Kopie. Die ursprüngliche Kampagne bleibt unverändert.")
        }
    }
}

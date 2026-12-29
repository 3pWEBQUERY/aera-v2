import SwiftUI
import UniformTypeIdentifiers

/// Common header and save behaviour for modal editors in the studio.
struct OfferEditor<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    @State private var saving = false
    @State private var issue: String?
    var title: LocalizedStringKey
    var enabled = true
    var uploading = false
    var save: () async throws -> Void
    @ViewBuilder var content: () -> Content
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Text(title).font(.headline)
                Spacer()
                if saving { ProgressView().controlSize(.small) }
                Button("Speichern") {
                    guard !saving, enabled, !uploading else { return }
                    saving = true
                    Task {
                        defer { saving = false }
                        do {
                            try await save()
                            dismiss()
                        } catch { issue = error.localizedDescription }
                    }
                }.disabled(!enabled).keyboardShortcut(.defaultAction)
            }.padding().disabled(uploading)
            Divider()
            Form { content() }.formStyle(.grouped)
        }.frame(minWidth: 530, idealWidth: 610, minHeight: 400, idealHeight: 570)
            .disabled(saving).interactiveDismissDisabled().problem($issue)
    }
}

struct OfferCover: View {
    @Environment(Session.self) private var session
    @Binding var id: String
    @Binding var uploading: Bool
    let route: String
    @State private var choosing = false
    @State private var issue: String?
    var body: some View {
        Section("Titelbild") {
            if !id.isEmpty { StudioPreview(path: "/v1/images/" + id.segment + "/display").frame(maxHeight: 160).id(id) }
            HStack {
                Button("Bild wählen", systemImage: "photo") { choosing = true }
                if uploading { ProgressView().controlSize(.small) }
                Spacer()
                if !id.isEmpty { Button("Entfernen", role: .destructive) { id = "" } }
            }.disabled(uploading)
        }.fileImporter(isPresented: $choosing, allowedContentTypes: [.png, .jpeg, .webP]) { result in
            uploading = true
            Task {
                defer { uploading = false }
                do { id = try await session.api.uploadStudio(result.get(), field: "cover_media_id", path: route) } catch
                { issue = error.localizedDescription }
            }
        }.problem($issue)
    }
}

struct OfferAccess {
    var prices: [PostPrice]
    var tiers: Set<String>
    private let original: [PostPrice]
    private let initialTiers: Set<String>
    init(_ record: Record) {
        prices = record["prices"].array.map { PostPrice($0) }
        tiers = Set(record["tier_ids"].array.map(\.string))
        original = prices
        initialTiers = tiers
    }
    func changes() throws -> [String: Any] {
        var body = [String: Any]()
        if prices != original {
            guard prices.count <= 3, Set(prices.map(\.currency)).count == prices.count else {
                throw EditFailure("Gib pro Währung nur einen Preis an.")
            }
            body["prices"] = try prices.map { try $0.data() }
        }
        if tiers != initialTiers {
            guard tiers.count <= 50 else { throw EditFailure("Wähle höchstens 50 Stufen.") }
            body["tier_ids"] = tiers.sorted()
        }
        return body
    }
}

struct OfferTierChoices: View {
    @Environment(Session.self) private var session
    @Binding var selected: Set<String>
    @State private var options: [Record]?
    @State private var issue: String?
    var body: some View {
        Section("In Mitgliedschaft enthalten") {
            if let options {
                if options.isEmpty && selected.isEmpty { Text("Keine Stufen vorhanden").foregroundStyle(.secondary) }
                ForEach(options, id: \.id) { tier in choice(tier.id, tier.name) }
                ForEach(selected.subtracting(options.map(\.id)).sorted(), id: \.self) { id in
                    choice(id, "Archivierte Stufe · " + String(id.prefix(8)))
                }
            } else if let issue {
                Retry(error: issue, action: load)
            } else {
                ProgressView().controlSize(.small)
            }
        }.task { await load() }
    }
    private func choice(_ id: String, _ label: String) -> some View {
        Toggle(
            label,
            isOn: Binding(
                get: { selected.contains(id) },
                set: { value in
                    if value { selected.insert(id) } else { selected.remove(id) }
                }))
    }
    private func load() async {
        do { options = try await session.api.publicationRows("/tiers") } catch { issue = error.localizedDescription }
    }
}

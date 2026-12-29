import SwiftUI

struct OfferShelf: View {
    let products: Bool
    @Environment(Session.self) private var session
    @State private var editor: Target?
    @State private var revision = 0
    @State private var search = ""
    @State private var filter = "all"
    @State private var currency: String?
    @State private var issue: String?
    private struct Target: Identifiable {
        let id = UUID()
        var row: Record
        var keys = false
    }
    var route: String { products ? "/products" : "/tiers" }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(products ? "Produkte" : "Mitgliedsstufen").font(.title.bold())
                Spacer()
                TextField("Suchen", text: $search).frame(maxWidth: 180)
                Picker("Status", selection: $filter) {
                    Text("Alle").tag("all")
                    Text("Entwurf").tag("draft")
                    Text("Veröffentlicht").tag("published")
                }.labelsHidden().fixedSize()
                Button(products ? "Neues Produkt" : "Neue Stufe", systemImage: "plus") {
                    editor = Target(row: Record())
                }
                .buttonStyle(.borderedProminent).disabled(currency == nil)
            }.padding()
            if let issue { Retry(error: issue, action: load) }
            MemberList(route) { _, rows, reload in
                let matches = rows.filter {
                    (search.isEmpty || $0.name.localizedStandardContains(search))
                        && (filter == "all" || $0["status"].string == filter)
                }
                if matches.isEmpty {
                    ContentUnavailableView("Keine Angebote", systemImage: products ? "shippingbox" : "person.3")
                }
                ForEach(matches, id: \.id) { row in
                    HStack(spacing: 16) {
                        summary(row)
                        Spacer()
                        if row["kind"].string == "license_key" {
                            Button("Schlüssel", systemImage: "key") { editor = Target(row: row, keys: true) }.disabled(
                                row["status"].string == "blocked")
                        }
                        Button("Bearbeiten", systemImage: "pencil") { editor = Target(row: row) }
                            .disabled(currency == nil || row["status"].string == "blocked")
                        ActionButton(
                            "Archivieren", system: "archivebox",
                            confirm: "Angebot archivieren und aus dem Verkauf nehmen?", destructive: true
                        ) {
                            _ = try await session.api.record(route + "/" + row.id.segment, .delete)
                            await reload()
                        }.labelStyle(.iconOnly).disabled(row["status"].string == "blocked")
                    }.padding(.vertical, 8).buttonStyle(.bordered)
                }
            }.id(revision)
        }.navigationTitle(products ? "Produkte" : "Mitgliedsstufen")
            .task { await load() }
            .sheet(item: $editor) { target in
                if target.keys {
                    LicenseEditor(product: target.row) { revision += 1 }
                } else if let currency {
                    if products {
                        ProductEditor(row: target.row, currency: currency) { revision += 1 }
                    } else {
                        TierEditor(row: target.row, currency: currency) { revision += 1 }
                    }
                }
            }
    }
    @ViewBuilder private func summary(_ row: Record) -> some View {
        Group {
            if let image = try? row[products ? "cover" : "image"].decode(Photo.self) {
                Picture(photo: image)
            } else {
                Image(systemName: products ? "shippingbox" : "person.3").font(.title).foregroundStyle(.secondary)
            }
        }.frame(width: 88, height: 68).background(.quaternary).clipShape(.rect(cornerRadius: 10))
        VStack(alignment: .leading, spacing: 5) {
            Text(row.name).font(.headline)
            HStack {
                Text(LocalizedStringKey(row["status"].string == "draft" ? "Entwurf" : row.status)).foregroundStyle(
                    row["status"].string == "published" ? Color.green : .secondary)
                if let label = ProductDraft.names[row["kind"].string] { Text(LocalizedStringKey(label)) }
                if row["seats_left"].exists { Text("\(row["seats_left"].number) Plätze frei") }
            }.font(.callout)
            if row["license_keys_left"].exists { Text("\(row["license_keys_left"].number) Schlüssel verfügbar") }
            if !row["prices"].array.isEmpty {
                Text(
                    row["prices"].array.map { price in
                        let interval = price["billing_interval"].string
                        let suffix = interval == "month" ? " / Monat" : interval == "year" ? " / Jahr" : ""
                        return (price["model"].string == "fixed" ? "" : "ab ") + price.money + suffix
                    }.joined(separator: " · ")
                ).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
    private func load() async {
        do {
            let creator = try await session.api.record("/creators/me")
            guard Market.currencies.contains(creator["default_currency"].string) else { throw APIError.unexpected }
            currency = creator["default_currency"].string
            issue = nil
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct LicenseBatch {
    static func read(_ input: String) throws -> [String] {
        let keys = input.split(whereSeparator: \.isNewline).compactMap { String($0).trimmedMarketText.nonempty }
        guard (1...1000).contains(keys.count), keys.allSatisfy({ $0.marketLength(1, 200) }) else {
            throw EditFailure(
                "Gib bis zu 1 000 Schlüssel mit je höchstens 200 Zeichen ein. Verwende eine Zeile pro Schlüssel.")
        }
        return keys
    }
}

struct LicenseEditor: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let product: Record
    let updated: () -> Void
    @State private var keys = ""
    @State private var message = ""
    @State private var remaining: Int?
    @State private var changing = false
    var route: String { "/products/" + product.id.segment + "/license-keys" }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text(product.name).font(.title2.bold())
                Spacer()
                Button("Fertig") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            Text(
                "\(remaining ?? product["license_keys_left"].number) verfügbar · \(product["license_keys_used"].number) vergeben"
            )
            Text("Einen Lizenzschlüssel pro Zeile einfügen. Bereits vorhandene Schlüssel werden übersprungen.")
                .foregroundStyle(.secondary)
            TextEditor(text: $keys).font(.body.monospaced()).autocorrectionDisabled().textContentType(.password)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
                .accessibilityLabel("Lizenzschlüssel")
            if !message.isEmpty { Text(message).foregroundStyle(.secondary) }
            HStack {
                ActionButton(
                    "Ungenutzte Schlüssel löschen", system: "trash",
                    confirm: "Alle noch nicht vergebenen Schlüssel endgültig löschen?", destructive: true
                ) {
                    changing = true
                    defer { changing = false }
                    _ = try await session.api.record(route, .delete)
                    remaining = 0
                    message = "Ungenutzte Schlüssel entfernt."
                    updated()
                }.disabled((remaining ?? product["license_keys_left"].number) == 0)
                Spacer()
                ActionButton("Schlüssel hinzufügen", system: "plus") {
                    let values = try LicenseBatch.read(keys)
                    changing = true
                    defer { changing = false }
                    let result = try await session.api.record(route, .post, ["keys": values])
                    remaining = result["left"].number
                    keys = ""
                    message = "\(result["added"].number) hinzugefügt · \(result["duplicates"].number) bereits vorhanden"
                    updated()
                }.buttonStyle(.borderedProminent).disabled(keys.trimmedMarketText.isEmpty)
            }
        }.padding(22).frame(width: 575, height: 430).disabled(changing).interactiveDismissDisabled(
            changing || !keys.isEmpty)
    }
}

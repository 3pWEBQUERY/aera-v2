import SwiftUI
import UniformTypeIdentifiers

struct ProductEditor: View {
    @Environment(Session.self) private var session
    let currency: String
    let saved: () -> Void
    @State private var draft: ProductDraft
    @State private var uploading = false
    @State private var page = 0
    @State private var choosing = false
    @State private var issue: String?
    @State private var currentFile = ""
    init(row: Record, currency: String, saved: @escaping () -> Void) {
        self.currency = currency
        self.saved = saved
        _draft = State(initialValue: ProductDraft(row))
    }
    var body: some View {
        OfferEditor(
            title: draft.row.exists ? "Produkt bearbeiten" : "Neues Produkt",
            enabled: !draft.name.trimmedMarketText.isEmpty, uploading: uploading, save: save
        ) {
            if draft.stock {
                Picker("Bereich", selection: $page) {
                    Text("Produkt").tag(0)
                    Text("Varianten").tag(1)
                    Text("Personalisierung").tag(2)
                    Text("Verkauf").tag(3)
                }.labelsHidden().pickerStyle(.segmented).disabled(uploading)
            }
            if page == 0 {
                Section {
                    TextField("Name", text: $draft.name)
                    Picker("Produktart", selection: $draft.kind) {
                        ForEach(draft.kinds, id: \.self) { kind in
                            Text(LocalizedStringKey(ProductDraft.names[kind] ?? kind)).tag(kind)
                        }
                    }.disabled(uploading)
                    TextField("Beschreibung", text: $draft.summary, axis: .vertical).lineLimit(2...8)
                    Toggle("Veröffentlicht", isOn: $draft.live)
                    if draft.stock { TextField("Festpreis · " + currency, text: $draft.basePrice) }
                }
                OfferCover(id: $draft.cover, uploading: $uploading, route: "/products")
                if draft.stock {
                    GoodsInfo(goods: $draft.goods, uploading: $uploading)
                } else {
                    if draft.digital {
                        files
                    } else {
                        Text("Lizenzschlüssel kannst du nach dem Speichern in der Produktübersicht hinzufügen.")
                            .foregroundStyle(.secondary)
                    }
                    OfferPrices(prices: $draft.access.prices, currency: currency)
                }
            } else if page == 1 {
                variants
            } else if page == 2 {
                options
            } else {
                GoodsSale(goods: $draft.goods, custom: draft.kind == "custom", currency: currency)
            }
        }.problem($issue)
    }
    private var files: some View {
        Section("Dateien") {
            ForEach(draft.files, id: \.id) { file in
                HStack {
                    Label(file.name, systemImage: "doc")
                    Spacer()
                    OrderArrows(ids: draft.files.map(\.id), id: file.id) { draft.files.swapAt($0, $1) }
                    Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                        draft.files.removeAll { $0.id == file.id }
                    }.labelStyle(.iconOnly)
                }
            }
            if uploading && !currentFile.isEmpty { ProgressView(currentFile) }
            Button("Dateien auswählen", systemImage: "doc.badge.plus") { choosing = true }
                .disabled(draft.files.count >= (draft.kind == "file" ? 1 : 20))
        }.disabled(uploading)
            .fileImporter(
                isPresented: $choosing, allowedContentTypes: [.data],
                allowsMultipleSelection: draft.kind == "file_bundle"
            ) { result in
                uploading = true
                Task {
                    defer {
                        uploading = false
                        currentFile = ""
                    }
                    do {
                        let urls = try result.get()
                        guard urls.count + draft.files.count <= (draft.kind == "file" ? 1 : 20) else {
                            throw EditFailure("Zu viele Dateien für dieses Produkt.")
                        }
                        for url in urls {
                            currentFile = url.lastPathComponent
                            let id = try await session.api.uploadStudio(url, field: "file_media_ids", path: "/products")
                            draft.files.append(Record(["id": id, "file_name": currentFile]))
                        }
                    } catch { issue = error.localizedDescription }
                }
            }
    }
    @ViewBuilder private var variants: some View {
        ForEach($draft.goods.variants) { $variant in
            let key = variant.id
            Section {
                HStack {
                    TextField("Variante", text: $variant.name)
                    OrderArrows(ids: draft.goods.variants.map(\.id), id: key) { draft.goods.variants.swapAt($0, $1) }
                    Button("Entfernen", systemImage: "trash", role: .destructive) {
                        draft.goods.variants.removeAll { $0.id == key }
                    }
                    .labelStyle(.iconOnly).disabled(draft.goods.variants.count == 1)
                }
                TextField("Artikelnummer", text: $variant.sku)
                TextField("Lager", text: $variant.warehouse)
                TextField("Stückzahl", value: $variant.capacity, format: .number)
                if let index = draft.row["goods"]["variants"].array.firstIndex(where: { $0.id == key }),
                    draft.row["available"].array.indices.contains(index)
                {
                    LabeledContent("Aktuell verfügbar", value: String(draft.row["available"].array[index].number))
                }
                TextField("Preis · " + currency, text: $variant.price, prompt: Text("Wie Grundpreis"))
                Picker("Variantenbild", selection: $variant.image) {
                    Text("Keines").tag("")
                    ForEach(Array(draft.goods.gallery.enumerated()), id: \.offset) { index, id in
                        Text("Bild \(index+1)").tag(id)
                    }
                    if !variant.image.isEmpty && !draft.goods.gallery.contains(variant.image) {
                        Text("Bisheriges Bild").tag(variant.image)
                    }
                }
                if !variant.image.isEmpty {
                    StudioPreview(path: "/v1/images/" + variant.image.segment + "/display").frame(maxHeight: 108).id(
                        variant.image)
                }
            }
        }
        Button("Variante hinzufügen", systemImage: "plus") { draft.goods.variants.append(ShopVariant()) }.disabled(
            draft.goods.variants.count >= 80)
    }
    @ViewBuilder private var options: some View {
        ForEach($draft.goods.options) { $option in
            let key = option.id
            Section {
                HStack {
                    TextField("Bezeichnung", text: $option.label)
                    OrderArrows(ids: draft.goods.options.map(\.id), id: key) { draft.goods.options.swapAt($0, $1) }
                    Button("Entfernen", systemImage: "trash", role: .destructive) {
                        draft.goods.options.removeAll { $0.id == key }
                    }.labelStyle(.iconOnly)
                }
                Picker("Eingabe", selection: $option.kind) {
                    Text("Text").tag("text")
                    Text("Auswahl").tag("choice")
                    Text("Kontrollkästchen").tag("check")
                    Text("Bild").tag("image")
                }
                if option.kind == "choice" {
                    Text("Eine Wahlmöglichkeit pro Zeile").foregroundStyle(.secondary)
                    TextEditor(text: $option.choices).frame(minHeight: 80).accessibilityLabel("Auswahl")
                }
                TextField("Zuschlag · " + currency, text: $option.extra)
                Toggle("Pflichtfeld", isOn: $option.required)
            }
        }
        Button("Personalisierung hinzufügen", systemImage: "plus") { draft.goods.options.append(ShopOption()) }
            .disabled(draft.goods.options.count >= 12)
    }
    private func save() async throws {
        let row = draft.row
        _ = try await session.api.record(
            row.exists ? "/products/" + row.id.segment : "/products", row.exists ? .patch : .post,
            draft.data(currency: currency))
        saved()
    }
}

private struct GoodsInfo: View {
    @Environment(Session.self) private var session
    @Binding var goods: ShopGoods
    @Binding var uploading: Bool
    @State private var choosing = false
    @State private var issue: String?
    var body: some View {
        Section("Produktdetails") {
            TextField("Kollektion", text: $goods.collection)
            TextField("Materialien", text: $goods.materials, axis: .vertical)
            TextField("Pflege", text: $goods.care, axis: .vertical)
            TextField("Abmessungen", text: $goods.dimensions)
            TextField("Gewicht in Gramm", value: $goods.grams, format: .number)
            TextField("Bearbeitungszeit in Tagen", value: $goods.days, format: .number)
            TextField("YouTube-Video-ID", text: $goods.video)
        }
        Section("Galerie") {
            ForEach(Array(goods.gallery.enumerated()), id: \.offset) { index, id in
                HStack {
                    StudioPreview(path: "/v1/images/" + id.segment + "/display").frame(width: 90, height: 65).id(id)
                    Text("Bild \(index+1)")
                    Spacer()
                    OrderArrows(ids: Array(goods.gallery.indices), id: index) { goods.gallery.swapAt($0, $1) }
                    Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                        goods.gallery.remove(at: index)
                    }.labelStyle(.iconOnly)
                }
            }
            Button("Bilder hinzufügen", systemImage: "photo.on.rectangle") { choosing = true }.disabled(
                goods.gallery.count >= 8)
        }.disabled(uploading).problem($issue)
            .fileImporter(
                isPresented: $choosing, allowedContentTypes: [.png, .jpeg, .webP], allowsMultipleSelection: true
            ) { result in
                uploading = true
                Task {
                    defer { uploading = false }
                    do {
                        let urls = try result.get()
                        guard urls.count + goods.gallery.count <= 8 else {
                            throw EditFailure("Die Galerie fasst höchstens acht Bilder.")
                        }
                        for url in urls {
                            let id = try await session.api.uploadStudio(url, field: "cover_media_id", path: "/products")
                            goods.gallery.append(id)
                        }
                    } catch { issue = error.localizedDescription }
                }
            }
    }
}

private struct GoodsSale: View {
    @Environment(Session.self) private var session
    @Binding var goods: ShopGoods
    let custom: Bool
    let currency: String
    @State private var tiers = [Record]()
    @State private var posts = MemberResource()
    @State private var issue: String?
    private var mode: Binding<String> {
        Binding(get: { goods.mode == "made" ? "stock" : goods.mode }, set: { goods.mode = $0 })
    }
    var body: some View {
        Section("Verkauf") {
            if !custom {
                Picker("Verfügbarkeit", selection: mode) {
                    Text("Auf Lager").tag("stock")
                    Text("Einzelstück").tag("unique")
                    Text("Vorbestellung").tag("preorder")
                }
            }
            Toggle(
                "Fester Verkaufsstart",
                isOn: Binding(get: { goods.release != nil }, set: { goods.release = $0 ? .now : nil }))
            if let date = Binding($goods.release) { DatePicker("Verkaufsstart", selection: date) }
            TextField("Aktionspreis · " + currency, text: $goods.sale)
            Toggle("Nur für Mitglieder", isOn: $goods.membersOnly)
            TextField("Vorabzugang in Stunden", value: $goods.early, format: .number)
            TextField("Mitgliederrabatt in Prozent", value: $goods.discount, format: .number)
            Picker("Monatspaket", selection: $goods.tier) {
                Text("Keines").tag("")
                ForEach(tiers, id: \.id) { tier in Text(tier.name).tag(tier.id) }
                if !goods.tier.isEmpty && !tiers.contains(where: { $0.id == goods.tier }) {
                    Text("Bisherige Stufe").tag(goods.tier)
                }
            }
            if let issue { Retry(error: issue, action: load) }
        }.task { await load() }
        Section("Verknüpfte Beiträge") {
            ForEach(posts.rows, id: \.id) { post in
                Toggle(
                    post.name,
                    isOn: Binding(
                        get: { goods.posts.contains(post.id) },
                        set: { on in
                            if on { goods.posts.insert(post.id) } else { goods.posts.remove(post.id) }
                        })
                ).disabled(goods.posts.count >= 50 && !goods.posts.contains(post.id))
            }
            if posts.cursor != nil {
                Button("Mehr laden") { Task { await posts.fetch("/posts", session.api, more: true) } }
            }
            if let error = posts.problem { Retry(error: error) { await posts.fetch("/posts", session.api) } }
            if posts.loading { ProgressView().controlSize(.small) }
        }.task { await posts.fetch("/posts", session.api) }
    }
    private func load() async {
        do {
            tiers = try await session.api.publicationRows("/tiers").filter { $0["status"].string == "published" }
            issue = nil
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

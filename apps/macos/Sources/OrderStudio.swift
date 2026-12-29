import SwiftUI
import UniformTypeIdentifiers

struct ParcelFilter: View {
    @Binding var filter: String
    let rows: [Record]
    var body: some View {
        Picker("Status", selection: $filter) {
            Text("Alle").tag("")
            ForEach(Parcel.stages, id: \.self) { stage in
                let count = rows.filter { $0["status"].string == stage }.count
                Text((Parcel.labels[stage] ?? stage) + " · " + String(count)).tag(stage)
            }
        }.fixedSize()
    }
}

struct OrderStudio: View {
    @State private var filter = ""
    @State private var before = ""
    @State private var history = [String]()
    @State private var revision = 0
    var body: some View {
        MemberList(Routes.query("/shop/orders", [("before", before.nonempty)])) { data, rows, _ in
            HStack {
                ParcelFilter(filter: $filter, rows: rows)
                Spacer()
                NavigationLink("Versand einrichten") { ShippingStudio() }
                Button("Aktualisieren", systemImage: "arrow.clockwise") { revision += 1 }.labelStyle(.iconOnly)
            }.buttonStyle(.bordered)
            Records(
                rows.filter { filter.isEmpty || $0["status"].string == filter },
                empty: "Keine Bestellungen auf dieser Seite"
            ) { row in
                NavigationLink {
                    ParcelEditor(row: row) { revision += 1 }
                } label: {
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Text(row["details"]["address"].name.nonempty ?? row["email"].string).font(.headline)
                            Spacer()
                            Text(LocalizedStringKey(Parcel.labels[row["status"].string] ?? row.status))
                        }
                        Text(row["details"]["lines"].array.map(\.name).joined(separator: " · ")).lineLimit(2)
                        Text(row["created"].date + " · " + Parcel(order: row).money(row["total"].number)).font(.callout)
                            .foregroundStyle(.secondary)
                    }.padding(.vertical, 5)
                }
            }
            if data["next"].exists || !history.isEmpty {
                HStack {
                    Button("Zurück") { before = history.removeLast() }.disabled(history.isEmpty)
                    Spacer()
                    Button("Weitere Bestellungen") {
                        history.append(before)
                        before = data["next"].string
                    }.disabled(!data["next"].exists)
                }.buttonStyle(.bordered)
            }
        }.id(revision).navigationTitle("Bestellungen")
    }
}

struct ParcelInformation: View {
    let row: Record
    private var package: Parcel { Parcel(order: row) }
    private var details: Record { package.details }
    var body: some View {
        Section("Bestellung") {
            LabeledContent("Bestelldatum", value: row["created"].date)
            LabeledContent("Bestellnummer", value: row.id).textSelection(.enabled)
            LabeledContent("Status", value: Parcel.labels[package.status] ?? row.status)
            LabeledContent(
                "Zahlung",
                value: details["included"].bool
                    ? "Mitgliedschaft" : Record(["status": row["payment_status"].string]).status)
            if let email = LinkElements.mailto(row["email"].string) { Link(row["email"].string, destination: email) }
            if let number = row["tracking"].string.nonempty {
                LabeledContent("Sendungsnummer", value: number).textSelection(.enabled)
            }
            if let link = Parcel.tracking(row["tracking_url"].string) { Link("Sendung verfolgen", destination: link) }
        }
        ForEach(Array(details["lines"].array.enumerated()), id: \.offset) { _, item in
            Section {
                LabeledContent(
                    String(item["qty"].number) + " × " + item.name, value: package.money(item["amount"].number)
                ).font(.headline)
                Text(
                    [item["label"].string, item["sku"].string, item["warehouse"].string].filter { !$0.isEmpty }.joined(
                        separator: " · ")
                ).textSelection(.enabled)
                if item["grams"].number > 0 {
                    Text("\(item["grams"].number) g · \(item["days"].number) Tage").foregroundStyle(.secondary)
                }
                ForEach(Array(item["answers"].array.enumerated()), id: \.offset) { _, answer in
                    if answer["image"].bool {
                        ActionButton("Foto sichern …", system: "square.and.arrow.down") {
                            guard let data = Parcel.photo(answer["value"].string) else { throw APIError.unexpected }
                            let panel = NSSavePanel()
                            panel.nameFieldStringValue = "Foto.jpg"
                            panel.allowedContentTypes = [.jpeg]
                            if panel.runModal() == .OK, let target = panel.url {
                                try data.write(to: target, options: .atomic)
                            }
                        }.help(answer["label"].string)
                    } else {
                        LabeledContent(answer["label"].string, value: answer["value"].string).textSelection(.enabled)
                    }
                }
            }
        }
        Section {
            LabeledContent(
                details["rate"].string + " · " + details["delivery"].string,
                value: package.money(details["postage"].number))
            if details["discount"].number > 0 {
                LabeledContent("Enthaltener Rabatt", value: package.money(details["discount"].number))
            }
            LabeledContent("Gesamt", value: package.money(row["total"].number)).font(.headline)
            if let note = details["note"].string.nonempty { Text(note).textSelection(.enabled) }
        }
        Section(details["pickup"].bool ? "Abholung" : "Lieferadresse") {
            Text(Parcel.address(details["address"])).textSelection(.enabled)
        }
        if details["billing"].exists {
            Section("Rechnungsadresse") { Text(Parcel.address(details["billing"])).textSelection(.enabled) }
        }
        if let note = row["return_note"].string.nonempty { Section("Rückgabe") { Text(note) } }
        if let terms = details["returns"].string.nonempty { Text(terms).foregroundStyle(.secondary) }
    }
}

private struct ParcelEditor: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let row: Record
    let updated: () -> Void
    @State private var stage: String
    @State private var code: String
    @State private var link: String
    @State private var refund = ""
    @State private var key = UUID().uuidString
    @State private var sender = Record()
    @State private var busy = false
    @State private var issue: String?
    private var package: Parcel { Parcel(order: row) }
    init(row: Record, updated: @escaping () -> Void) {
        self.row = row
        self.updated = updated
        _stage = State(initialValue: row["status"].string)
        _code = State(initialValue: row["tracking"].string)
        _link = State(initialValue: row["tracking_url"].string)
    }
    var body: some View {
        List {
            Section {
                HStack {
                    document(false)
                    if !package.details["pickup"].bool && sender.exists { document(true) }
                }
                if let issue { Retry(error: issue, action: load) }
            }
            ParcelInformation(row: row)
            if !package.allowed.isEmpty {
                Section("Versand aktualisieren") {
                    Picker("Status", selection: $stage) {
                        ForEach(package.allowed, id: \.self) { value in
                            Text(LocalizedStringKey(Parcel.labels[value] ?? value)).tag(value)
                        }
                    }
                    if !package.details["pickup"].bool {
                        TextField("Sendungsnummer", text: $code)
                        TextField("HTTPS-Link zur Sendung", text: $link)
                    }
                    ActionButton(
                        "Versand aktualisieren",
                        confirm: "Versanddaten speichern und die bestellende Person informieren?"
                    ) {
                        guard !busy else { return }
                        busy = true
                        defer { busy = false }
                        try await package.save(stage: stage, code: code, url: link, api: session.api)
                        dismiss()
                        updated()
                    }.disabled(
                        stage == package.status && code == row["tracking"].string && link == row["tracking_url"].string)
                }
            }
            if package.refundable {
                DisclosureGroup("Erstattung") {
                    TextField(
                        "Teilbetrag · " + row["currency"].string, text: $refund, prompt: Text("Gesamter Restbetrag")
                    )
                    .onChange(of: refund) { _, _ in key = UUID().uuidString }
                    ActionButton("Erstattung auslösen", confirm: confirmation, destructive: true) {
                        guard !busy else { return }
                        busy = true
                        defer { busy = false }
                        let body = try package.refund(refund)
                        _ = try await session.api.record(
                            "/payments/" + row["payment"].string.segment + "/refund", .post, body, key: key)
                        dismiss()
                        updated()
                    }.disabled((try? package.refund(refund)) == nil)
                }
            }
        }.navigationTitle("Bestellung").disabled(busy).task { await load() }
    }
    private var confirmation: String {
        if let value = try? package.refund(refund)["amount_minor"] as? Int {
            return package.money(value) + " verbindlich erstatten?"
        }
        return "Gesamten verbleibenden Betrag verbindlich erstatten?"
    }
    private func document(_ label: Bool) -> some View {
        Menu(label ? "Adressetikett" : "Lieferschein") {
            Button("Als PDF sichern …") { export(label, false) }
            Button("Drucken …") { export(label, true) }
        }.fixedSize()
    }
    private func export(_ label: Bool, _ printNow: Bool) {
        do { try package.export(sender: sender, label: label, printNow: printNow) } catch {
            issue = error.localizedDescription
        }
    }
    private func load() async {
        guard !package.details["pickup"].bool else { return }
        do {
            sender = try await session.api.record("/shop/settings")["config"]["origin"]
            issue = nil
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

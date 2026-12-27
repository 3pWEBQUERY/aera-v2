import SwiftUI

struct ActivityView: View {
    let section: String
    let id: String
    let group: Bool
    let url: URL
    @State private var groups = false
    @Environment(Session.self) private var session

    var body: some View {
        switch section {
        case "mitgliedschaften":
            if !id.isEmpty { MembershipDetail(id: id) }
            else {
                MemberList("/subscriptions") { _, rows, _ in
                    Records(rows, empty: "Noch keine Mitgliedschaften") { item in
                        NavigationLink { MembershipDetail(id: item.id) } label: {
                            MemberRow(title: item["creator"].name, subtitle: item["tier"].name + " · " + item.status,
                                      detail: item["price"].priceLabel, icon: "person.2")
                        }
                    }
                }
            }
        case "kaeufe":
            MemberList("/me/payments") { _, rows, _ in
                Records(rows, empty: "Noch keine Käufe") { item in
                    Section {
                        MemberRow(title: item.name, subtitle: item["paid_at"].date + " · " + item.status, detail: item["amount"].money)
                        if item["receipt_number"].exists {
                            FileButton(path: "/me/payments/" + item.id.segment + "/receipt", title: "Beleg-" + item["receipt_number"].string + ".pdf")
                        }
                        if let code = item["gift_code"].string.nonempty, let link = Routes.url("/geschenk/" + code.segment) {
                            ShareLink("Geschenk teilen", item: link)
                        }
                    }
                }
            }
        case "bestellungen":
            if id.isEmpty {
                MemberList("/orders") { _, rows, _ in
                    Records(rows, empty: "Noch keine Bestellungen") { order in
                        NavigationLink { OrderDetail(id: order.id) } label: {
                            MemberRow(title: order["creator"].name, subtitle: order.items.map(\.name).joined(separator: ", "),
                                      detail: order["total"].money + " · " + order.status, icon: "shippingbox")
                        }
                    }
                }
            } else { OrderDetail(id: id) }
        case "empfehlen":
            MemberList("/me/fan-referrals") { _, rows, _ in
                Records(rows, empty: "Keine aktiven Empfehlungsprogramme") { item in
                    Section(item["creator"].name) {
                        LabeledContent("Ausstehend", value: String(item["waiting_count"].number))
                        LabeledContent("Belohnt", value: String(item["rewarded_count"].number))
                        Records(item["balance"].array) { LabeledContent("Guthaben", value: $0.money) }
                        if let link = item.mediaURL { ShareLink("Einladungslink teilen", item: link) }
                    }
                }
            }
        case "anfragen":
            if id == "neu" {
                let parts = url.pathComponents
                if parts.count == 5 {
                    MemberList("/creators/" + parts[3].segment) { data, _, _ in
                        if let offer = data["request_offers"].array.first(where: { $0.id == parts[4] }) {
                            OfferSection(creator: data["creator"], kind: "request", item: offer)
                        } else { ContentUnavailableView("Angebot nicht verfügbar", systemImage: "envelope") }
                    }
                } else { ContentUnavailableView("Unvollständiger Link", systemImage: "link") }
            } else if !id.isEmpty { RequestDetail(id: id) }
            else {
                MemberList("/requests?as=fan") { _, rows, _ in
                    Records(rows, empty: "Keine Anfragen") { entry in
                        NavigationLink { RequestDetail(id: entry.id) } label: {
                            MemberRow(title: entry.name, subtitle: entry["creator"].name, detail: entry.status, icon: "text.bubble")
                        }
                    }
                }
            }
        case "termin":
            LinkBooking(token: url.fragment ?? "")
        default:
            if !id.isEmpty { BookingDetail(id: id, group: group) }
            else {
                VStack {
                    Picker("Calls", selection: $groups) {
                        Text("Einzelcalls").tag(false); Text("Gruppen").tag(true)
                    }.pickerStyle(.segmented).padding(.horizontal)
                    MemberList(groups ? "/group-sessions?as=fan" : "/bookings?as=fan") { _, rows, _ in
                        Records(rows, empty: "Keine Termine") { item in
                            NavigationLink { BookingDetail(id: item.id, group: groups) } label: {
                                MemberRow(title: item.name, subtitle: item["creator"].name + " · " + item.status,
                                          detail: item["starts_at"].date, icon: "video")
                            }
                        }
                    }
                }
            }
        }
    }
}

private struct OrderDetail: View {
    let id: String
    var body: some View {
        MemberList("/orders/" + id.segment) { order, _, _ in
            MemberRow(title: order["creator"].name, subtitle: order.status, detail: order["paid_at"].date)
            Records(order.items) { line in
                LabeledContent(line.name, value: line["amount"].money)
                if let license = line["license_key"].string.nonempty { Text(license).font(.body.monospaced()).textSelection(.enabled).privacySensitive() }
            }
            LabeledContent("Gesamt", value: order["total"].money)
            NavigationLink("Käufe und Belege") { ActivityView(section: "kaeufe", id: "", group: false, url: URL(filePath: "/")) }
        }.navigationTitle("Bestellung")
    }
}

struct RequestDetail: View {
    let id: String
    @Environment(Session.self) private var session
    var body: some View {
        MemberList("/requests/" + id.segment) { data, _, reload in
            MemberRow(title: data.name, subtitle: data["creator"].name + " · " + data.status, detail: data["price"].money)
            if let due = data["due_at"].date.nonempty { LabeledContent("Fällig am", value: due) }
            Records(data["answers"].array) { item in LabeledContent(item.name, value: item["value"].string) }
            if let note = data["note"].string.nonempty { Text(note) }
            if let talk = data["conversation_id"].string.nonempty {
                NavigationLink("Gespräch öffnen") { ConversationView(id: talk, group: false) }
            }
            if data["fan"].exists {
                CreatorRequestActions(data: data, reload: reload)
            } else if data["status"].string == "open" {
                ActionButton("Anfrage zurückziehen", confirm: "Anfrage verbindlich zurückziehen?", destructive: true) {
                    _ = try await session.api.record("/requests/" + id.segment + "/cancel", .post)
                    await reload()
                }
            }
        }.navigationTitle("Anfrage")
    }
}

struct MembershipDetail: View {
    let id: String
    @Environment(Session.self) private var session
    var path: String { "/subscriptions/" + id.segment }
    var body: some View {
        MemberList(path) { item, _, reload in
            Section {
                MemberRow(title: item["creator"].name, subtitle: item["tier"].name, detail: item["price"].priceLabel)
                LabeledContent("Status", value: item.status)
                if let end = item["current_period_end"].date.nonempty {
                    LabeledContent(item["cancel_at_period_end"].bool ? "Endet am" : "Laufzeit bis", value: end)
                }
                if let name = item["pending_tier_name"].string.nonempty { LabeledContent("Danach", value: name) }
                if let end = item["resumes_at"].date.nonempty { LabeledContent("Fortsetzung am", value: end) }
                Records(item["tier"]["benefits"].array) { Label($0.string, systemImage: "checkmark") }
            }
            let state = item["status"].string
            if state == "active" && !item["cancel_at_period_end"].bool {
                NavigationLink("Mitgliedschaft wechseln") {
                    ChangeTier(item: item, path: path, changed: reload)
                }
                DisclosureGroup("Pausieren") {
                    ForEach(1...3, id: \.self) { months in
                        let label = months == 1 ? "Einen Monat" : "\(months) Monate"
                        ActionButton(label, confirm: label + " pausieren?") {
                            _ = try await session.api.record(path + "/pause", .post, ["months": months]); await reload()
                        }
                    }
                }
            }
            if state == "paused" || item["cancel_at_period_end"].bool {
                ActionButton("Fortsetzen", confirm: "Zahlungspflichtige Mitgliedschaft fortsetzen?") {
                    _ = try await session.api.record(path + "/resume", .post); await reload()
                }
            }
            if state == "past_due" {
                ActionButton("Zahlung wiederholen", confirm: "Offene Zahlung erneut anfordern?") {
                    _ = try await session.api.record(path + "/retry-payment", .post); await reload()
                }
            }
            if ["active","trialing","paused","past_due"].contains(state) && !item["cancel_at_period_end"].bool {
                ActionButton("Mitgliedschaft kündigen", confirm: "Mitgliedschaft bei \(item["creator"].name) kündigen?", destructive: true) {
                    _ = try await session.api.record(path + "/cancel", .post, [:]); await reload()
                }
            }
        }.navigationTitle("Mitgliedschaft")
    }
}

private struct ChangeTier: View {
    let item: Record
    let path: String
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var choice = [String: String]()
    @State private var preview: Record?
    var body: some View {
        MemberList("/creators/" + item["creator"]["handle"].string.segment) { store, _, _ in
            Records(store["tiers"].array) { tier in
                Section(tier.name) {
                    Records(tier["prices"].array.filter { $0.id != item["price"].id && $0["currency"].string == item["price"]["currency"].string }) { price in
                        ActionButton(price.priceLabel) {
                            let body = ["tier_id": tier.id, "price_id": price.id]
                            preview = try await session.api.record(path + "/change-preview", .post, body)
                            choice = body
                        }
                        if choice["price_id"] == price.id, let preview {
                            LabeledContent("Jetzt fällig", value: preview["due_now"].money)
                            LabeledContent("Ab", value: preview["effective_at"].date)
                            ActionButton("Kostenpflichtig wechseln", confirm: "Zu \(tier.name) für \(price.priceLabel) wechseln?") {
                                _ = try await session.api.record(path + "/change", .post, choice)
                                await changed(); dismiss()
                            }
                        }
                    }
                }
            }
        }.navigationTitle("Mitgliedschaft wechseln")
    }
}

private struct BookingDetail: View {
    let id: String
    let group: Bool
    @Environment(Session.self) private var session
    @State private var note = ""
    @State private var room = false
    var path: String { (group ? "/group-sessions/" : "/bookings/") + id.segment }
    var body: some View {
        MemberList(path) { data, _, reload in
            MemberRow(title: data.name, subtitle: data["creator"].name, detail: data.status)
            LabeledContent("Beginn", value: data["starts_at"].date)
            LabeledContent("Ende", value: data["ends_at"].date)
            if let text = data.text("topic","description").nonempty { Text(text) }
            if let free = data["free_until"].date.nonempty { LabeledContent("Kostenlos absagbar bis", value: free) }
            if data["status"].string == (group ? "published" : "booked") {
                if let time = data["room_opens_at"].string.apiDate {
                    TimelineView(.periodic(from: .now, by: 10)) { context in
                        if context.date >= time && context.date <= (data["room_closes_at"].string.apiDate ?? .distantPast) {
                            Button("Am Call teilnehmen", systemImage: "video") { room = true }
                        } else { LabeledContent("Raum öffnet", value: data["room_opens_at"].date) }
                    }
                }
                if !group, data["can_move"].bool {
                    NavigationLink("Termin verschieben") {
                        MemberList(path + "/slots") { times, _, _ in
                            Records(times["slots"].array, empty: "Keine freien Termine") { slot in
                                ActionButton(slot.date, confirm: "Auf \(slot.date) verschieben?") {
                                    _ = try await session.api.record(path + "/move", .post, ["start": slot.string]); await reload()
                                }
                            }
                        }
                    }
                }
                if !group && !data["move_asked"].bool {
                    TextField("Mitteilung zum Termin", text: $note, axis: .vertical)
                    ActionButton("Verschiebung anfragen", confirm: "Anfrage an den Creator senden?") {
                        _ = try await session.api.record(path + "/ask-to-move", .post, ["note": note]); await reload()
                    }
                }
                if data["can_cancel"].bool || group && data["seat"].exists {
                    ActionButton("Termin absagen", confirm: "Termin verbindlich absagen? Es gelten die Bedingungen der Buchung.", destructive: true) {
                        _ = try await session.api.record(path + (group ? "/leave" : "/cancel"), .post, group ? nil : ["note": note]); await reload()
                    }
                }
            }
        }.navigationTitle("Call").fullScreenCover(isPresented: $room) { CallView(route: path, group: group) }
    }
}

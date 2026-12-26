import SwiftUI

struct StoreView: View {
    let handle: String
    let section: String
    let slug: String
    let source: URL
    @Environment(Session.self) private var session
    private var path: String { "/creators/" + handle.segment }
    var body: some View {
        MemberList(path) { info, _, _ in
            let publisher = info["creator"]
            Section {
                if let creator = try? publisher.decode(Creator.self) {
                    NavigationLink(value: creator) {
                        HStack { Avatar(creator: creator, size: 60); MemberRow(title: creator.name, subtitle: creator.bio ?? "") }
                    }
                }
                if info["messages_enabled"].bool {
                    NavigationLink { ComposeView(handle: handle) } label: { Label("Nachricht schreiben", systemImage: "paperplane") }
                }
                if info["forum_enabled"].bool || info["chat_enabled"].bool {
                    NavigationLink { ForumView(handle: handle, path: ["forum"]) } label: { Label("Community", systemImage: "bubble.left.and.bubble.right") }
                }
            }
            if section == "aktion" && !slug.isEmpty {
                CampaignSection(route: path + "/campaigns/" + slug.segment)
            }
            let selected = ["produkt":"products", "kurs":"courses", "bundle":"bundles"][section]
            if let selected, !slug.isEmpty {
                NavigationLink {
                    MemberList(path + "/" + selected + "/" + slug.segment) { item, _, _ in
                        OfferSection(creator: publisher, kind: String(selected.dropLast()), item: item)
                    }
                } label: { Label("Angebot ansehen", systemImage: "bag") }
            }
            ForEach(OfferKind.allCases, id: \.self) { kind in
                let rows = info[kind.rawValue].array
                if !rows.isEmpty {
                    Section(kind.title) {
                        Records(rows) { item in
                            NavigationLink {
                                List { OfferSection(creator: publisher, kind: kind.payment, item: item) }
                                    .navigationTitle(item.name.nonempty ?? kind.title)
                            } label: {
                                MemberRow(title: item.name.nonempty ?? kind.title, subtitle: item["starts_at"].date,
                                          detail: item["prices"].array.first?.priceLabel ?? "", icon: kind.symbol)
                            }
                        }
                    }
                }
            }
            if info["tips_enabled"].bool {
                CheckoutLink(creatorID: publisher.id, kind: "tip", item: Record(["title": "Trinkgeld"]),
                             price: Record(["currency": publisher["default_currency"].string]))
            }
            if !info["channels"].array.isEmpty {
                Section("Kanäle") {
                    Records(info["channels"].array) { channel in
                        if let url = channel.mediaURL { Link(channel.name.nonempty ?? url.host ?? "Kanal", destination: url) }
                    }
                }
            }
            if !info["recommendations"].array.isEmpty {
                Section("Empfehlungen") {
                    Records(info["recommendations"].array) { row in
                        CreatorRecommendation(row: row)
                    }
                }
            }
            NavigationLink("Creator melden") { ReportView(type: "creator", id: publisher.id) }
        }
    }
}

enum OfferKind: String, CaseIterable {
    case tiers, products, bundles, courses, passes, requests = "request_offers", calls = "call_offers", groups = "group_offers"
    var payment: String {
        switch self {
        case .tiers: "tier"
        case .products: "product"
        case .bundles: "bundle"
        case .courses: "course"
        case .passes: "pass"
        case .requests: "request"
        case .calls: "booking"
        case .groups: "group_session"
        }
    }
    var title: String {
        switch self {
        case .tiers: "Mitgliedschaften"
        case .products: "Produkte"
        case .bundles: "Pakete"
        case .courses: "Kurse"
        case .passes: "Zeitpässe"
        case .requests: "Persönliche Anfragen"
        case .calls: "Einzelcalls"
        case .groups: "Gruppentermine"
        }
    }
    var symbol: String {
        switch self {
        case .tiers: "star.circle.fill"
        case .products: "shippingbox.fill"
        case .bundles: "square.stack.3d.up.fill"
        case .courses: "graduationcap.fill"
        case .passes: "ticket.fill"
        case .requests: "envelope.open.fill"
        case .calls: "video.fill"
        case .groups: "person.3.fill"
        }
    }
}

struct OfferSection: View {
    let creator: Record
    let kind: String
    let item: Record
    var invite: String?
    var body: some View {
        let prices = item["prices"].array
        Section {
            if let photo = item.offerPhoto {
                Picture(photo: photo).aspectRatio(16 / 9, contentMode: .fit).fullWidthMediaRow()
            }
            Text(item.name).font(.title2.bold()).accessibilityIdentifier("offer-details")
            if let text = item["description"].string.nonempty { Text(text) }
            Records(item["benefits"].array) { Label($0.string, systemImage: "checkmark") }
            if item["minutes"].exists { LabeledContent("Dauer", value: "\(item["minutes"].number) Minuten") }
            if item["starts_at"].exists { LabeledContent("Beginn", value: item["starts_at"].date) }
            if item["delivery_days"].exists { LabeledContent("Lieferzeit", value: "\(item["delivery_days"].number) Tage") }
            if let terms = item["trial_text"].string.nonempty { Text(terms) }
            Records(item["products"].array + item["courses"].array) { Text($0.name) }
        }
        if item["owned"].bool {
            if kind == "product" { NavigationLink("Meine Dateien") { DeliveryView(id: item.id) } }
            else if kind == "course" { NavigationLink("Zum Kurs") { CourseReader(id: item.id) } }
            else { NavigationLink("Bibliothek") { LibraryView() } }
        } else if item.unavailable {
            Label("Ausverkauft", systemImage: "clock")
        } else if kind == "tier" && creator["membership_tier_id"].exists {
            NavigationLink("Mitgliedschaft verwalten") { ActivityView(section: "mitgliedschaften", id: "", group: false, url: URL(filePath: "/")) }
        } else {
            Section("Preise") {
                Records(prices) { price in
                    CheckoutLink(creatorID: creator.id, kind: kind, item: item, price: price, invite: invite)
                }
            }
        }
        if kind == "tier", let price = item.giftPrice(for: creator) {
            GiftOptions(creator: creator, item: item, price: price)
        }
    }
}

struct GiftOptions: View {
    let creator: Record
    let item: Record
    let price: Record

    var body: some View {
        Section("Mitgliedschaft verschenken") {
            ForEach([1, 3, 6, 12], id: \.self) { months in
                NavigationLink(months == 1 ? "1 Monat" : "\(months) Monate") {
                    CheckoutView(creatorID: creator.id, kind: "gift", item: item, price: price, extra: ["months": months])
                }
            }
        }
    }
}

struct InvitationView: View {
    let kind: String
    let token: String
    let source: URL
    @Environment(Session.self) private var session
    @State private var notice: String?
    var body: some View {
        if kind == "warteliste" {
            List {
                if let notice { Text(notice) }
                else {
                    let fragment = source.fragment ?? ""
                    if fragment.isEmpty {
                        Text("Der Link zur Warteliste ist unvollständig.")
                    } else {
                        ActionButton("Teilnahme bestätigen", confirm: "Auf der Warteliste eintragen?") {
                            let result = try await session.api.record("/waitlist/confirm", .post, ["token": fragment])
                            notice = "Teilnahme bestätigt · " + result.name
                        }
                        ActionButton("Austragen", confirm: "Von der Warteliste entfernen?", destructive: true) {
                            _ = try await session.api.record("/waitlist/leave", .post, ["token": fragment])
                            notice = "Du hast dich von der Warteliste abgemeldet."
                        }
                    }
                }
            }
        } else if kind == "geschenk" {
            MemberList("/gifts/" + token.segment) { gift, _, reload in
                MemberRow(title: gift.name, subtitle: gift["creator"].name, detail: gift["sender_name"].string, icon: "gift")
                Text(gift["message"].string)
                Records(gift["benefits"].array) { Text($0.string) }
                if gift["status"].string == "open" {
                    ActionButton("Geschenk einlösen", confirm: "Mit deinem aktuellen Konto einlösen?") {
                        _ = try await session.api.record("/gifts/" + token.segment + "/redeem", .post); await reload()
                    }
                } else if gift["mine"].bool, let url = Routes.url(gift["target_path"].string), Routes.allowed(url) {
                    NavigationLink("Inhalt öffnen") { MemberDetail(url: url, title: gift.name) }
                } else { Text("Dieses Geschenk kann nicht mehr eingelöst werden.") }
            }
        } else {
            MemberList("/invites/" + token.segment) { data, _, _ in
                MemberRow(title: data["creator"].name, subtitle: data["email_hint"].string)
                if data["percent_off"].number > 0 { Text("\(data["percent_off"].number) % Rabatt") }
                if data["tier"].exists { OfferSection(creator: data["creator"], kind: "tier", item: data["tier"], invite: token) }
            }
        }
    }
}

private struct CampaignSection: View {
    let route: String
    @Environment(Session.self) private var session
    @State private var data: Record?
    @State private var result: String?
    @State private var issue: String?
    var body: some View {
        Section("Aktion") {
            if let data {
                MemberRow(title: data.name, subtitle: data["text"].string, detail: data["starts_at"].date)
                if let result { Text(result) }
                else if data["on_waitlist"].bool { Text("Du stehst auf der Warteliste.") }
                else if data["state"].string == "upcoming" {
                    ActionButton("Auf die Warteliste", confirm: "Mit deiner E-Mail-Adresse anmelden?") {
                        let reply = try await session.api.record(route + "/waitlist", .post, [:])
                        result = reply["status"].string == "joined" ? "Du stehst auf der Warteliste." : "Bitte bestätige deine E-Mail-Adresse."
                    }
                }
            } else if let issue { Text(issue) } else { ProgressView() }
        }.task {
            do { data = try await session.api.record(route) } catch { issue = error.localizedDescription }
        }
    }
}

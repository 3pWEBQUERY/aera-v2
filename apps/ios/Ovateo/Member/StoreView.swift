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
                    NavigationLink { ComposeView(handle: handle, initialRecipient: try? publisher.decode(Creator.self)) } label: { Label("Nachricht schreiben", systemImage: "paperplane") }
                }
                if info["forum_enabled"].bool || info["chat_enabled"].bool {
                    NavigationLink { ForumView(handle: handle, path: ["forum"]) } label: { Label("Community", systemImage: "bubble.left.and.bubble.right") }
                }
            }
            if section == "aktion" && !slug.isEmpty {
                CampaignSection(route: path + "/campaigns/" + slug.segment, source: source)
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
            #if os(macOS)
            if info["wishlist"]["enabled"].bool {
                NavigationLink { PublicWishes(creator:publisher,list:info["wishlist"]) } label: { Label("Wunschliste",systemImage:"gift") }
            }
            #endif
            if info["tips_enabled"].bool {
                CheckoutLink(creatorID: publisher.id, kind: "tip", item: Record(["title": "Trinkgeld"]),
                             price: Record(["currency": publisher["default_currency"].string]))
            }
            CreatorChannels(channels: CreatorChannel.profile(info))
                .listRowSeparator(.hidden)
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
        #if os(macOS)
        if kind == "product" {
            MacProductPanel(creator: creator, item: item, invite: invite)
                .padding(.vertical, 20).frame(maxWidth: .infinity)
                .listRowSeparator(.hidden)
        } else { details }
        #else
        details
        #endif
    }
    @ViewBuilder private var details: some View {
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
        regularPurchase(prices)
    }
    @ViewBuilder private func regularPurchase(_ prices:[Record]) -> some View {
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
        #if os(macOS)
        MacGiftOptions(creator: creator, item: item, price: price)
        #else
        Section("Mitgliedschaft verschenken") {
            ForEach([1, 3, 6, 12], id: \.self) { months in
                NavigationLink(months == 1 ? "1 Monat" : "\(months) Monate") {
                    CheckoutView(creatorID: creator.id, kind: "gift", item: item, price: price, extra: ["months": months])
                }
            }
        }
        #endif
    }
}

struct InvitationView: View {
    let kind: String
    let token: String
    let source: URL
    @Environment(Session.self) private var session
    @State private var notice: String?
    #if os(macOS)
    @Environment(MacNavigation.self) private var navigation
    #endif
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
                #if os(macOS)
                if gift["months"].number > 0 { LabeledContent("Monate", value: String(gift["months"].number)) }
                if gift["access_hours"].number > 0 { LabeledContent("Stunden", value: String(gift["access_hours"].number)) }
                if let start = gift["starts_at"].date.nonempty { LabeledContent("Beginn", value: start) }
                if let end = gift["ends_at"].date.nonempty { LabeledContent("Ende", value: end) }
                let target = MacHistory.giftURL(gift)
                #else
                let target = Routes.url(gift["target_path"].string)
                #endif
                Text(gift["message"].string)
                Records(gift["benefits"].array) { Text($0.string) }
                if gift["status"].string == "open" {
                    #if os(macOS)
                    if session.member == nil {
                        Button("Zum Einlösen anmelden") {
                            navigation.afterLogin = source.absoluteString
                            session.signInPage = session.phase == .confirmation ? .code : .email
                        }
                    }
                    #endif
                    if session.member != nil {
                    ActionButton("Geschenk einlösen", confirm: "Mit deinem aktuellen Konto einlösen?") {
                        _ = try await session.api.record("/gifts/" + token.segment + "/redeem", .post); await reload()
                    }
                    }
                } else if gift["mine"].bool, let url = target, Routes.allowed(url) {
                    NavigationLink("Inhalt öffnen") { MemberDetail(url: url, title: gift.name) }
                } else { Text("Dieses Geschenk kann nicht mehr eingelöst werden.") }
            }
        } else {
            MemberList("/invites/" + token.segment) { data, _, _ in
                MemberRow(title: data["creator"].name, subtitle: data["email_hint"].string)
                #if os(macOS)
                switch data["kind"].string {
                case "patreon":
                    Label("Deine Patreon-Mitgliedschaft läuft weiter, bis du sie bei Patreon kündigst.", systemImage: "info.circle")
                case "win_back" where data["percent_off"].number > 0:
                    Label("Der Rabatt gilt einmalig für eine Stufe mit Monatspreis.", systemImage: "tag")
                case "win_back":
                    Label("Das Rückkehrangebot ist abgelaufen.", systemImage: "clock")
                default: EmptyView()
                }
                if data["duration_months"].number > 0 && data["percent_off"].number > 0 {
                    LabeledContent("Rabattdauer in Monaten", value: String(data["duration_months"].number))
                }
                if let page = MacInvitation.destination(handle: data["creator"]["handle"].string, token: token) {
                    NavigationLink("Creator ansehen") { LinkedContent(url: page, title: data["creator"].name) }
                }
                #endif
                if data["percent_off"].number > 0 { Text("\(data["percent_off"].number) % Rabatt") }
                if data["tier"].exists { OfferSection(creator: data["creator"], kind: "tier", item: data["tier"], invite: token) }
            }
        }
    }
}

private struct CampaignSection: View {
    let route: String
    let source: URL
    @Environment(Session.self) private var session
    @State private var data: Record?
    #if os(macOS)
    @Environment(MacNavigation.self) private var navigation
    @State private var membership: MacWaitlistState = .open
    @State private var address = ""
    @State private var asksEmail = false
    #else
    @State private var result: String?
    #endif
    @State private var issue: String?
    var body: some View {
        Section("Aktion") {
            if let data {
                MemberRow(title: data.name, subtitle: data["text"].string, detail: data["starts_at"].date)
                #if os(macOS)
                if membership == .joined {
                    Label("Du stehst auf der Warteliste.", systemImage: "checkmark.circle.fill")
                    if session.member != nil {
                        ActionButton("Austragen", confirm: "Von der Warteliste entfernen?", destructive: true) {
                            _ = try await session.api.record(route + "/waitlist", .delete)
                            membership = .left
                        }
                    }
                } else if membership == .confirm {
                    Text("Bitte bestätige deine E-Mail-Adresse.")
                } else {
                    if membership == .left { Text("Du hast dich von der Warteliste abgemeldet.") }
                    if data["state"].string == "upcoming" {
                        if asksEmail || session.member?.email.nonempty == nil {
                            TextField("E-Mail-Adresse", text: $address)
                                .textContentType(.emailAddress).privacySensitive().textFieldStyle(.roundedBorder)
                            ActionButton("Auf die Warteliste", confirm: "Mit deiner E-Mail-Adresse anmelden?") {
                                let signup = try GuestWaitlist(route: route, slug: data["slug"].string, email: address)
                                membership = try await signup.join()
                                address = ""
                            }.disabled(GuestPurchase.email(address) == nil)
                            if session.member == nil {
                              Button("Mit meinem Konto anmelden") {
                                navigation.afterLogin = source.absoluteString
                                session.signInPage = session.phase == .confirmation ? .code : .email
                              }
                            }
                        } else {
                            ActionButton("Auf die Warteliste", confirm: "Mit deiner E-Mail-Adresse anmelden?") {
                                do {
                                    let reply = try await session.api.record(route + "/waitlist", .post, [:])
                                    membership = try MacWaitlistState(reply: reply)
                                } catch APIError.service(let status, _) where status == 400 || status == 422 {
                                    asksEmail = true
                                }
                            }
                        }
                    }
                }
                #else
                if let result { Text(result) }
                else if data["on_waitlist"].bool { Text("Du stehst auf der Warteliste.") }
                else if data["state"].string == "upcoming" {
                    ActionButton("Auf die Warteliste", confirm: "Mit deiner E-Mail-Adresse anmelden?") {
                        let reply = try await session.api.record(route + "/waitlist", .post, [:])
                        result = reply["status"].string == "joined" ? "Du stehst auf der Warteliste." : "Bitte bestätige deine E-Mail-Adresse."
                    }
                }
                #endif
            } else if let issue { Text(issue) } else { ProgressView() }
        }.task(id: route + "/" + (session.member?.id ?? "")) {
            data = nil
            issue = nil
            do {
                let response = try await session.api.record(route)
                try Task.checkCancellation()
                #if os(macOS)
                address = ""
                asksEmail = false
                membership = response["on_waitlist"].bool ? .joined : .open
                #else
                result = nil
                #endif
                data = response
            } catch { if !Task.isCancelled { issue = error.localizedDescription } }
        }
    }
}

#if os(macOS)
enum MacWaitlistState: Equatable {
    case open, joined, confirm, left

    init(reply: Record) throws {
        switch reply["status"].string {
        case "joined": self = .joined
        case "confirm": self = .confirm
        default: throw APIError.unexpected
        }
    }
}
#endif

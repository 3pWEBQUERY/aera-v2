import SwiftUI

struct SponsorFavourite: View {
    let handle: String
    static let key = "ovateo.sponsoring.favourites.v1"
    @AppStorage(SponsorFavourite.key) private var stored = ""
    static func handles(_ stored: String) -> [String] {
        var seen = Set<String>()
        return stored.split(separator: ",").map(String.init).filter {
            CreatorOptions.validHandle($0) && seen.insert($0).inserted
        }
    }
    var body: some View {
        let selection = Self.handles(stored)
        let active = selection.contains(handle)
        Button {
            stored = (active ? selection.filter { $0 != handle } : selection + [handle]).joined(separator: ",")
        } label: {
            if active { Label("Gemerkt", systemImage: "bookmark.fill") }
            else { Label("Merken", systemImage: "bookmark") }
        }
        .accessibilityValue("@" + handle)
        .accessibilityAddTraits(active ? .isSelected : [])
        .buttonStyle(.borderless)
    }
}

struct SponsorSavedCreators: View {
    @AppStorage(SponsorFavourite.key) private var stored = ""
    var body: some View {
        let selections = SponsorFavourite.handles(stored)
        if !selections.isEmpty {
            DisclosureGroup {
                Text("Nur auf diesem Mac gespeichert.").font(.caption).foregroundStyle(.secondary)
                ForEach(selections, id: \.self) { handle in
                    HStack {
                        NavigationLink("@" + handle) { PublicMediaKit(handle: handle) }
                        Spacer()
                        SponsorFavourite(handle: handle)
                    }
                }
            } label: {
                Label("Merkliste", systemImage: "bookmark")
                Text(selections.count.formatted()).foregroundStyle(.secondary)
            }
        }
    }
}

struct SponsorKitPrice: View {
    let kit: PublishedKit
    let package: KitOffer
    let price: KitPrice
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    private var item: CatalogPackage {
        CatalogPackage(id: package.id, currency: price.currency, handle: kit.handle, name: kit.name, title: package.title,
                       amountMinor: price.amountMinor, deliveryDays: package.deliveryDays, description: package.description,
                       fields: kit.fields)
    }
    var body: some View {
        let current = session.packagePlan.entries.first { $0.id == package.id }
        let included = current?.currency == price.currency
        HStack {
            if session.member == nil {
                Button(price.label, systemImage: "bag") {
                    navigation.afterLogin = Routes.query("/kooperationen", [("kit", kit.handle)])
                    session.signInPage = session.phase == .confirmation ? .code : .email
                }
            } else {
                NavigationLink { PackageBookingView(booking: item.booking) } label: {
                    Label(price.label, systemImage: "bag")
                }
            }
            Spacer(minLength: 5)
            Button {
                if included { session.packagePlan.remove(item.id) } else { session.packagePlan.add(item) }
            } label: {
                if included { Label("Aus Plan entfernen", systemImage: "minus.circle.fill") }
                else if current != nil { Label("Währung im Plan wechseln", systemImage: "arrow.triangle.2.circlepath") }
                else { Label("Zum Budgetplan", systemImage: "plus.circle") }
            }
            .labelStyle(.iconOnly)
            .help(included ? "Aus Plan entfernen" : (current != nil ? "Währung im Plan wechseln" : "Zum Budgetplan"))
            .disabled(current == nil && session.packagePlan.entries.count >= PackagePlan.limit)
        }.buttonStyle(.borderless)
    }
}

struct MarketAlternatives: View {
    let currency: String
    let filtered: Bool
    let reset: (String) -> Void
    @Environment(Session.self) private var session
    @State private var available: [String] = []
    var body: some View {
        HStack {
            if filtered { Button("Filter zurücksetzen") { reset(currency) } }
            ForEach(available, id: \.self) { currency in
                Button(currency) { reset(currency) }
            }
            NavigationLink("Budgetplan") { PackageBudget() }
        }
        .buttonStyle(.bordered)
        .task(id: currency) {
            available = []
            for candidate in Market.currencies where candidate != currency {
                let path = Routes.query("/sponsoring/packages", [("currency", candidate)])
                let page: MarketPage<CatalogPackage>? = try? await session.api.get(path)
                guard !Task.isCancelled else { return }
                if page?.items.isEmpty == false { available.append(candidate) }
            }
        }
    }
}

struct SponsorGuide: View {
    var body: some View {
        Form {
            Section("Beispiel für ein Media-Kit") {
                Label("Fiktives Beispiel. Dieses Paket ist nicht buchbar.", systemImage: "info.circle")
                    .font(.callout).foregroundStyle(.secondary)
                MemberRow(title: "Studio Lago · Outdoor-Podcast",
                          subtitle: "Kurze Ausflüge mit dem Zug für Familien in der Deutschschweiz.",
                          detail: "2’400 Follower · 36 Folgen", icon: "mountain.2")
                MemberRow(title: "60 Sekunden in einer Folge",
                          subtitle: "Empfehlung, Link in den Folgenotizen und eine Freigaberunde. Keine Weiterverwendung in Anzeigen.",
                          detail: "CHF 480 · 7 Tage ab Zahlung", icon: "mic")
                MemberRow(title: "Beispielbericht",
                          detail: "1’600 Einblendungen · 120 Klicks · CHF 4 je Klick", icon: "chart.bar")
                HStack {
                    NavigationLink("Briefing vorbereiten") { SponsorBriefEditor() }
                    SponsorCampaignButton()
                }.buttonStyle(.bordered)
            }
            Section("So funktioniert die Zusammenarbeit") {
                DisclosureGroup("Wie finde ich passende Creator?") {
                    Text("Vergleiche Media-Kits oder schreibe eine Kampagne aus. Die Zahlen garantieren keine Reichweite.")
                }
                DisclosureGroup("Wann bezahle ich?") {
                    Text("Ausschreiben und Bewerben sind kostenlos. Eine Auswahl reserviert Budget. Prüfe den Gesamtpreis an der Kasse und verknüpfe den bezahlten Auftrag mit der Bewerbung.")
                }
                DisclosureGroup("Was passiert bei ausbleibender Lieferung?") {
                    Text("Die Lieferfrist beginnt mit der Zahlung. Bei Ablehnung oder verpasster Annahme- oder Lieferfrist wird eine Rückerstattung eingeleitet.")
                }
                DisclosureGroup("Was muss vorab feststehen?") {
                    Text("Lege Plattformen, Zeitraum, Korrekturen, Nutzungsrechte und Exklusivität vor Veröffentlichung fest.")
                }
                DisclosureGroup("Wie messe ich das Ergebnis?") {
                    Text("Nach beidseitiger Freigabe einer bezahlten Folgenpartnerschaft kannst du den PDF-Bericht herunterladen.")
                }
                if let url = Routes.url("/hilfe/artikel/marktplatz"), let route = HelpRoute(url) {
                    NavigationLink("Anleitung zum Marktplatz") { MacHelp(route: route) }
                }
            }
        }.formStyle(.grouped).navigationTitle("Sponsoring")
    }
}

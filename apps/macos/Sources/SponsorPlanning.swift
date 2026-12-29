import SwiftUI
import UniformTypeIdentifiers

extension SponsorBrief {
    var campaign: MarketListing {
        let budget = values[5].trimmedMarketText.uppercased()
        let currency = Market.currencies.first { budget.hasPrefix($0) || budget.hasSuffix($0) }
        let value = currency.map { code in
            budget.hasPrefix(code) ? String(budget.dropFirst(code.count)) : String(budget.dropLast(code.count))
        } ?? budget
        return MarketListing(
            brand: values[0], field: field,
            brief: [values[1], values[2]].filter { !$0.isEmpty }.joined(separator: "\n\n"),
            deliverables: [values[3], values[4]].filter { !$0.isEmpty }.joined(separator: "\n\n"),
            rights: values[6], budget: Market.sponsorMinor(value) ?? 0, currency: currency ?? "CHF")
    }
    var invalidBudget: Bool { !values[5].trimmedMarketText.isEmpty && campaign.budget == 0 }
    var tooLong: Bool {
        let data = campaign
        return data.brand.utf16.count > 80 || data.brief.utf16.count > 1600
            || data.deliverables.utf16.count > 650 || data.rights.utf16.count > 450
    }
    var canImport: Bool { valid && !empty && !invalidBudget && !tooLong }

    // The brief never leaves the Mac for matching. Only these three public filters may be sent.
    var matchPath: String {
        let data = campaign
        return Routes.query("/sponsoring/packages", [
            ("currency", data.currency), ("field", data.field),
            ("max_minor", data.budget > 0 ? String(data.budget) : nil)
        ])
    }
    struct Match: Identifiable {
        let item: CatalogPackage
        let terms: [String]
        var id: String { item.id }
    }
    func ranked(_ items: [CatalogPackage]) -> [Match] {
        let source = values[1...3].joined(separator: " ").lowercased()
        var seen = Set<String>()
        let words = source.split { !$0.isLetter && !$0.isNumber }.map(String.init)
            .filter { $0.count >= 4 && seen.insert($0).inserted }
        let ordered = items.map { item in
            let text = (item.title + " " + (item.description ?? "")).lowercased()
            return Match(item: item, terms: words.filter { text.contains($0) })
        }.sorted { first, second in
            if first.terms.count != second.terms.count { return first.terms.count > second.terms.count }
            return first.item.amountMinor < second.item.amountMinor
        }
        var creators = Set<String>()
        return Array(ordered.filter { creators.insert($0.item.handle).inserted }.prefix(3))
    }
}

struct SponsorMatches: View {
    let brief: SponsorBrief
    @Environment(Session.self) private var session
    @State private var loader = MarketLoader<MarketPage<CatalogPackage>>()
    var body: some View {
        Group {
            if let error = loader.errorText {
                Retry(error: error) { await load() }
            } else if let page = loader.value {
                if page.items.isEmpty { Label("Keine passenden Pakete", systemImage: "shippingbox") }
                ForEach(brief.ranked(page.items)) { match in
                    VStack(alignment: .leading, spacing: 5) {
                        CatalogRow(item: match.item)
                        if !match.terms.isEmpty {
                            Label(match.terms.prefix(3).joined(separator: " · "), systemImage: "text.magnifyingglass")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            } else { ProgressView() }
        }.task(id: brief.matchPath) { await load() }
    }
    private func load() async { await loader.fetch(brief.matchPath, api: session.api) }
}

// Keep the optional local draft in memory only until consumed. The timer never captures its contents.
@MainActor enum SponsorCampaignHandoff {
    static let path = "/kooperationen?neu=1"
    private static var expiry: Task<Void, Never>?

    static func stage(_ listing: MarketListing?, in navigation: MacNavigation) {
        expiry?.cancel()
        navigation.pendingCampaign = listing
        guard listing != nil else { expiry = nil; return }
        expiry = Task { @MainActor [weak navigation] in
            do { try await Task.sleep(for: .seconds(900)) } catch { return }
            guard !Task.isCancelled, let navigation else { return }
            expire(in: navigation)
        }
    }

    static func take(from navigation: MacNavigation) -> MarketListing? {
        let pending = navigation.pendingCampaign
        stage(nil, in: navigation)
        return pending
    }

    static func expire(in navigation: MacNavigation) {
        if take(from: navigation) != nil, navigation.afterLogin == path {
            // Return to the brand workspace with the import action, never to an apparently empty new draft.
            navigation.afterLogin = "/kooperationen?tab=brand"
        }
    }
}

struct SponsorCampaignButton: View {
    var imported: MarketListing?
    var onHandoff: (() -> Void)?
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    var body: some View {
        Button {
            // Never put the brand, budget or other private draft values into a URL.
            onHandoff?()
            SponsorCampaignHandoff.stage(imported, in: navigation)
            if session.member == nil {
                navigation.afterLogin = SponsorCampaignHandoff.path
                session.signInPage = session.phase == .confirmation ? .code : .email
            } else {
                navigation.go(SponsorCampaignHandoff.path)
            }
        } label: {
            if imported == nil { Text("Kampagne ausschreiben") } else { Text("Als Kampagnenentwurf übernehmen") }
        }
    }
}

struct NewSponsorCampaign: View {
    @Environment(MacNavigation.self) private var navigation
    @State private var showNew = false
    @State private var opened = false
    @State private var imported: MarketListing?
    @State private var savedID: String?
    var body: some View {
        PartnershipDesk(tab: "brand")
            .onAppear {
                guard !opened else { return }
                opened = true
                imported = SponsorCampaignHandoff.take(from: navigation)
                showNew = true
            }
            .sheet(isPresented: $showNew, onDismiss: {
                imported = nil
                if let savedID { navigation.go(Routes.query("/kooperationen", [("kampagne", savedID)])) }
                else { navigation.go("/kooperationen?tab=brand") }
            }) {
                CampaignEditor(imported: imported) { savedID = $0 }
            }
    }
}

struct SponsorBudget: Equatable {
    var currency = "CHF"
    var limits: [String: String] = [:]
    var parts = 1
    var amount: String {
        get { limits[currency] ?? "" }
        set { limits[currency] = newValue }
    }
    var cap: Int? { Market.sponsorMinor(amount) }
    var valid: Bool {
        (1...99).contains(parts) && limits.values.allSatisfy { $0.isEmpty || Market.sponsorMinor($0) != nil }
            && limits.values.contains { !$0.isEmpty }
    }
    func cost(_ plan: PackagePlan) -> Int {
        plan.totals.first { $0.currency == currency }?.amountMinor ?? 0
    }
    func allowance(_ plan: PackagePlan) -> Int {
        guard let cap, (1...99).contains(parts) else { return 0 }
        return max(0, cap - cost(plan)) / parts
    }
}

extension PackagePlan {
    func report(language: String) -> String {
        var rows = ["Ovateo · " + MacLanguage.text("Budgetplan", language) + " · " + Market.day(.now)]
        rows += entries.map { item in
            "\(item.name) (@\(item.handle)) · \(item.title) · \(item.price) · \(Market.delivery(item.deliveryDays))"
        }
        rows.append(totals.map(\.label).joined(separator: "\n"))
        rows.append(MacLanguage.text("Unverbindliche Planung. Preise und Verfügbarkeit können sich ändern.", language))
        if !entries.isEmpty { rows.append(share.absoluteString) }
        return rows.joined(separator: "\n\n")
    }
}

struct SponsorCalculator: View {
    @Environment(Session.self) private var session
    @Environment(\.locale) private var locale
    let plan: PackagePlan
    @State private var budget = SponsorBudget()
    @State private var restored = false
    @State private var saved = false
    var body: some View {
        Section("Budgetrechner") {
            HStack(spacing: 14) {
                Picker("Währung", selection: $budget.currency) {
                    ForEach(Market.currencies, id: \.self) { Text($0) }
                }.pickerStyle(.segmented).labelsHidden().frame(maxWidth: 240)
                TextField("Gesamtbudget", text: $budget.amount, prompt: Text("1’500.50"))
                    .textFieldStyle(.roundedBorder)
            }
            Stepper(value: $budget.parts, in: 1...99) {
                LabeledContent("Weitere Platzierungen", value: budget.parts.formatted())
            }
            if let cap = budget.cap { balance(cap: cap) }
            else if !budget.amount.isEmpty { Text("Gib einen Betrag von 0,01 bis 999999,99 ein.").foregroundStyle(.red) }
            HStack {
                Button("Budgets sichern") {
                    session.packagePlan.budget = budget
                    saved = true
                }.disabled(!budget.valid)
                if saved { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green).accessibilityLabel("Gesichert") }
                if !plan.entries.isEmpty {
                    SponsorTextExport(filename: "Ovateo-Budgetplan.txt",
                                      content: plan.report(language: locale.language.languageCode?.identifier ?? "de"))
                }
                Spacer()
                Button("Budgets löschen", role: .destructive) {
                    session.packagePlan.budget = nil
                    budget = SponsorBudget(currency: plan.entries.last?.currency ?? "CHF")
                    saved = false
                }.disabled(session.packagePlan.budget == nil && budget.limits.isEmpty)
            }.buttonStyle(.bordered)
        }
        .onAppear {
            if !restored {
                restored = true
                budget = session.packagePlan.budget ?? SponsorBudget(currency: plan.entries.last?.currency ?? "CHF")
            }
        }
        .onChange(of: budget) { saved = false }
    }
    private func balance(cap: Int) -> some View {
        let cost = budget.cost(plan)
        let remainder = cap - cost
        let allowance = budget.allowance(plan)
        return VStack(alignment: .leading, spacing: 10) {
            ProgressView(value: Double(min(cost, cap)), total: Double(cap)).accessibilityLabel("Budget belegt")
            if remainder < 0 {
                LabeledContent("Über Budget", value: Market.money(-remainder, budget.currency)).foregroundStyle(.red)
            } else {
                LabeledContent("Restbudget", value: Market.money(remainder, budget.currency))
            }
            if remainder > 0 {
                LabeledContent("Pro weiterer Platzierung", value: Market.money(allowance, budget.currency))
            }
            if allowance > 0 {
                NavigationLink("Passende Pakete") {
                    PackageCatalog(initialFilter: MarketFilter(currency: budget.currency, limit: Market.input(allowance), sort: "price"))
                }
            }
        }.monospacedDigit().padding(.vertical, 8)
    }
}

struct SponsorTextExport: View {
    let filename: String
    let content: String
    @State private var issue: String?
    var body: some View {
        Button("Als Text sichern", systemImage: "square.and.arrow.down") {
            let panel = NSSavePanel()
            panel.allowedContentTypes = [.plainText]
            panel.nameFieldStringValue = filename
            guard panel.runModal() == .OK, let url = panel.url else { return }
            do { try content.write(to: url, atomically: true, encoding: .utf8) }
            catch { issue = error.localizedDescription }
        }.problem($issue)
    }
}

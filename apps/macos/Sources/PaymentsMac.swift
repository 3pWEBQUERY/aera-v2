import AppKit
import SwiftUI

enum MacCheckout {
    static let returned = Notification.Name("OvateoCheckoutReturned")

    @MainActor static func supports(_ quote: Record, method: String, kind: String) -> Bool {
        guard let amount = quote["total"]["amount_minor"].raw as? Int, amount >= 0 else { return false }
        if !method.isEmpty {
            return kind == "tier" && quote["saved_methods"].array.contains { $0.id == method && !MacSavedMethod(data: $0).expired() }
        }
        if quote["desktop_checkout"].bool || (GuestPurchase.allowed(kind) && quote["desktop_guest_checkout"].bool) {
            return ["CHF", "EUR", "USD"].contains(quote["total"]["currency"].string)
        }
        return kind != "tier" && amount == 0 && !quote["trial"].exists
    }

    static func amount(_ text: String, minimum: Int) -> Int? {
        guard let amount = Market.minor(text), amount >= max(100, minimum), amount <= 100_000 else { return nil }
        return amount
    }
    static func matches(_ previous: Record?, _ next: Record) -> Bool {
        guard let previous, let amount = previous["total"]["amount_minor"].raw as? Int,
              next["total"]["amount_minor"].raw as? Int == amount,
              previous["total"]["currency"].string == next["total"]["currency"].string
        else { return false }
        // A trial can still cost zero today while its renewal amount or duration changed.
        for field in ["delivery", "credit", "discount", "gift_code_id", "promo_code", "tax", "buyer"] {
            if !NSDictionary(dictionary: [field: previous[field].raw]).isEqual(to: [field: next[field].raw]) {
                return false
            }
        }
        for field in ["days", "then"] {
            if !NSDictionary(dictionary: [field: previous["trial"][field].raw]).isEqual(to: [field: next["trial"][field].raw]) {
                return false
            }
        }
        return previous["discount_months"].number == next["discount_months"].number
            && previous["access_hours"].number == next["access_hours"].number
    }

    static func destination(_ value: Record) throws -> URL {
        guard let url = URL(string: value["checkout_url"].string), url.scheme == "https",
            url.host == "checkout.stripe.com", url.user == nil, url.password == nil, url.port == nil,
            url.path(percentEncoded: true).range(of: #"^/c/pay/cs_[A-Za-z0-9_]+$"#, options: .regularExpression) != nil
        else { throw PaymentIssue.unavailable }
        return url
    }

    @MainActor static func open(_ value: Record) throws {
        guard NSWorkspace.shared.open(try destination(value)) else { throw PaymentIssue.unavailable }
    }

    static func isReturn(_ url: URL) -> Bool { url.absoluteString == "com.ovateo.mac://payment/return" }
}

struct CreatorPlan: View {
    @Environment(Session.self) private var session
    @State private var plan = MemberResource()
    @State private var selected = ""
    @State private var estimate: Record?
    @State private var awaiting: Record?
    @State private var message = ""
    @State private var key = UUID().uuidString
    @State private var returnRevision = 0
    @State private var returning = false
    @State private var target = ""
    @State private var changing = false
    @State private var secured = false
    private let path = MacPlanChange.path

    var body: some View {
        MemberList("/plans") { _, offers, _ in
            if let error = plan.problem { Retry(error: error) { await load() } }
            if let info = plan.value {
                Section("Dein Tarif") {
                    LabeledContent("Aktuell", value: info["plan"].string.capitalized)
                    if info["current_period_end"].exists {
                        LabeledContent(
                            info["cancel_at_period_end"].bool ? "Gekündigt zum" : "Nächste Abrechnung",
                            value: info["current_period_end"].date)
                    }
                    if info["pending_plan"].exists && !info["cancel_at_period_end"].bool {
                        LabeledContent("Danach", value: info["pending_plan"].string.capitalized)
                    }
                    if info["payment_failed"].bool {
                        Label("Die letzte Zahlung ist fehlgeschlagen.", systemImage: "exclamationmark.triangle")
                    }
                    if let end = info["grace_ends_at"].date.nonempty {
                        LabeledContent("Zahlungsfrist", value: end)
                    }
                    if info["payment_method"].exists { Text(info["payment_method"].paymentLabel) }
                    if info["payment_method"].exists || info["payment_failed"].bool {
                        NavigationLink("Zahlungsarten") {
                            PaymentMethods(initialCurrency: info["payment_method"]["currency"].string)
                        }
                    }
                    if secured { NavigationLink("Rechnungen") { PlanInvoices() } }
                    else { NavigationLink("Zweiten Faktor einrichten") { AccountSecurity() } }
                    if !message.isEmpty { Text(message).foregroundStyle(.secondary) }
                    if let awaiting {
                        ActionButton("Stripe erneut öffnen", system: "arrow.up.forward.app") {
                            try MacCheckout.open(awaiting)
                        }
                        Button("Status prüfen") { check() }
                        Button("Zurück zur Tarifwahl") {
                            self.awaiting = nil
                            target = ""
                            message = ""
                            returnRevision += 1
                        }
                    }
                }
                Section("Tarife vergleichen") {
                    let thresholds = MacPlanComparison.thresholds(offers)
                    Records(offers) { offer in
                        let code = offer["code"].string
                        let same = code == info["plan"].string
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text(code.capitalized).font(.title2.bold())
                                if same { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green) }
                                Spacer()
                                Text(offer["monthly_price"].money + " / Monat").font(.headline)
                            }
                            Text(
                                "\(offer["video_storage_minutes"].number) Minuten Videospeicher · \(offer["free_video_minutes_per_month"].number) Minuten inklusive pro Monat"
                            )
                            MacPlanFeatures(offer: offer, threshold: thresholds[code])
                            DisclosureGroup("Gebühren") {
                                Records(offer["fees"].array) { fee in
                                    LabeledContent(
                                        DeskText.label(fee["item_kind"].string),
                                        value: (Double(fee["fee_bps"].number) / 100).formatted() + " %")
                                }
                            }
                            if secured && MacPlanComparison.selectable(code, current: info) {
                                let change = MacPlanChange(api: session.api, current: info, offer: offer)
                                if selected == code, let estimate {
                                    let due = estimate["due_now"].money
                                    let date = estimate["effective_at"].date
                                    let ending = code == "standard" && info["payment_failed"].bool
                                    let note =
                                        ending
                                        ? "Der kostenpflichtige Tarif endet sofort."
                                        : "Wirksam ab " + date + " · Jetzt fällig " + due
                                    Text(note).font(.headline)
                                    if info["plan"].string == "standard", MemberInfo.values["stripe"].string.hasPrefix("pk_test_") {
                                        Label("Stripe-Testmodus im Standardbrowser", systemImage: "testtube.2")
                                    }
                                    ActionButton(
                                        "Wechsel bestätigen",
                                        confirm: code.capitalized + " für " + offer["monthly_price"].money
                                            + " pro Monat wählen? " + note
                                    ) {
                                        guard !changing else { return }
                                        changing = true
                                        defer { changing = false }
                                        let result: Record
                                        do { result = try await change.confirm(estimate, key: key) }
                                        catch PaymentIssue.changed {
                                            self.estimate = nil
                                            await load()
                                            throw PaymentIssue.changed
                                        }
                                        self.estimate = nil
                                        if result["checkout_url"].exists {
                                            target = code
                                            awaiting = result
                                            message = "Bestätigung durch Stripe ausstehend."
                                            try MacCheckout.open(result)
                                        } else {
                                            awaiting = nil
                                            message = "Änderung zum " + result["effective_at"].date + " gespeichert."
                                            await load()
                                        }
                                    }.buttonStyle(.borderedProminent)
                                } else {
                                    let label = same ? "Vormerkung aufheben" : code == "standard" ? "Tarif kündigen" : "Wechsel prüfen"
                                    ActionButton(label) {
                                        guard !changing else { return }
                                        changing = true
                                        defer { changing = false }
                                        let value = try await change.preview()
                                        selected = code
                                        estimate = value
                                        key = UUID().uuidString
                                    }
                                }
                            }
                        }.padding(.vertical, 8)
                    }
                }.disabled(awaiting != nil || changing)
            } else if plan.loading {
                ProgressView()
            }
        }.navigationTitle("Tarif und Rechnungen").task {
                await load()
                secured = (try? await session.api.record("/me")["mfa_verified"].bool) == true
            }
            .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in check() }
            .onReceive(NotificationCenter.default.publisher(for: MacCheckout.returned)) { _ in check(returned: true) }
            .task(id: returnRevision) {
                guard awaiting != nil else { return }
                for delay in [0, 1, 1, 2, 3, 4, 6, 8, 10, 12, 13] {
                    do { try await Task.sleep(for: .seconds(delay)) } catch { return }
                    guard awaiting != nil, !Task.isCancelled else { return }
                    await load(returned: returning)
                    if awaiting == nil || plan.value?["payment_open"].bool == true { return }
                }
                if !Task.isCancelled { message = "Die Bestätigung steht noch aus. Prüfe den Status später erneut." }
            }
    }
    private func check(returned: Bool = false) {
        guard awaiting != nil else { return }
        returning = returned
        returnRevision += 1
    }
    private func load(returned: Bool = false) async {
        await plan.fetch(path + (returned ? "?returned=true" : ""), session.api)
        guard !Task.isCancelled, awaiting != nil, plan.problem == nil, let value = plan.value else { return }
        switch MacPlanComparison.outcome(value, target: target) {
        case .active:
            awaiting = nil
            message = "Dein Tarif ist aktiv."
        case .different:
            awaiting = nil
            message = "Der Tarif hat sich geändert. Prüfe den aktuellen Stand."
        case .canceled:
            message = "Die Zahlung wurde abgebrochen."
        case .waiting: break
        }
    }
}

private struct PlanInvoices: View {
    var body: some View {
        MemberList("/creators/me/plan/invoices") { _, rows, _ in
            Records(rows, empty: "Noch keine Rechnungen") { row in
                HStack {
                    MemberRow(title: row["total"].money, subtitle: row["paid_at"].date, icon: "doc.text")
                    Spacer()
                    if let url = URL(string: row["url"].string), url.scheme == "https" {
                        Link("Rechnung öffnen", destination: url)
                    }
                }
            }
        }.navigationTitle("Rechnungen")
    }
}

struct MacSavedMethod {
    let data: Record

    func expired(at date: Date = .now, timeZone: TimeZone = .current) -> Bool {
        guard let year = data["exp_year"].raw as? Int, let month = data["exp_month"].raw as? Int,
              (1...12).contains(month) else { return false }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let current = calendar.dateComponents([.year, .month], from: date)
        return year < (current.year ?? 0) || (year == current.year && month < (current.month ?? 0))
    }

    var label: String {
        let wallet = ["apple_pay": "Apple Pay", "google_pay": "Google Pay"][data["wallet"].string]
        let type = data["type"].string
        let brand = data["brand"].string
        let name = brand.isEmpty ? (type == "sepa_debit" ? "SEPA" : type.uppercased())
            : brand.prefix(1).uppercased() + brand.dropFirst()
        let masked = data["last4"].string.nonempty.map { " •••• " + $0 } ?? ""
        return [wallet, name + masked].compactMap { $0 }.joined(separator: " · ")
    }
}

extension MacCheckout {
    static func needsWaiver(kind: String, extra: [String: Any]) -> Bool {
        if ["gift", "tip", "wish"].contains(kind) { return false }
        guard kind == "cart" else { return true }
        let lines = Record(extra)["lines"].array
        return lines.isEmpty || lines.contains { $0["variant"].string.isEmpty }
    }

    static func address(_ data: Record) -> String {
        let city = [data["zip"].string, data["city"].string].filter { !$0.isEmpty }.joined(separator: " ")
        return [data["name"].string, data["street"].string, city, data["country"].string]
            .filter { !$0.isEmpty }.joined(separator: "\n")
    }
}

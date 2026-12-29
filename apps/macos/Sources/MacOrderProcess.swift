import Foundation
import SwiftUI

/// Only offer a different currency for items whose price the server can resolve again.
/// In particular a reserved sponsorship, a filled cart, or a gift has a fixed quotation.
struct MacPriceSelection {
    let kind: String
    let price: Record
    let available: [Record]
    static let priced: Set<String> = ["tier", "post", "product", "bundle", "pass", "course"]

    var currencies: [String] {
        if kind == "tip" { return Market.currencies }
        guard Self.priced.contains(kind) || ["request", "booking", "group_session"].contains(kind) else { return [] }
        return Market.currencies.filter { currency in available.contains { $0["currency"].string == currency } }
    }
    var intervals: [Record] {
        guard kind == "tier" else { return [] }
        return available.filter {
            $0["currency"].string == price["currency"].string && !$0.id.isEmpty &&
            ["month", "year"].contains($0["billing_interval"].string)
        }
    }
    func selecting(_ currency: String) -> Record? {
        guard currencies.contains(currency) else { return nil }
        if kind == "tip" { return Record(["currency": currency]) }
        let choices = available.filter {
            $0["currency"].string == currency && (kind != "tier" || !$0.id.isEmpty)
        }
        return choices.first { $0["billing_interval"].string == price["billing_interval"].string } ?? choices.first
    }

    static func clean(_ code: String) -> String { code.filter { !$0.isWhitespace }.uppercased() }
    static func resume(_ source: URL?, promo: String) -> String? {
        guard let source, PurchaseOrigin.publicHandle(source) != nil,
              var link = URLComponents(url: source, resolvingAgainstBaseURL: false) else { return nil }
        var items = (link.queryItems ?? []).filter { $0.name != "rabatt" }
        if valid(promo), let code = clean(promo).nonempty {
            items.append(URLQueryItem(name: "rabatt", value: code))
        }
        link.queryItems = items.isEmpty ? nil : items
        return link.url?.absoluteString
    }
    static func valid(_ code: String) -> Bool {
        let value = clean(code)
        return value.isEmpty || value.range(of: #"^[A-Z0-9][A-Z0-9-]{2,29}\z"#, options: .regularExpression) != nil
    }
}

struct MacPricePicker: View {
    let choices: MacPriceSelection
    let choose: (Record) -> Void
    var body: some View {
        if choices.currencies.count > 1 {
            Picker("Währung", selection: Binding(
                get: { choices.price["currency"].string },
                set: { if let next = choices.selecting($0) { choose(next) } }
            )) {
                ForEach(choices.currencies, id: \.self) { Text($0).tag($0) }
            }.pickerStyle(.segmented)
        }
        if choices.intervals.count > 1 {
            Picker("Abrechnung", selection: Binding(
                get: { choices.price.id },
                set: { id in if let next = choices.intervals.first(where: { $0.id == id }) { choose(next) } }
            )) {
                ForEach(choices.intervals, id: \.id) { Text($0.priceLabel).tag($0.id) }
            }.pickerStyle(.segmented)
        }
    }
}

@MainActor protocol MacGuestOrder {
    func checkout(_ body: [String: Any], key: String?) async throws -> Record
    func status(_ token: String, returned: Bool) async throws -> Record
}
extension GuestPurchase: MacGuestOrder {}

/// The checkout token stays in memory. Only the authenticated status response grants access.
/// A fresh quote and the final order use the same buyer and the same package allocation.
@MainActor struct MacOrderProcess {
    let api: API
    var guest: (any MacGuestOrder)?
    var booking: MarketBooking?

    enum Decision {
        case changed(Record)
        case submitted(Record)
    }

    func review(_ request: [String: Any]) async throws -> Record {
        let quote: Record
        if let guest { quote = try await guest.checkout(request, key: nil) }
        else { quote = try await api.record("/checkout/quote", .post, request) }
        if booking?.campaign != nil { try booking?.checkTotal(quote) }
        guard let total = quote["total"]["amount_minor"].raw as? Int, total >= 0,
              quote["total"]["currency"].string == (request["currency"] as? String) else {
            throw PaymentIssue.unavailable
        }
        return quote
    }

    func submit(_ request: [String: Any], reviewed: Record, key: String) async throws -> Decision {
        let input = Record(request)
        let kind = input["item"]["kind"].string
        let method = input["payment_method_id"].string
        guard !kind.isEmpty, !input["creator_id"].string.isEmpty, !key.isEmpty,
              input["age_confirmed"].bool,
              !MacCheckout.needsWaiver(kind: kind, extra: input["item"].object) || input["withdrawal_waiver"].bool
        else { throw APIError.rejected }
        if let booking {
            guard kind == "request", booking.package == input["item"].id, guest == nil else { throw APIError.rejected }
            try await booking.recheck(api, creator: input["creator_id"].string)
        }
        let latest = try await review(request)
        guard MacCheckout.matches(reviewed, latest) else { return .changed(latest) }
        guard MacCheckout.supports(latest, method: method, kind: kind) else { throw PaymentIssue.unavailable }
        if latest["gift_code_id"].exists && guest != nil { throw APIError.service(409, "sign_in_first") }
        var body = request
        if latest["desktop_checkout"].bool || latest["desktop_guest_checkout"].bool {
            var expected: [String: Any] = ["amount_minor": latest["total"]["amount_minor"].number,
                                           "currency": latest["total"]["currency"].string]
            if guest != nil { expected["guest"] = true }
            body["desktop"] = expected
        }
        try Task.checkCancellation()
        let order: Record
        if let guest { order = try await guest.checkout(body, key: key) }
        else { order = try await api.record("/checkout", .post, body, key: key) }
        guard order["checkout_token"].string.nonempty != nil else { throw PaymentIssue.incomplete }
        return .submitted(order)
    }

    func status(_ token: String, returned: Bool) async throws -> Record {
        guard !token.segment.isEmpty else { throw PaymentIssue.incomplete }
        let result: Record
        if let guest { result = try await guest.status(token, returned: returned) }
        else { result = try await api.record("/checkout/" + token.segment + (returned ? "?returned=true" : "")) }
        guard ["processing", "paid", "failed", "expired"].contains(result["status"].string) else {
            throw APIError.unexpected
        }
        return result
    }

    /// A delayed response from an earlier attempt must never change a retry or consume its cart.
    static func accepts(token: String, current: Record?, previous: Record?, response: Record) -> Bool {
        guard current?["checkout_token"].string == token else { return false }
        if previous?["status"].string == "paid" { return false }
        if let last = previous?["status"].string, ["failed", "expired"].contains(last) {
            return response["status"].string == "paid"
        }
        return true
    }
}

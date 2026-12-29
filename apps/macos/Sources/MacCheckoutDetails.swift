import SwiftUI

struct PurchaseNote {
    var sender = ""
    var recipient = ""
    var message = ""

    var valid: Bool {
        sender.marketLength(0, 80) && message.marketLength(0, 300)
            && (recipient.trimmedMarketText.isEmpty || GuestPurchase.email(recipient) != nil)
    }
    func fields(for kind: String) -> [String: String] {
        var result = [String: String]()
        if kind == "tip" || kind == "gift" { result["message"] = message.trimmedMarketText.nonempty }
        if kind == "gift" {
            result["sender_name"] = sender.trimmedMarketText.nonempty
            result["recipient_email"] = GuestPurchase.email(recipient)
        }
        return result
    }
}

struct PurchaseNoteFields: View {
    let kind: String
    @Binding var note: PurchaseNote
    var body: some View {
        if kind == "gift" {
            TextField("Absendername (optional)", text: $note.sender)
            TextField("E-Mail des Empfängers (optional)", text: $note.recipient)
                .textContentType(.emailAddress).privacySensitive()
            Text("Ohne Empfängeradresse kannst du den Geschenklink nach dem Kauf selbst weitergeben.")
                .font(.callout).foregroundStyle(.secondary)
        }
        TextField("Nachricht (optional)", text: $note.message, axis: .vertical).lineLimit(2...5)
        if !note.valid {
            Text("Prüfe die E-Mail-Adresse, den Namen (max. 80 Zeichen) und die Nachricht (max. 300 Zeichen).")
                .font(.callout).foregroundStyle(.red)
        }
    }
}

struct MacGiftPrices {
    let item: Record
    var monthly: [Record] {
        item["prices"].array.filter { $0["billing_interval"].string == "month" }
    }
    func total(_ price: Record, months: Int) -> Record {
        let currency = price["currency"].string
        var amount = price["amount_minor"].number * months
        if months == 12, let year = item["prices"].array.first(where: {
            $0["currency"].string == currency && $0["billing_interval"].string == "year"
        }) {
            amount = min(amount, year["amount_minor"].number)
        }
        return Record(["currency": currency, "amount_minor": amount])
    }
}

struct MacGiftOptions: View {
    let creator: Record
    let item: Record
    let price: Record
    @State private var currency = ""
    var body: some View {
        let prices = MacGiftPrices(item: item)
        let chosen = prices.monthly.first { $0["currency"].string == currency } ?? price
        Section("Mitgliedschaft verschenken") {
            if prices.monthly.count > 1 {
                Picker("Währung", selection: Binding(get: { chosen["currency"].string }, set: { currency = $0 })) {
                    ForEach(prices.monthly, id: \.id) { offer in
                        Text(offer["currency"].string).tag(offer["currency"].string)
                    }
                }.pickerStyle(.segmented)
            }
            ForEach([1, 3, 6, 12], id: \.self) { months in
                let total = prices.total(chosen, months: months)
                NavigationLink {
                    CheckoutView(creatorID: creator.id, kind: "gift", item: item, price: total, extra: ["months": months])
                } label: {
                    LabeledContent(Market.months(months), value: total.money)
                }
            }
        }
    }
}

struct MacQuoteDetails: View {
    let quote: Record
    let kind: String
    let note: PurchaseNote
    let price: Record
    var body: some View {
        if let buyer = quote["buyer"]["email"].string.nonempty {
            LabeledContent("Konto", value: buyer).privacySensitive()
        }
        if kind == "gift", let email = GuestPurchase.email(note.recipient) {
            LabeledContent("Empfänger", value: email).privacySensitive()
        }
        if let message = note.message.trimmedMarketText.nonempty {
            LabeledContent("Nachricht", value: message).privacySensitive()
        }
        if let method = quote["delivery"]["method"].string.nonempty { LabeledContent("Lieferung", value: method) }
        if let code = quote["promo_code"].string.nonempty { LabeledContent("Gutscheincode", value: code) }
        if let name = quote["sale"].name.nonempty { LabeledContent("Aktion", value: name) }
        if quote["sale"]["ends_at"].exists { LabeledContent("Gültig bis", value: quote["sale"]["ends_at"].date) }
        if quote["discount_months"].number > 0 {
            LabeledContent("Rabattdauer", value: Market.months(quote["discount_months"].number))
        }
        if kind == "tier", quote["trial"].exists || quote["discount"].exists {
            let then = quote["trial"]["then"].money.nonempty ?? price.money
            if price["billing_interval"].string == "year" { LabeledContent("Danach pro Jahr", value: then) }
            else { LabeledContent("Danach pro Monat", value: then) }
        }
        if quote["access_hours"].exists {
            LabeledContent("Zugang in Stunden", value: quote["access_hours"].number.formatted())
        }
        if quote["tax_rate_bps"].exists {
            let tax = Double(quote["tax_rate_bps"].number) / 10000
            LabeledContent("Steuersatz", value: tax.formatted(.percent.precision(.fractionLength(0...2))))
        }
        if quote["total"]["amount_minor"].number > 0 || quote["trial"].exists {
            let methods = quote["payment_methods"].array.map { method in
                ["card": "Karte", "apple_pay": "Apple Pay", "google_pay": "Google Pay",
                 "sepa_debit": "SEPA", "twint": "TWINT"][method.string] ?? method.string
            }
            if !methods.isEmpty { LabeledContent("Zahlungsarten", value: methods.joined(separator: " · ")) }
        }
    }
}

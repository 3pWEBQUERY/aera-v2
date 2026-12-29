import AppKit
import CoreText
import PDFKit
import UniformTypeIdentifiers

struct Parcel {
    static let stages = [
        "new", "making", "ready", "sent", "done", "return_requested", "return_approved", "returned", "review",
    ]
    static let labels = [
        "new": "Neu", "making": "In Herstellung", "ready": "Bereit", "sent": "Versendet", "done": "Abgeschlossen",
        "return_requested": "Rückgabe angefragt", "return_approved": "Rückgabe genehmigt", "returned": "Zurückgegeben",
        "review": "Prüfung",
    ]
    static let transitions = [
        "new": ["making", "ready", "sent"], "making": ["ready", "sent"], "ready": ["sent", "done"], "sent": ["done"],
        "return_requested": ["return_approved", "done"], "return_approved": ["returned"],
        "review": ["making", "ready"],
    ]
    let order: Record
    var details: Record { order["details"] }
    var status: String { order["status"].string }
    var active: Bool { ["paid", "partially_refunded"].contains(order["payment_status"].string) }
    var refundable: Bool { active && !order["payment"].string.isEmpty }
    var allowed: [String] {
        guard active || (order["payment_status"].string == "refunded" && status.hasPrefix("return_")) else { return [] }
        let pickup = details["pickup"].bool
        return ([status] + (Self.transitions[status] ?? [])).filter { stage in
            if pickup && stage == "sent" { return false }
            if !pickup && status == "ready" && stage == "done" { return false }
            return true
        }
    }
    static func address(_ row: Record) -> String {
        [
            row.name, row["street"].string, (row["zip"].string + " " + row["city"].string).trimmedMarketText,
            row["country"].string,
        ]
        .filter { !$0.isEmpty }.joined(separator: "\n")
    }
    static func tracking(_ text: String) -> URL? {
        guard text.marketLength(1, 800), let url = URL(string: text.trimmedMarketText), Routes.secure(url),
            url.host?.isEmpty == false
        else { return nil }
        return url
    }
    func update(stage: String, code: String, url: String) throws -> [String: Any] {
        guard allowed.contains(stage), code.marketLength(0, 100),
            url.trimmedMarketText.isEmpty || Self.tracking(url) != nil
        else { throw EditFailure("Prüfe den Status, die Sendungsnummer und den HTTPS-Link.") }
        return [
            "status": stage, "tracking": code.trimmedMarketText.nonempty as Any? ?? NSNull(),
            "tracking_url": url.trimmedMarketText.nonempty as Any? ?? NSNull(),
        ]
    }
    func refund(_ amount: String) throws -> [String: Any] {
        guard refundable else { throw APIError.rejected }
        var result: [String: Any] = ["reason": "requested"]
        if !amount.trimmedMarketText.isEmpty {
            let value = amount.trimmedMarketText.replacingOccurrences(of: ",", with: ".")
            guard value.range(of: "^[0-9]{1,9}([.][0-9]{1,2})?$", options: .regularExpression) != nil,
                let price = Decimal(string: value, locale: Locale(identifier: "en_US_POSIX")), price > 0,
                price * 100 <= Decimal(order["total"].number)
            else {
                throw EditFailure(
                    "Gib einen Teilbetrag bis zur Bestellsumme ein oder lasse das Feld für den gesamten Restbetrag leer."
                )
            }
            result["amount_minor"] = NSDecimalNumber(decimal: price * 100).intValue
        }
        return result
    }
    func money(_ value: Int) -> String {
        Record(["amount_minor": value, "currency": order["currency"].string] as [String: Any]).money
    }
    static func photo(_ value: String) -> Data? {
        let prefix = "data:image/jpeg;base64,"
        guard value.hasPrefix(prefix), value.utf8.count <= 8 * 1024 * 1024,
            let bytes = Data(base64Encoded: String(value.dropFirst(prefix.count))),
            bytes.starts(with: [0xff, 0xd8, 0xff])
        else { return nil }
        return bytes
    }
    @MainActor func document(sender: Record, label: Bool) throws -> Data {
        let text = NSMutableAttributedString()
        func line(_ value: String, size: CGFloat = 12, bold: Bool = false) {
            let font = bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.systemFont(ofSize: size)
            text.append(
                NSAttributedString(string: value + "\n", attributes: [.font: font, .foregroundColor: NSColor.black]))
        }
        if label {
            guard sender.exists, !details["pickup"].bool else { throw APIError.rejected }
            line("Absender", size: 10, bold: true)
            line(Self.address(sender) + "\n", size: 10)
            line(Self.address(details["address"]), size: 17, bold: true)
        } else {
            line("Lieferschein", size: 24, bold: true)
            line(order["creator"].string + " · " + order["created"].date)
            line(order.id + "\n", size: 10)
            line(details["pickup"].bool ? "Abholung" : "Lieferadresse", bold: true)
            line(Self.address(details["address"]) + "\n")
            for item in details["lines"].array {
                line(
                    String(item["qty"].number) + " × " + item.name + "   " + money(item["amount"].number), size: 14,
                    bold: true)
                line(
                    [item["label"].string, item["sku"].string, item["warehouse"].string].filter { !$0.isEmpty }.joined(
                        separator: " · "))
                for answer in item["answers"].array {
                    line(
                        answer["label"].string + " · "
                            + (answer["image"].bool ? "Foto beigefügt" : answer["value"].string))
                }
                line("")
            }
            line(details["rate"].string + " · " + details["delivery"].string + " · " + money(details["postage"].number))
            if details["discount"].number > 0 { line("Enthaltener Rabatt · " + money(details["discount"].number)) }
            line("Gesamt · " + money(order["total"].number) + "\n", size: 16, bold: true)
            line(details["note"].string)
            line(details["returns"].string)
        }
        let data = NSMutableData()
        var page = label ? CGRect(x: 0, y: 0, width: 420, height: 298) : CGRect(x: 0, y: 0, width: 595, height: 842)
        guard let consumer = CGDataConsumer(data: data),
            let context = CGContext(consumer: consumer, mediaBox: &page, nil)
        else { throw APIError.unexpected }
        let framesetter = CTFramesetterCreateWithAttributedString(text)
        let path = CGPath(rect: page.insetBy(dx: label ? 22 : 40, dy: label ? 18 : 42), transform: nil)
        var start = 0
        while start < text.length {
            let frame = CTFramesetterCreateFrame(framesetter, CFRange(location: start, length: 0), path, nil)
            let count = CTFrameGetVisibleStringRange(frame).length
            guard count > 0, !label || count == text.length else {
                throw EditFailure("Die Adresse ist für das Etikett zu lang.")
            }
            context.beginPDFPage(nil)
            context.textMatrix = .identity
            CTFrameDraw(frame, context)
            context.endPDFPage()
            start += count
        }
        context.closePDF()
        return data as Data
    }
    @MainActor func export(sender: Record, label: Bool, printNow: Bool) throws {
        let bytes = try document(sender: sender, label: label)
        if printNow {
            guard let pdf = PDFDocument(data: bytes), let info = NSPrintInfo.shared.copy() as? NSPrintInfo,
                let operation = pdf.printOperation(for: info, scalingMode: .pageScaleDownToFit, autoRotate: true)
            else { throw APIError.unexpected }
            operation.showsPrintPanel = true
            operation.run()
        } else {
            let panel = NSSavePanel()
            panel.allowedContentTypes = [.pdf]
            panel.nameFieldStringValue = (label ? "Adressetikett-" : "Lieferschein-") + order.id + ".pdf"
            if panel.runModal() == .OK, let url = panel.url { try bytes.write(to: url, options: .atomic) }
        }
    }
}

extension Parcel {
    var canRequestReturn: Bool { active && ["sent", "done"].contains(status) && !order.id.segment.isEmpty }
    @MainActor func requestReturn(_ reason: String, api: API) async throws {
        let note = reason.trimmedMarketText
        guard canRequestReturn, note.marketLength(1, 500) else { throw APIError.rejected }
        let reply = try await api.record("/me/shipments/" + order.id.segment + "/return", .post, ["note": note])
        guard reply["ok"].bool else { throw APIError.unexpected }
    }
    @MainActor func save(stage: String, code: String, url: String, api: API) async throws {
        guard !order.id.segment.isEmpty else { throw APIError.rejected }
        let request = try update(stage: stage, code: code, url: url)
        let reply = try await api.record("/shop/orders/" + order.id.segment, .patch, request)
        guard reply["ok"].bool else { throw APIError.unexpected }
    }
}

import Foundation

struct StudioPeriod: Equatable {
    static let choices = [7, 30, 90, 365]
    let days: [String]
    let prior: [String]
    init(_ count: Int, zone: TimeZone, now: Date = .now) {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        let end = cal.startOfDay(for: now)
        let size = Self.choices.contains(count) ? count : 30
        let range = (0..<(size * 2)).compactMap { offset -> String? in
            guard let date = cal.date(byAdding: .day, value: 1 - size * 2 + offset, to: end) else { return nil }
            let parts = cal.dateComponents([.year, .month, .day], from: date)
            return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
        }
        days = Array(range.suffix(size))
        prior = Array(range.prefix(size))
    }
    func route(_ base: String, previous: Bool = false, forum: String = "") -> String {
        let series = previous ? prior : days
        var path = base + "?from=" + (series.first ?? "") + "&to=" + (series.last ?? "")
        if base == "/analytics/forums", UUID(uuidString: forum) != nil { path += "&forum_id=" + forum.segment }
        return path
    }
}

struct StudioMetrics {
    static let metrics = [
        "revenue", "visits", "new_members", "mrr", "active_members", "post_views", "churn_bps", "recovered_payments",
    ]
    static let defaults = Array(metrics.prefix(4))
    static let names = [
        "visits": "Besuche", "revenue": "Umsatz", "mrr": "Monatlich wiederkehrender Umsatz",
        "active_members": "Aktive Mitglieder",
        "churn_bps": "Abwanderung", "recovered_payments": "Gerettete Zahlungen", "post_views": "Beitragsaufrufe",
        "new_members": "Neue Mitglieder", "views": "Aufrufe", "clicks": "Klicks", "new_threads": "Neue Themen",
        "replies": "Antworten",
    ]
    static func visible(_ input: String) -> [String] {
        var seen = Set<String>()
        let result = input.split(separator: ",").map(String.init).filter {
            metrics.contains($0) && seen.insert($0).inserted
        }
        return result.isEmpty ? defaults : result
    }
    struct Point: Identifiable, Equatable {
        let id: Int
        let day: String
        let value: Int
    }
    let summary: Record
    let days: [String]
    var currencies: [String] {
        let codes = (summary["series"].array + summary["mrr"].array + summary["recovered_amount"].array).map {
            $0["currency"].string
        }
        return Market.currencies.filter { codes.contains($0) }
    }
    func series(_ metric: String, currency: String) -> [Point] {
        let isForum = summary["new_threads"].exists
        let level = !isForum && ["mrr", "active_members", "churn_bps"].contains(metric)
        var totals = [String: Int]()
        for point in summary["series"].array {
            let key = point["day"].string
            if isForum {
                totals[key, default: 0] += point[metric].number
            } else if point["metric"].string == metric
                && (!point["currency"].exists || point["currency"].string == currency)
            {
                totals[key, default: 0] += point["value"].number
            }
        }
        var previous = 0
        var buckets = [Point]()
        let size = days.count >= 91 ? 7 : 1
        var total = 0
        var start = days.first ?? ""
        for (index, day) in days.enumerated() {
            previous = totals[day] ?? (level ? previous : 0)
            total = level ? previous : total + previous
            if (days.count - index - 1) % size == 0 {
                buckets.append(Point(id: buckets.count, day: start, value: total))
                total = 0
                if index + 1 < days.count { start = days[index + 1] }
            }
        }
        return buckets
    }
    func value(_ metric: String, currency: String) -> Int? {
        if metric == "mrr" {
            return summary["mrr"].array.first { $0["currency"].string == currency }?["amount_minor"].number ?? 0
        }
        if metric == "churn_bps" && !summary[metric].exists { return nil }
        if let number = summary[metric].raw as? Int { return number }
        let values = series(metric, currency: currency)
        return metric == "active_members" ? (values.last?.value ?? 0) : values.reduce(0) { $0 + $1.value }
    }
    static func display(_ input: Int?, metric: String, currency: String) -> String {
        guard let input else { return "–" }
        if ["revenue", "mrr"].contains(metric) {
            return Record(["amount_minor": input, "currency": currency] as [String: Any]).money
        }
        if metric.hasSuffix("_bps") {
            return (Double(input) / 10000).formatted(.percent.precision(.fractionLength(0...2)))
        }
        return input.formatted()
    }
    static func label(_ key: String) -> String {
        names[key] ?? [
            "direct": "Direkt", "social": "Soziale Medien", "search": "Suche", "mobile": "Mobilgerät",
            "other": "Sonstige", "desktop": "Computer", "post": "Beitrag", "course": "Kurs", "product": "Produkt",
            "subscription": "Mitgliedschaft", "tip": "Trinkgeld", "bundle": "Paket", "unknown": "Unbekannt",
        ][key] ?? DeskText.label(key)
    }
}

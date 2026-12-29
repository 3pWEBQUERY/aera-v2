import SwiftUI

struct CreatorReferrals: View {
    @State private var copied = false
    static func earnings(_ rows: Record) -> String {
        rows.array.map(\.money).filter { !$0.isEmpty }.joined(separator: " · ")
    }
    var body: some View {
        MemberList("/referrals") { info, _, _ in
            Section("Partnerprogramm") {
                if let url = URL(string: info["url"].string), Routes.primary(url), url.path.hasPrefix("/w/") {
                    HStack(spacing: 12) {
                        Image(systemName: "person.2.wave.2.fill").font(.largeTitle).foregroundStyle(Color.ovateo)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Creator einladen").font(.title2.bold())
                            Text(url.absoluteString).font(.callout).foregroundStyle(.secondary).textSelection(.enabled)
                        }
                        Spacer()
                        Button(copied ? "Kopiert" : "Link kopieren", systemImage: copied ? "checkmark" : "doc.on.doc") {
                            NSPasteboard.general.clearContents()
                            copied = NSPasteboard.general.setString(url.absoluteString, forType: .string)
                        }
                        ShareLink(item: url).labelStyle(.iconOnly)
                    }.padding(.vertical, 12)
                }
                LabeledContent("Anteil", value: (Double(info["share_bps"].number) / 10000).formatted(.percent.precision(.fractionLength(0...2))))
                if !info["earned"].array.isEmpty { LabeledContent("Einnahmen", value: Self.earnings(info["earned"])) }
            }
            Section("Eingeladene Creator") {
                let rows = info["conversions"].array
                if rows.isEmpty { Text("Noch keine Einladungen angenommen").foregroundStyle(.secondary) }
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(row["creator_name"].string.nonempty ?? "Unveröffentlicht").font(.headline)
                            if let end = row["ends_at"].string.apiDate {
                                Label(end.formatted(date: .long, time: .omitted), systemImage: end > Date() ? "calendar" : "clock.badge.checkmark")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        Spacer()
                        Text(Self.earnings(row["earned"])).fontWeight(.semibold)
                    }
                }
            }
        }.navigationTitle("Partnerprogramm")
    }
}

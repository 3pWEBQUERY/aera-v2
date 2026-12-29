import SwiftUI

/// Keep the published block and role preview in sync with offerItems in website/content.tsx.
struct WebsiteOfferSelection {
  let sections: [OfferGroup]
  let entries: [OfferGroup: [OfferEntry]]
  let showTip: Bool

  init(page: Record, area: String, options: Record, previewTargets: [Record]? = nil) {
    let groups: [OfferGroup]
    var manual = false
    var limit: Int?
    switch area {
    case "shop": groups = [.products, .bundles]
    case "courses": groups = [.courses]
    case "club":
      manual = options["order"].string == "manual"
      if manual || options["offers"].string == "memberships" { groups = [.tiers] }
      else if options["offers"].string == "other" { groups = [.extras] }
      else { groups = [.tiers, .extras] }
      if !manual && options["view"].string == "slider" && options["limit"].number > 0 {
        limit = options["limit"].number
      }
    default: groups = []
    }
    var selected = [OfferGroup: [OfferEntry]]()
    let allowed = previewTargets.map { Set($0.filter { !$0["locked"].bool }.map(\.siteKey)) }
    for group in groups {
      var rows = group.entries(in: page)
      if group == .tiers {
        if let allowed { rows = rows.filter { allowed.contains("tier:" + $0.item.id) } }
        if manual {
          let byKey = Dictionary(rows.map { ("tier:" + $0.item.id, $0) }, uniquingKeysWith: { a, _ in a })
          var seen = Set<String>()
          rows = options["chosen"].strings.compactMap { seen.insert($0).inserted ? byKey[$0] : nil }
        }
      }
      if let remaining = limit {
        rows = Array(rows.prefix(remaining))
        limit = remaining - rows.count
      }
      if !rows.isEmpty { selected[group] = rows }
    }
    sections = groups.filter { selected[$0] != nil }
    entries = selected
    showTip = groups.contains(.extras) && page["tips_enabled"].bool && limit != 0
  }
}

struct WebsiteTipChoices: View {
  let creator: Record
  var body: some View {
    let currency = creator["default_currency"].string
    ViewThatFits(in: .horizontal) {
      HStack { amounts(currency); other(currency) }
      VStack(alignment: .leading) { HStack { amounts(currency) }; other(currency) }
    }.controlSize(.large)
  }
  private func amounts(_ currency: String) -> some View {
    ForEach([300, 500, 1000], id: \.self) { amount in
      NavigationLink {
        checkout(currency, amount)
      } label: { Text(Market.money(amount, currency)) }
    }
  }
  private func other(_ currency: String) -> some View {
    NavigationLink {
      checkout(currency, 500)
    } label: { Label("Trinkgeld geben", systemImage: "heart.fill") }
  }
  private func checkout(_ currency: String, _ amount: Int) -> some View {
    CheckoutView(creatorID: creator.id, kind: "tip", item: Record(["title": "Trinkgeld"]),
      price: Record(["currency": currency, "suggested_minor": amount]))
  }
}

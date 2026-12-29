import SwiftUI

/// Die API liefert je Rezept nur noch offene Zutaten für die gewählte Portionszahl.
struct ShoppingList {
    struct Ingredient: Decodable {
        let title, unit: String
        let amount: Double

        var key: Item.ID {
            .init(title: title.lowercased(), unit: unit, measured: amount > 0)
        }
    }

    struct Item: Identifiable {
        struct ID: Hashable {
            let title, unit: String
            let measured: Bool
        }
        let id: ID
        let title: String
        var amount: Double

        var quantity: String {
            guard id.measured else { return id.unit }
            let formatted = amount.formatted(
                .number.locale(Locale(identifier: "de_CH")).precision(.fractionLength(0...3)))
            return id.unit.isEmpty ? formatted : "\(formatted) \(id.unit)"
        }
    }

    let items: [Item]

    init(recipes: [FanPass.Guide], excluding excluded: Set<String> = []) {
        var order = [Item.ID]()
        var totals = [Item.ID: Item]()
        for recipe in recipes where !recipe.changed && !excluded.contains(recipe.id) {
            for row in recipe.ingredients ?? [] {
                let key = row.key
                if totals[key] == nil { order.append(key) }
                totals[key, default: Item(id: key, title: row.title, amount: 0)].amount += row.amount
            }
        }
        items = order.compactMap { totals[$0] }
    }

    func shareText(excluding basket: Set<Item.ID>) -> String {
        items.filter { !basket.contains($0.id) }.map { item in
            let line = [item.quantity, item.title].filter { !$0.isEmpty }.joined(separator: " ")
            return "• " + line.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        }.joined(separator: "\n")
    }
}

struct ShoppingListView: View {
    let recipes: [FanPass.Guide]
    @State private var excluded = Set<String>()
    @State private var basket = Set<ShoppingList.Item.ID>()

    var body: some View {
        let shopping = ShoppingList(recipes: recipes, excluding: excluded)
        let remaining = shopping.items.filter { !basket.contains($0.id) }
        List {
            Section {
                ForEach(recipes) { recipe in
                    Toggle(
                        isOn: Binding(
                            get: { !excluded.contains(recipe.id) },
                            set: { enabled in
                                if enabled { excluded.remove(recipe.id) } else { excluded.insert(recipe.id) }
                                // Eine andere Rezeptwahl ändert die benötigten Mengen.
                                for ingredient in recipe.ingredients ?? [] {
                                    basket.remove(ingredient.key)
                                }
                            })
                    ) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(recipe.title).font(.headline)
                            HStack {
                                if let servings = recipe.servings {
                                    Text(servings == 1 ? "1 Portion" : "\(servings) Portionen")
                                }
                                if let day = recipe.plannedOn {
                                    if recipe.servings != nil { Text("·").accessibilityHidden(true) }
                                    Text(day.split(separator: "-").reversed().joined(separator: "."))
                                }
                            }.font(.subheadline).foregroundStyle(.secondary)
                        }.padding(.vertical, 3)
                    }
                }
            } header: {
                Text("Rezepte")
            } footer: {
                Text("Du siehst die offenen Zutaten für deine gespeicherten Portionen.").lineLimit(nil).fixedSize(
                    horizontal: false, vertical: true)
            }
            if shopping.items.isEmpty {
                Text("Wähle mindestens ein Rezept aus.").foregroundStyle(.secondary)
            } else {
                Section {
                    ProgressView(
                        value: Double(shopping.items.count - remaining.count), total: Double(shopping.items.count)
                    ) {
                        Text("\(shopping.items.count - remaining.count) von \(shopping.items.count) im Korb")
                            .font(.subheadline).monospacedDigit()
                    }
                    ForEach(shopping.items) { item in
                        let taken = basket.contains(item.id)
                        Button {
                            if !basket.insert(item.id).inserted { basket.remove(item.id) }
                        } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 12) {
                                Image(systemName: taken ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(Color.ovateo)
                                Text(item.title).strikethrough(taken)
                                Spacer()
                                Text(item.quantity).fontWeight(.medium).monospacedDigit().foregroundStyle(.secondary)
                            }.frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(item.title + " " + item.quantity)
                        .accessibilityValue(taken ? "Im Korb" : "Offen")
                    }
                } header: {
                    Text("Zutaten")
                } footer: {
                    Text("Häkchen gelten nur für diesen Einkauf. Dein Rezept bleibt unverändert.").lineLimit(nil)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if !remaining.isEmpty {
                    Section {
                        #if os(macOS)
                        Button("Drucken", systemImage: "printer") {
                            let info = NSPrintInfo.shared.copy() as? NSPrintInfo ?? .shared
                            let width = max(100, info.paperSize.width - info.leftMargin - info.rightMargin)
                            let text = NSTextView(frame: NSRect(x: 0, y: 0, width: width, height: 100))
                            text.string = shopping.shareText(excluding: basket)
                            text.font = .systemFont(ofSize: 13)
                            text.textColor = .black
                            text.drawsBackground = false
                            text.isVerticallyResizable = true
                            text.sizeToFit()
                            let operation = NSPrintOperation(view: text, printInfo: info)
                            operation.showsPrintPanel = true
                            operation.run()
                        }
                        #endif
                        ShareLink(item: shopping.shareText(excluding: basket)) {
                            Label("Offene Zutaten teilen", systemImage: "square.and.arrow.up")
                        }
                    } footer: {
                        Text("Du teilst nur Zutaten und Mengen.").lineLimit(nil).fixedSize(
                            horizontal: false, vertical: true)
                    }
                } else {
                    Label("Alles im Korb", systemImage: "checkmark.circle.fill").foregroundStyle(Color.ovateo)
                }
            }
        }
        .navigationTitle("Einkaufsliste")
    }
}

#Preview {
    NavigationStack {
        ShoppingListView(recipes: [
            FanPass.Guide(
                id: "risotto", title: "Zitronenrisotto", creator: "Lina", handle: "lina", note: "",
                plannedOn: "2027-01-14", completedAt: nil, done: [], steps: 2, revision: 1, changed: false, live: false,
                servings: 2,
                ingredients: [
                    .init(title: "Risottoreis", unit: "g", amount: 180),
                    .init(title: "Gemüsebrühe", unit: "l", amount: 0.75),
                ])
        ])
    }
}

import AVFoundation
import SwiftUI

/// Native snapshot of home messages, example profiles and fee defaults for offline use.
enum PlatformCatalog {
    static let data: Record = {
        guard let url = Bundle.main.url(forResource: "PlatformHome", withExtension: "json"),
              let content = try? Data(contentsOf: url), let config = try? Record(data: content) else { return Record() }
        return config
    }()

    static func language(_ code: String) -> Record {
        if data[code]["hero"].exists { return data[code] }
        return data["de"]
    }

    static func media(_ path: String) -> URL? {
        guard path.range(of: #"^/beispiele/[a-z0-9-]+\.(jpg|mp4)\z"#, options: .regularExpression) != nil else { return nil }
        return Bundle.main.url(forResource: String(path.dropFirst("/beispiele/".count)), withExtension: nil, subdirectory: "beispiele")
    }

    static func format(_ text: String, _ arguments: String...) -> String {
        arguments.enumerated().reduce(text) { value, part in
            value.replacingOccurrences(of: "{\(part.offset)}", with: part.element)
        }
    }
}

struct PlatformEstimate {
    struct Plan: Identifiable {
        let id: String
        let price: Int
        let currency: String
        let rate: Int
        var name: String { PlatformCatalog.data["names"][id].string.nonempty ?? id.capitalized }
        init?(_ row: Record) {
            let monthly = row["monthly_price"]
            guard let code = row["code"].string.nonempty,
                  let amount = monthly["amount_minor"].raw as? Int, amount >= 0,
                  Market.currencies.contains(monthly["currency"].string),
                  let rate = row["fees"].array.first(where: { $0["item_kind"].string == "subscription" })?["fee_bps"].raw as? Int,
                  (0...10_000).contains(rate) else { return nil }
            id = code
            price = amount
            currency = monthly["currency"].string
            self.rate = rate
        }
    }
    let members: Int
    let price: Int
    let offers: [Plan]
    init(members: Int = 250, price: Int = 6, offers: [Plan] = []) {
        self.members = min(2000, max(10, members))
        self.price = min(25, max(3, price))
        self.offers = offers
    }
    private var fees: Record { PlatformCatalog.data["fees"] }
    var standard: Int { offers.first { $0.id == "standard" }?.rate ?? fees["standardBps"].number }
    var comparison: Int { fees["comparisonBps"].number }
    var pro: Int { offers.first { $0.id == "pro" }?.rate ?? fees["proBps"].number }
    var proPrice: Int { offers.first { $0.id == "pro" }?.price ?? fees["proMonthlyMinor"].number }
    var proCurrency: String { offers.first { $0.id == "pro" }?.currency ?? "CHF" }
    var gross: Int { members * price * 100 }
    static func net(_ minor: Int, fee: Int) -> Int {
        minor - (minor * fee + 5000) / 10_000
    }
    var ovateo: Int { Self.net(gross, fee: standard) }
    var other: Int { Self.net(gross, fee: comparison) }
    var annualDifference: Int { 12 * (ovateo - other) }
}

private struct PlatformCalculator: View {
    let labels: Record
    @Environment(\.locale) private var locale
    @Environment(Session.self) private var session
    @State private var members = 250.0
    @State private var price = 6.0
    @State private var offers = [PlatformEstimate.Plan]()
    private var amounts: PlatformEstimate {
        PlatformEstimate(members: Int(members.rounded()), price: Int(price.rounded()), offers: offers)
    }
    private func rate(_ bps: Int) -> String {
        (Double(bps) / 10000).formatted(.percent.precision(.fractionLength(0...2)).locale(locale))
    }
    private func money(_ amount: Int, _ currency: String = "CHF") -> String {
        (Decimal(amount) / 100).formatted(.currency(code: currency).presentation(.isoCode).locale(locale))
    }
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 28) {
                description.frame(minWidth: 296, maxWidth: .infinity)
                calculator.frame(minWidth: 370, maxWidth: .infinity)
            }
            VStack(alignment: .leading, spacing: 20) { description; calculator }
        }
        .task {
            if let result = try? await session.api.record("/plans"), !Task.isCancelled {
                offers = result.items.compactMap(PlatformEstimate.Plan.init)
            }
        }
    }
    private var description: some View {
        VStack(alignment: .leading, spacing: 16) {
            PlatformHeading(labels: labels)
            Text(PlatformCatalog.format(labels["lede"].string, rate(amounts.standard), rate(amounts.pro),
                                        money(amounts.proPrice, amounts.proCurrency)))
                .font(.title3).fixedSize(horizontal: false, vertical: true)
            if !offers.isEmpty {
                Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 10) {
                    GridRow {
                        Text(labels["plan"].string)
                        Text(labels["monthly"].string).gridColumnAlignment(.trailing)
                        Text(labels["platform"].string).gridColumnAlignment(.trailing)
                    }.font(.caption.bold()).foregroundStyle(.secondary)
                    Divider()
                    ForEach(offers) { plan in
                        GridRow {
                            Text(plan.name).fontWeight(.semibold)
                            Text(money(plan.price, plan.currency))
                            Text(rate(plan.rate))
                        }
                    }
                }.monospacedDigit()
            }
            Text(labels["tips"].string).foregroundStyle(.secondary)
        }
    }
    private var calculator: some View {
        VStack(alignment: .leading, spacing: 12) {
            let membersLabel = labels["members"].string
            let amountLabel = labels["price"].string
            LabeledContent(membersLabel, value: amounts.members.formatted(.number.locale(locale)))
            Slider(value: $members, in: 10...2000, step: 10) { Text(membersLabel) }
                .labelsHidden().accessibilityValue(amounts.members.formatted())
            LabeledContent(amountLabel, value: money(amounts.price * 100))
            Slider(value: $price, in: 3...25, step: 1) { Text(amountLabel) }
                .labelsHidden().accessibilityValue(money(amounts.price * 100))
            Divider()
            Text(money(amounts.annualDifference)).lineLimit(1).minimumScaleFactor(0.6)
                .font(.system(size: 35, weight: .bold, design: .rounded)).contentTransition(.numericText())
                .foregroundStyle(Color.ovateo)
            Text(PlatformCatalog.format(labels["more"].string, rate(amounts.comparison))).fontWeight(.medium)
            LabeledContent(PlatformCatalog.format(labels["atOvateo"].string, rate(amounts.standard)),
                           value: PlatformCatalog.format(labels["perMonth"].string, money(amounts.ovateo)))
            LabeledContent(PlatformCatalog.format(labels["atOther"].string, rate(amounts.comparison)),
                           value: PlatformCatalog.format(labels["perMonth"].string, money(amounts.other)))
            Text(PlatformCatalog.format(labels["note"].string, rate(amounts.standard)))
                .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }.monospacedDigit().padding(22).background(Color.ovateo.opacity(0.065), in: .rect(cornerRadius: 20))
    }
}

private struct PlatformHeading: View {
    let labels: Record
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(labels["title"].string + " " + labels["titleSecond"].string)
                .font(.system(size: 27, weight: .bold)).tracking(-0.7).accessibilityAddTraits(.isHeader)
            if let lede = labels["lede"].string.nonempty, !lede.contains("{0}") {
                Text(lede).font(.title3).foregroundStyle(.secondary).lineSpacing(3)
            }
        }.fixedSize(horizontal: false, vertical: true)
    }
}

private struct PlatformPhoto: View {
    let path: String
    var alt = ""
    var body: some View {
        Color.gray.opacity(0.12)
            .overlay {
                if let url = PlatformCatalog.media(path), let image = NSImage(contentsOf: url) {
                    Image(nsImage: image).resizable().scaledToFill()
                }
            }.clipped().accessibilityLabel(alt).accessibilityHidden(alt.isEmpty)
    }
}

private struct PlatformLoop: NSViewRepresentable {
    let url: URL
    let enabled: Bool

    final class Playback: NSView {
        private let player = AVQueuePlayer()
        private var looper: AVPlayerLooper?
        private var current: URL?
        private let video = AVPlayerLayer()
        override init(frame: NSRect) {
            super.init(frame: frame)
            wantsLayer = true
            player.isMuted = true
            video.player = player
            video.videoGravity = .resizeAspectFill
            layer?.addSublayer(video)
        }
        required init?(coder: NSCoder) { nil }
        override func layout() {
            super.layout()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            video.frame = bounds
            CATransaction.commit()
        }
        func update(url: URL, enabled: Bool) {
            guard enabled else { player.pause(); return }
            if current != url {
                stop()
                current = url
                looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
            }
            if player.rate == 0 { player.play() }
        }
        func stop() {
            player.pause()
            looper?.disableLooping()
            looper = nil
            current = nil
            player.removeAllItems()
        }
    }
    func makeNSView(context: Context) -> Playback { Playback(frame: .zero) }
    func updateNSView(_ view: Playback, context: Context) { view.update(url: url, enabled: enabled) }
    static func dismantleNSView(_ view: Playback, coordinator: ()) { view.stop() }
}

private struct PlatformFilm: View {
    let film: Record
    let poster: String
    let play: Bool
    @State private var visible = false
    var body: some View {
        PlatformPhoto(path: poster)
            .overlay {
                if let url = PlatformCatalog.media(film["video"].string) {
                    PlatformLoop(url: url, enabled: play && visible).allowsHitTesting(false)
                }
            }
            .background {
                GeometryReader { frame in
                    let bounds = frame.frame(in: .named("platform-window"))
                    Color.clear.onChange(of: bounds, initial: true) {
                        visible = bounds.maxY > 0 && bounds.minY < frame.size.height + 680
                    }
                }
            }.onDisappear { visible = false }.clipped().allowsHitTesting(false)
    }
}

private struct PlatformExample: Identifiable {
    let profile: Record
    var id: String { profile.id }
}

private struct PlatformProfile: View {
    let profile: Record
    let labels: Record
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PlatformPhoto(path: profile["photo"].string, alt: profile["alt"].string)
                    .frame(height: 248).clipShape(.rect(cornerRadius: 15))
                Text([labels["example"].string, profile["category"].string, profile["city"].string].joined(separator: " · "))
                    .foregroundStyle(.secondary)
                Text(profile.name).font(.largeTitle.bold())
                Text(profile["intro"].string).font(.title3).lineSpacing(3)
                Divider()
                DisclosureGroup(PlatformCatalog.format(labels["profile"]["publicPost"].string, profile["post"].string)) {
                    Text(profile["excerpt"].string).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading)
                }
                DisclosureGroup(labels["profile"]["members"].string) {
                    Text(profile["member"].string).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading)
                }
            }.padding(22)
        }
        .safeAreaInset(edge: .bottom) {
            HStack {
                Spacer()
                Button(labels["close"].string) { dismiss() }.keyboardShortcut(.cancelAction)
            }.padding(16).background(.regularMaterial)
        }.frame(width: 510, height: 580)
    }
}

struct PlatformHome: View {
    @Environment(Session.self) private var session
    @Environment(MacNavigation.self) private var navigation
    @Environment(\.locale) private var locale
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var playing: Bool?
    @State private var example: PlatformExample?
    @State private var unlocked = false
    private var labels: Record { PlatformCatalog.language(locale.language.languageCode?.identifier ?? "de") }
    private var examples: Record { labels["examples"] }
    private var nav: Record { labels["nav"] }
    private var enabled: Bool { playing ?? !reduced }
    private var play: Bool { enabled && phase == .active && example == nil }
    private var creator: Bool { session.member?.creatorId != nil && session.member?.team == nil }
    private let columns = [GridItem(.adaptive(minimum: 186), spacing: 16, alignment: .topLeading)]

    private func enter(_ path: String, register: Bool = false) {
        if session.member != nil { navigation.go(path); return }
        navigation.afterLogin = path
        session.signInPage = session.phase == .confirmation ? .code : (register ? .register : .email)
    }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 34) {
                    hero(reader)
                    Text(labels["manifest"]["text"].string).font(.title2.weight(.medium)).lineSpacing(4)
                    ways.id("forCreators")
                    glass.id("membership")
                    fans.id("forFans")
                    PlatformCalculator(labels: labels["calc"]).id("prices")
                    facts("studio", rows: "rows").id("studio")
                    start
                    footer
                }.frame(maxWidth: 1120, alignment: .leading).padding(24).frame(maxWidth: .infinity)
            }
            .coordinateSpace(name: "platform-window")
            .safeAreaInset(edge: .top) {
                HStack(spacing: 14) {
                    Menu("Ovateo") {
                        ForEach(["forCreators", "membership", "forFans", "prices", "studio"], id: \.self) { section in
                            Button(nav[section].string) { reader.scrollTo(section, anchor: .top) }
                        }
                    }.fixedSize()
                    Button(nav["discover"].string) { navigation.go("/entdecken") }
                    Spacer()
                    LanguageMenu()
                    Button(labels["films"][enabled ? "pause" : "play"].string,
                           systemImage: enabled ? "pause.fill" : "play.fill") { playing = !enabled }.labelStyle(.iconOnly)
                    Button(nav[session.member == nil ? "signIn" : "account"].string) { enter("/uebersicht") }
                }.padding(.horizontal, 22).padding(.vertical, 10).background(.regularMaterial)
            }
        }.sheet(item: $example) { PlatformProfile(profile: $0.profile, labels: labels) }
    }

    private func hero(_ reader: ScrollViewProxy) -> some View {
        let copy = labels["hero"]
        let peach = Color(red: 1, green: 0.67, blue: 0.53)
        return VStack(alignment: .leading, spacing: 16) {
            Text(copy["label"].string.uppercased()).font(.caption.bold()).tracking(1.5).foregroundStyle(peach)
            VStack(alignment: .leading, spacing: 0) {
                Text(copy["title1"].string + " " + copy["title2"].string).font(.system(size: 41, weight: .bold))
                Text(copy["title3"].string).font(.system(size: 39, design: .serif).italic()).foregroundStyle(peach)
            }.tracking(-1).accessibilityAddTraits(.isHeader)
            Text(copy["lede"].string).font(.title3).lineSpacing(3).frame(maxWidth: 605, alignment: .leading)
            HStack(spacing: 18) {
                studioButton
                Button(copy["fans"].string) { reader.scrollTo("forFans", anchor: .top) }.buttonStyle(.plain)
            }
            Button(copy["pricing"].string) { reader.scrollTo("prices", anchor: .top) }
                .buttonStyle(.plain).foregroundStyle(peach)
            HStack(spacing: 10) {
                ForEach(examples["bars"].array.map(\.string), id: \.self) { id in
                    film(examples["profiles"][id])
                }
            }
            Text(copy["filmsHint"].string).font(.caption)
        }.padding(25).foregroundStyle(.white)
            .background(Color(red: 0.12, green: 0.13, blue: 0.20), in: .rect(cornerRadius: 22))
    }

    private func film(_ profile: Record) -> some View {
        let film = profile["film"]
        return Button { example = PlatformExample(profile: profile) } label: {
            PlatformFilm(film: film, poster: film["poster"].string, play: play)
                .frame(height: 230)
                .overlay(alignment: .bottomLeading) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(profile.name).font(.headline)
                        Text(profile["city"].string).font(.caption)
                    }.padding(12).padding(.top, 30).frame(maxWidth: .infinity, alignment: .leading)
                    .background(LinearGradient(colors: [.clear, .black.opacity(0.87)], startPoint: .top, endPoint: .bottom))
                }.clipShape(.rect(cornerRadius: 14)).contentShape(Rectangle())
        }.buttonStyle(.plain)
            .accessibilityLabel(PlatformCatalog.format(labels["hero"]["open"].string, profile.name,
                                                       profile["city"].string, labels["example"].string))
    }

    private var ways: some View {
        VStack(alignment: .leading, spacing: 18) {
            PlatformHeading(labels: labels["ways"])
            LazyVGrid(columns: columns, spacing: 22) {
                ForEach(PlatformCatalog.data["ways"].array.map(\.string), id: \.self) { id in
                    let item = labels["ways"]["items"][id]
                    let model = examples["ways"][id]
                    let profile = examples["profiles"][model["profile"].string]
                    Button { example = PlatformExample(profile: profile) } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            PlatformPhoto(path: model["image"].string, alt: model["alt"].string)
                                .frame(height: 136).clipShape(.rect(cornerRadius: 13))
                            Text(item.name).font(.headline)
                            Text(item["text"].string).foregroundStyle(.secondary)
                            Text(model["offer"].string).font(.caption.bold()).foregroundStyle(Color.ovateo)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
            Text(labels["ways"]["note"].string).font(.caption).foregroundStyle(.secondary)
        }
    }

    private var glass: some View {
        let lock = examples["locked"]
        let copy = labels["glass"]
        return VStack(alignment: .leading, spacing: 12) {
            PlatformHeading(labels: copy)
            ZStack {
                if unlocked { PlatformFilm(film: lock["film"], poster: lock["image"].string, play: play) }
                else { PlatformPhoto(path: lock["frosted"].string) }
                VStack(spacing: 8) {
                    Text(labels["example"].string).font(.caption.bold())
                    Text(lock["title"].string).font(.title2.bold())
                    Text(lock["excerpt"].string)
                    if !unlocked {
                        Text(PlatformCatalog.format(copy["locked"].string, Market.money(lock["priceMinor"].number, "CHF")))
                    }
                    Button(copy[unlocked ? "before" : "unlock"].string,
                           systemImage: unlocked ? "lock.open" : "lock.fill") { unlocked.toggle() }
                        .buttonStyle(.borderedProminent)
                }.multilineTextAlignment(.center).padding(20).background(.regularMaterial, in: .rect(cornerRadius: 16))
                    .frame(maxWidth: 420).padding()
            }.frame(height: 300).clipShape(.rect(cornerRadius: 18))
            Text(copy[unlocked ? "afterText" : "beforeText"].string).foregroundStyle(.secondary)
        }
    }

    private func facts(_ section: String, rows: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            PlatformHeading(labels: labels[section])
            LazyVGrid(columns: columns, spacing: 20) {
                ForEach(labels[section][rows].array, id: \.name) { row in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(row.name).font(.headline)
                        Text(row["text"].string).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private var fans: some View {
        VStack(alignment: .leading, spacing: 16) {
            PlatformPhoto(path: examples["fan"]["image"].string, alt: examples["fan"]["alt"].string)
                .frame(height: 220).clipShape(.rect(cornerRadius: 18))
            facts("fans", rows: "facts")
            HStack {
                Button(labels["fans"]["discover"].string) { navigation.go("/entdecken") }.buttonStyle(.borderedProminent)
                Button(labels["fans"][session.member == nil ? "create" : "account"].string) {
                    enter("/uebersicht", register: true)
                }
            }.controlSize(.large)
        }
    }

    private var studioButton: some View {
        Button(nav[creator ? "page" : "create"].string) { enter(creator ? "/seite" : "/studio", register: true) }
            .controlSize(.large).buttonStyle(.borderedProminent)
    }

    private var start: some View {
        VStack(alignment: .leading, spacing: 16) {
            PlatformHeading(labels: labels["start"])
            LazyVGrid(columns: columns, spacing: 16) {
                ForEach(labels["steps"].array.indices, id: \.self) { index in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(String(index + 1)).font(.title2.bold()).foregroundStyle(Color.ovateo)
                        Text(labels["steps"].array[index].string).font(.headline)
                        Text(labels["start"]["steps"].array[index].string).foregroundStyle(.secondary)
                    }
                }
            }
            studioButton
            Text(labels["start"]["note"].string).foregroundStyle(.secondary)
        }.padding(22).background(Color.ovateo.opacity(0.065), in: .rect(cornerRadius: 20))
    }

    private var footer: some View {
        VStack(alignment: .leading, spacing: 14) {
            Divider()
            Text(labels["footer"]["examples"].string).foregroundStyle(.secondary)
            HStack(spacing: 14) {
                Button(labels["help"].string) { navigation.go("/hilfe") }
                Button(labels["footer"]["imprint"].string) { navigation.go("/impressum") }
                Button(labels["footer"]["privacy"].string) { navigation.go("/datenschutz") }
                Button(labels["footer"]["terms"].string) { navigation.go("/nutzungsbedingungen") }
                Button(labels["footer"]["content"].string) { navigation.go("/inhaltsrichtlinie") }
            }.buttonStyle(.link)
        }.font(.caption)
    }
}

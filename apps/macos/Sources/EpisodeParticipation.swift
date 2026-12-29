import SwiftUI

struct EpisodeCreditInfo: Decodable {
    let brand, since: String
    let destination: String?
    var link: URL? {
        guard let destination, let url = EpisodeReading.link(destination), url.scheme == "https" else { return nil }
        return url
    }
    func request(episode: String, click: Bool) -> [String: String]? {
        guard UUID(uuidString: episode) != nil, since.apiDate != nil, !click || link != nil else { return nil }
        return ["episode": episode, "since": since, "event": click ? "click" : "view"]
    }
    @MainActor func send(_ session: Session, episode: String, click: Bool) async {
        guard let member = session.member, member.team == nil, session.phase == .signedIn,
            UserDefaults.standard.bool(forKey: CreatorStatistic.preference(member.id)),
            let body = request(episode: episode, click: click)
        else { return }
        _ = try? await session.api.record("/episodes/credit", .post, body)
    }
}

struct EpisodeSponsorTag: View {
    @Environment(Session.self) private var session
    @Environment(\.openURL) private var openURL
    let episode, brand: String
    let credit: EpisodeCreditInfo?
    @Binding var impressions: Set<String>
    var body: some View {
        HStack {
            Label {
                HStack(spacing: 0) {
                    Text("Bezahlte Partnerschaft mit ")
                    Text(brand)
                }
            } icon: {
                Image(systemName: "briefcase")
            }
            if let credit, credit.brand == brand, let link = credit.link, let host = link.host {
                Button {
                    openURL(link)
                    Task { await credit.send(session, episode: episode, click: true) }
                } label: {
                    Label(host, systemImage: "arrow.up.right")
                }.buttonStyle(.link)
            }
        }
        .font(.subheadline.weight(.semibold))
        .onGeometryChange(for: Bool.self) { geometry in
            guard let viewport = geometry.bounds(of: .scrollView) else { return false }
            let bounds = CGRect(origin: .zero, size: geometry.size)
            let visible = bounds.intersection(viewport)
            return !bounds.isEmpty && visible.width * visible.height >= bounds.width * bounds.height * 0.5
        } action: { visible in
            guard visible, let credit, credit.brand == brand, impressions.insert(episode + credit.since).inserted else {
                return
            }
            Task { await credit.send(session, episode: episode, click: false) }
        }
    }
}

struct EpisodeCampaign {
    let handle, episode, offer: String
    let live: Bool
    func origin(for creator: String, previous: PurchaseOrigin?) -> PurchaseOrigin? {
        guard CreatorOptions.validHandle(handle), UUID(uuidString: episode) != nil, UUID(uuidString: offer) != nil
        else { return nil }
        let referral =
            previous?.handle == handle && (previous?.creatorID == nil || previous?.creatorID == creator)
            ? previous : nil
        let path = Routes.query(
            "/c/" + handle,
            [
                ("utm_source", live ? "ovateo-live" : "ovateo-replay"), ("utm_campaign", episode),
                ("utm_medium", offer),
                ("l", referral?.code), ("von", referral?.referral), ("rabatt", referral?.promo),
                ("einladung", referral?.invitation),
            ])
        guard let url = Routes.url(path), var origin = PurchaseOrigin(url) else { return nil }
        origin.creatorID = creator
        return origin
    }
}

struct EpisodeMoment: Decodable {
    let id: String
    let second: Int
}
struct EpisodeRenewal: Decodable {
    let months, price: Int
}
struct EpisodeReplayLinks: View {
    let data: EpisodeReading
    var body: some View {
        ForEach(Array((data.episode.moments ?? []).enumerated()), id: \.offset) { _, moment in
            if let offer = data.offers.first(where: { $0.id == moment.id }),
                let replay = EpisodeReading.link(data.episode.content.replay, second: moment.second)
            {
                Link(destination: replay) {
                    Label(EpisodeFormat.time(moment.second) + " · " + offer.name, systemImage: "play.circle")
                }.buttonStyle(.borderless)
            }
        }
    }
}

struct EpisodeOfferLink: View {
    let handle, episode: String
    let live: Bool
    let offer: EpisodeReading.Offer
    let route: OfferRoute
    private func price(_ value: Int) -> String {
        Record(["amount_minor": value, "currency": offer.currency ?? ""]).money
    }
    var body: some View {
        NavigationLink {
            EpisodeOffer(
                handle: handle, route: route,
                campaign: EpisodeCampaign(handle: handle, episode: episode, offer: offer.id, live: live))
        } label: {
            HStack(spacing: 12) {
                if let url = offer.image, Photo(url: url, alt: nil).path != nil {
                    Picture(photo: Photo(url: url, alt: offer.name)).frame(width: 72, height: 52).clipShape(
                        .rect(cornerRadius: 8))
                } else {
                    Image(systemName: route.kind.symbol).font(.title2).foregroundStyle(Color.ovateo)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(offer.name).font(.headline)
                    HStack(spacing: 5) {
                        if offer.left == 0 {
                            Text("Ausverkauft")
                        } else if offer.restricted == true {
                            Text("Eingeschränkter Zugang")
                        } else if let value = offer.price, offer.currency != nil {
                            if offer.from == true { Text("Ab") }
                            Text(price(value))
                            if offer.kind == "tier" { Text("/ Monat") }
                            if let left = offer.left {
                                Text("Verfügbar")
                                Text(left, format: .number)
                            }
                        } else {
                            Text(route.kind.title)
                        }
                    }
                    if let renewal = offer.renewal, offer.left != 0, offer.restricted != true {
                        HStack(spacing: 4) {
                            if renewal.months == 1 { Text("1 Monat") } else { Text("\(renewal.months) Monate") }
                            Text("·")
                            Text("Danach")
                            Text(price(renewal.price))
                            Text("/ Monat")
                        }
                    }
                }.foregroundStyle(.primary)
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(.tertiary)
            }.padding(.vertical, 6).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}
struct EpisodeSpotlight: View {
    let handle, episode: String
    @State private var reader = StreamReader()
    @Environment(\.scenePhase) private var phase
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { clock in
            let signal = reader.row
            if signal.id == episode, let end = signal["until"].string.apiDate, end > clock.date,
                let offer = try? signal["offer"].decode(EpisodeReading.Offer.self), let route = offer.route,
                offer.restricted == false, offer.left != 0
            {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Label("Jetzt live", systemImage: "dot.radiowaves.left.and.right")
                        Text(EpisodeFormat.time(Int(ceil(end.timeIntervalSince(clock.date))))).monospacedDigit()
                    }.font(.headline).foregroundStyle(.red)
                    EpisodeOfferLink(handle: handle, episode: episode, live: true, offer: offer, route: route)
                }.padding(12).background(.red.opacity(0.06), in: .rect(cornerRadius: 12))
            }
        }.task(id: phase) {
            guard phase == .active, let url = Routes.url("/stream-shop/" + handle.segment),
                let source = StreamSource(url)
            else {
                reader.clear()
                return
            }
            await reader.run(source)
        }
    }
}

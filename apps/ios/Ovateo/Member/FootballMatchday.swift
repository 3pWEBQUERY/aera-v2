import SwiftUI

extension FootballIssue {
    static let night = Color(red: 0.037, green: 0.073, blue: 0.128)
    static let gold = Color(red: 1, green: 0.834, blue: 0.29)
    var ink: Color {
        let hex = book["color"].string.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        guard hex.count == 6, let rgb = UInt64(hex, radix: 16) else { return .indigo }
        return Color(red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
                     blue: Double(rgb & 255) / 255)
    }
    func isClub(_ game: Record, side: String) -> Bool {
        let id = game[side + "Id"].string
        return id.isEmpty || data["team"].string.isEmpty ? game[side].string == clubName : id == data["team"].string
    }
}

struct ClubPhoto<Placeholder: View>: View {
    let id: String?
    var fit = false
    @ViewBuilder var placeholder: () -> Placeholder
    @State private var photo: UIImage?
    @Environment(Session.self) private var session
    var body: some View {
        Group {
            if let photo { Image(uiImage: photo).resizable().aspectRatio(contentMode: fit ? .fit : .fill) }
            else { placeholder() }
        }
        .task(id: id) {
            photo = nil
            guard let id, UUID(uuidString: id) != nil else { return }
            let result = try? await session.api.image("/v1/images/\(id)/display")
            if !Task.isCancelled { photo = result }
        }
    }
}

struct FootballCover: View {
    let issue: FootballIssue
    let turn: (String) -> Void
    @ScaledMetric(relativeTo: .title) private var title: CGFloat = 39
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            controls
            Spacer(minLength: 114)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { byline(inline: true) }.fixedSize(horizontal: true, vertical: false)
                VStack(alignment: .leading, spacing: 5) { byline(inline: false) }
            }
            .font(.caption.bold()).tracking(0.7).textCase(.uppercase)
            .foregroundStyle(FootballIssue.gold).padding(.bottom, 7)
            Text(issue.headline)
                .font(.system(size: min(72, title), weight: .heavy).width(.condensed))
                .tracking(-0.4).lineSpacing(0).fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        }
        .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 19)
        .frame(maxWidth: .infinity, minHeight: 322, alignment: .bottomLeading)
        .foregroundStyle(.white)
        .background {
            GeometryReader { geometry in
                ClubPhoto(id: issue.cover) {
                    if issue.isDemo, let file = Bundle.main.url(forResource: "auenpark", withExtension: "webp"),
                       let image = UIImage(contentsOfFile: file.path) {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else {
                        ZStack {
                            LinearGradient(colors: [issue.ink, FootballIssue.night], startPoint: .topLeading, endPoint: .bottomTrailing)
                            PitchLines().stroke(.white.opacity(0.22), lineWidth: 2)
                                .rotationEffect(.degrees(-24)).scaleEffect(1.35)
                        }
                    }
                }.frame(width: geometry.size.width, height: geometry.size.height).clipped()
            }
            .overlay {
                LinearGradient(stops: [
                    .init(color: .black.opacity(0.25), location: 0),
                    .init(color: .clear, location: 0.28),
                    .init(color: FootballIssue.night.opacity(0.58), location: 0.58),
                    .init(color: FootballIssue.night, location: 1),
                ], startPoint: .top, endPoint: .bottom)
            }
            .accessibilityHidden(true)
        }
        .background(FootballIssue.night)
    }
    @ViewBuilder private func byline(inline: Bool) -> some View {
        if issue.book.name != issue.clubName {
            Text(issue.clubName)
            if inline { Text("·").foregroundStyle(.white).accessibilityHidden(true) }
        }
        Text(FootballIssue.date(issue.frame["day"].string)).foregroundStyle(.white)
    }
    private var controls: some View {
        ViewThatFits(in: .horizontal) {
            HStack { chooser.fixedSize(); Spacer(); arrows }
            VStack(alignment: .leading, spacing: 8) { chooser; arrows }
        }
    }
    private var chooser: some View {
        Menu {
            ForEach(issue.index.reversed(), id: \.id) { item in
                let title = "Folge \(item["episode"].number) · " + (item["headline"].string.nonempty ?? item["day"].string)
                Button {
                    if item.id != issue.frame.id { turn(item.text("lineage", "id")) }
                } label: {
                    if item.id == issue.frame.id { Label(title, systemImage: "checkmark") }
                    else { Text(title) }
                }
            }
        } label: {
            HStack(spacing: 8) {
                Image(systemName: "newspaper.fill")
                Text("Ausgabe " + String(format: "%02d", issue.frame["episode"].number))
                if issue.index.count > 1 { Image(systemName: "chevron.down").font(.caption.bold()) }
            }
            .font(.subheadline.bold()).foregroundStyle(.white).padding(.horizontal, 14)
            .frame(minHeight: 39).background(.black.opacity(0.65), in: Capsule()).frame(minHeight: 44)
        }
        .disabled(issue.index.count < 2)
        .accessibilityLabel("Ausgabe \(issue.frame["episode"].number) wählen")
    }
    @ViewBuilder private var arrows: some View {
        if issue.previous != nil || issue.next != nil {
            HStack(spacing: 0) {
                arrow(issue.previous, "Vorige Ausgabe", "chevron.left")
                Rectangle().fill(.white.opacity(0.4)).frame(width: 1, height: 18)
                arrow(issue.next, "Nächste Ausgabe", "chevron.right")
            }
            .background(.black.opacity(0.65), in: Capsule())
        }
    }
    private func arrow(_ id: String?, _ label: String, _ icon: String) -> some View {
        Button { if let id { turn(id) } } label: {
            Image(systemName: icon).font(.subheadline.bold()).frame(width: 44, height: 44)
                .contentShape(Rectangle()).foregroundStyle(.white.opacity(id == nil ? 0.35 : 1))
        }.disabled(id == nil).accessibilityLabel(label)
    }
}

private struct ClubShield: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        let w = rect.width, h = rect.height
        p.move(to: CGPoint(x: w * 0.5, y: 0))
        p.addLine(to: CGPoint(x: w, y: h * 0.12))
        p.addQuadCurve(to: CGPoint(x: w * 0.5, y: h), control: CGPoint(x: w, y: h * 0.86))
        p.addQuadCurve(to: CGPoint(x: 0, y: h * 0.12), control: CGPoint(x: 0, y: h * 0.86))
        p.closeSubpath()
        return p
    }
}

private struct FootballBadge: View {
    let issue: FootballIssue
    let game: Record
    let side: String
    private var shortName: String {
        let words = game[side].string.uppercased().split(separator: " ")
        if words.count == 2, ["FC", "SV", "SC", "AC", "SG", "AS"].contains(words[0]) {
            return String(words[0]) + words[1].prefix(1)
        }
        return words.count == 1 ? String(words[0].prefix(3)) : String(words.compactMap(\.first).prefix(3))
    }
    var body: some View {
        let ours = issue.isClub(game, side: side)
        let color = ours ? issue.ink : Color(red: 0.64, green: 0.13, blue: 0.16)
        ClubPhoto(id: ours ? issue.crest : nil, fit: true) {
            ZStack {
                ClubShield().fill(.white)
                ZStack {
                    color
                    if ours {
                        HStack(spacing: 5) {
                            ForEach(0..<3, id: \.self) { _ in Rectangle().fill(.white.opacity(0.76)).frame(width: 5) }
                        }
                    } else {
                        Rectangle().fill(.white.opacity(0.83)).frame(width: 10).rotationEffect(.degrees(34))
                    }
                    Text(shortName).font(.system(size: 13, weight: .black).width(.condensed))
                        .tracking(0.7).foregroundStyle(.white).frame(maxWidth: .infinity)
                        .padding(.vertical, 2).background(FootballIssue.night.opacity(0.93))
                }.clipShape(ClubShield()).padding(2)
            }
        }
        .frame(width: 41, height: 47).clipped().accessibilityHidden(true)
    }
}

struct FootballScore: View {
    let issue: FootballIssue
    let game: Record
    var interactive = false
    @Environment(\.dynamicTypeSize) private var type
    private var played: Bool { FootballIssue.played(game) }
    var body: some View {
        VStack(spacing: 14) {
            Divider().overlay(.white.opacity(0.22))
            if type.isAccessibilitySize {
                VStack(spacing: 10) { sides }
            } else {
                HStack(alignment: .center, spacing: 4) { sides }
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 18)
        .background(FootballIssue.night)
        .foregroundStyle(.white).multilineTextAlignment(.center)
        .accessibilityElement(children: .combine)
    }
    @ViewBuilder private var sides: some View {
        team("home")
        VStack(spacing: 3) {
            Text(game.text("stage", "competition"))
                .font(.caption2.bold()).textCase(.uppercase).tracking(0.7).foregroundStyle(.white.opacity(0.82))
            if played {
                HStack(spacing: 8) {
                    Text(String(game["homeGoals"].number))
                    Text(":").foregroundStyle(.white.opacity(0.55))
                    Text(String(game["awayGoals"].number))
                }
                .font(.largeTitle.weight(.black).width(.condensed)).monospacedDigit()
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(game["homeGoals"].number) zu \(game["awayGoals"].number)")
            } else { Text("vs.").font(.title2.bold()) }
            if interactive {
                HStack(spacing: 3) {
                    Text(played ? "Spielbericht" : "Zum Spiel")
                    Image(systemName: "chevron.right").font(.caption2.bold())
                }.font(.caption.weight(.semibold)).foregroundStyle(FootballIssue.gold)
            } else {
                Text(FootballIssue.date(game["day"].string)).font(.caption)
            }
        }.frame(maxWidth: .infinity)
        team("away")
    }
    private func team(_ side: String) -> some View {
        VStack(spacing: 6) {
            FootballBadge(issue: issue, game: game, side: side)
            Text(game[side].string).font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
        }.frame(maxWidth: .infinity)
    }
}

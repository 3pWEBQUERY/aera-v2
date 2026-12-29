import SwiftUI

struct LinkPreviewStyle {
    let settings, theme: Record
    let desktop: Bool
    var background: Record { settings["background"] }
    var first: String {
        switch background["kind"].string {
        case "image": "#202126"
        case "gradient": background["from"].string
        case "color": background["color"].string
        default: theme["background_color"].string.nonempty ?? "#f5f6fa"
        }
    }
    var second: String { background["to"].string.nonempty ?? first }
    var accent: String { settings["accent_color"].string.nonempty ?? theme["accent_color"].string.nonempty ?? "#2846e7" }
    var ink: Color {
        if !background.exists, let value = theme["text_color"].string.nonempty { return StudioColors.color(value) }
        let light = max(StudioColors.luminance(first), StudioColors.luminance(second))
        let dark = min(StudioColors.luminance(first), StudioColors.luminance(second))
        return 1.05 / (light + 0.05) >= 4.5 ? .white : StudioColors.color(dark > 0.20 ? "#0f1115" : "#000000")
    }
    var tint: Color { StudioColors.color(accent) }
    var onTint: Color { StudioColors.color(StudioColors.foreground(accent)) }
    var tile: String { settings["style"].string }
    var radius: CGFloat {
        switch settings["shape"].string {
        case "square": 2
        case "round": 25
        default: 13
        }
    }
    var fontKey: String { settings["font"].string.nonempty ?? theme["font"].string }
    var grid: Bool { settings["directory"].string != "list" }
    func title(_ points: CGFloat = 15) -> Font { CreatorTypeface.font(fontKey, title: true, points: points) }
    var bodyFont: Font { CreatorTypeface.font(fontKey, title: false, points: 14) }
    @ViewBuilder var backdrop: some View {
        if background["kind"].string == "image", UUID(uuidString: background["image_media_id"].string) != nil {
            let path = "/v1/images/" + background["image_media_id"].string + "/display"
            let dim = background["dim"].exists ? Double(background["dim"].number) : 60
            Picture(photo: Photo(url: path, alt: nil)).overlay(Color.black.opacity(min(90, max(55, dim)) / 100))
        } else {
            LinearGradient(colors: [StudioColors.color(first), StudioColors.color(second)],
                           startPoint: UnitPoint(x: 0.35, y: 0), endPoint: UnitPoint(x: 0.65, y: 1))
        }
    }
}

extension View {
    func linkPreviewTile(_ style: LinkPreviewStyle, primary: Bool = false) -> some View {
        let fill = primary || style.tile == "fill"
        let stroke = style.tile == "outline" && !fill
        let shape = RoundedRectangle(cornerRadius: style.radius, style: .continuous)
        let surface = style.ink.opacity(style.tile == "glass" ? 0.14 : 0.065)
        return self.frame(maxWidth: .infinity).padding(13)
            .foregroundStyle(fill ? style.onTint : style.ink)
            .background(fill ? style.tint : stroke ? .clear : surface, in: shape)
            .overlay(shape.strokeBorder(stroke ? style.ink : style.ink.opacity(0.09), lineWidth: stroke ? 1.2 : 0.6))
            .shadow(color: style.tile == "shadow" ? style.ink.opacity(0.20) : .clear, radius: 2, x: 2, y: 3)
    }
}

struct LinkStudioPreview: View {
    let draft: LinkStudioDraft
    let creator: Record
    let slug: String
    let desktop: Bool
    var expanded = false
    @Environment(Session.self) private var session
    @State private var audience = PreviewAudience()
    @State private var tiers = [Record]()
    @State private var page = Record()
    @State private var posts = [Record]()
    @State private var issue: String?
    @State private var revision = 0
    @State private var loaded: LinkPreviewSource?

    private var source: LinkPreviewSource {
        LinkPreviewSource(handle: creator["handle"].string, slug: slug, audience: audience)
    }
    private var current: Record { source == loaded ? page : Record() }
    private var profile: Record { current["creator"].exists ? current["creator"] : creator }
    private var settings: Record {
        guard let fields = draft.settings else { return Record() }
        var values = [String: Any]()
        for field in fields.children where field.key != "redirect_url" {
            if !field.changed, current["page"]["settings"][field.key].exists {
                values[field.key] = current["page"]["settings"][field.key].raw
            } else if let value = try? field.value() { values[field.key] = value }
        }
        return Record(values)
    }
    private var blocks: [Record] {
        let translated = current["page"]["sections"].array
        return (draft.sections?.children ?? []).compactMap { field in
            guard let material = LinkPreviewDirectory.materialize(field) else { return nil }
            // The public response has translated copy and cropped images. Never overwrite local edits.
            guard !field.changed, let localized = translated.first(where: { $0.id == material.id }) else { return material }
            var data = material["content"].object
            for (key, value) in localized["content"].object { data[key] = value }
            var result = material.object
            result["content"] = data
            return Record(result)
        }
    }
    var body: some View {
        VStack(spacing: 10) {
            if expanded { controls }
            if let issue {
                HStack {
                    Image(systemName: "exclamationmark.triangle").foregroundStyle(.orange)
                    Text(issue).font(.caption).lineLimit(2)
                    Spacer()
                    Button("Neu laden", systemImage: "arrow.clockwise") { revision += 1 }.labelStyle(.iconOnly)
                }
            }
            let look = LinkPreviewStyle(settings: settings, theme: current["theme"], desktop: desktop)
            let content = blocks
            TimelineView(.everyMinute) { time in
                let directory = LinkPreviewDirectory(blocks: content, page: current,
                    posts: source == loaded ? posts : [], tools: !look.settings["hide_tools"].bool, now: time.date)
                LinkPreviewSurface(creator: profile, directory: directory, style: look)
                    .id(source.profilePath)
            }
            .frame(maxWidth: desktop ? .infinity : 390)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .onAppear {
            if let locale = creator["locale"].string.nonempty, StudioPageQuery.languages.contains(locale) {
                audience.locale = locale
            }
        }
        .task(id: source.profilePath + "#\(revision)") { await refresh(source) }
    }
    private var controls: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Picker("Rolle", selection: $audience.role) {
                    Text("Besucher").tag("visitor")
                    Text("Follower").tag("follower")
                    ForEach(tiers, id: \.id) { tier in Text(tier.name).tag(tier.id) }
                }.frame(maxWidth: 300)
                Picker("Sprache", selection: $audience.locale) {
                    ForEach(StudioPageQuery.languages, id: \.self) { Text($0.uppercased()).tag($0) }
                }.frame(width: 130)
                if loaded != source && issue == nil { ProgressView().controlSize(.small) }
                Spacer()
                Button("Aktualisieren", systemImage: "arrow.clockwise") { revision += 1 }.labelStyle(.iconOnly)
            }
            Label("Die Vorschau öffnet keine Links und sendet keine Daten ab.", systemImage: "eye")
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    private func refresh(_ request: LinkPreviewSource) async {
        issue = nil
        do {
            let (profile, entries) = try await request.load(session, scope: draft.scope)
            guard !Task.isCancelled, request == source else { return }
            page = profile
            posts = entries
            tiers = profile["tiers"].array
            loaded = request
        } catch {
            if !Task.isCancelled, request == source { issue = error.localizedDescription }
        }
    }
}

struct LinkPreviewSurface: View {
    let creator: Record
    let directory: LinkPreviewDirectory
    let style: LinkPreviewStyle
    var live: ((LinkPreviewDirectory.Item) -> AnyView)? = nil
    var liveHeader: (() -> AnyView)? = nil
    var liveFooter: (() -> AnyView)? = nil
    var storageKey: String? = nil
    var shareURL: URL? = nil
    private var preference: String? {
        guard live != nil, let id = storageKey?.nonempty else { return nil }
        return "ovateo.links." + id
    }
    @State private var restoredKey: String?
    @State private var query = ""
    @State private var selection = LinkPreviewDirectory.Filter.all
    @State private var saved = Set<String>()

    private var filtering: Bool {
        !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || selection != .all
    }
    var body: some View {
        let rows = directory.rows(query: query, selection: selection, saved: saved)
        ScrollView {
            VStack(spacing: 17) {
                identity
                if directory.canFind || directory.canSave { tools }
                if rows.isEmpty && filtering {
                    VStack(spacing: 7) {
                        Label(selection == .saved ? "Keine gespeicherten Links" : "Keine Treffer",
                              systemImage: selection == .saved ? "bookmark" : "magnifyingglass")
                        Button("Zurücksetzen") { query = ""; selection = .all }
                    }.padding().frame(maxWidth: .infinity)
                }
                ForEach(rows, id: \.first?.id) { line in
                    HStack(alignment: .top, spacing: 10) {
                        ForEach(line) { group in
                            LinkPreviewGroup(group: group, creator: creator, style: style,
                                             tools: directory.canSave, filtered: filtering, saved: $saved, live: live)
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
                if let liveFooter { liveFooter() } else {
                    HStack {
                        Text("Impressum")
                        Text("·")
                        Text("Datenschutz")
                        if !style.theme["hide_platform_badge"].bool { Text("·"); Text("Ovateo").bold() }
                    }.font(.caption).foregroundStyle(style.ink.opacity(0.7)).padding(.vertical, 12)
                }
            }
            .padding(style.desktop ? 26 : 14)
            .frame(maxWidth: style.desktop ? 830 : .infinity)
            .frame(maxWidth: .infinity)
        }
        .background { style.backdrop }
        .clipShape(RoundedRectangle(cornerRadius: 21, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 21).strokeBorder(style.ink.opacity(0.13)))
        .font(style.bodyFont).foregroundStyle(style.ink).tint(style.tint)
        .onChange(of: preference, initial: true) { _, key in
            restoredKey = key
            saved = Set(key.flatMap { UserDefaults.standard.stringArray(forKey: $0) } ?? [])
        }
        .onChange(of: saved) { _, ids in
            guard let key = preference, restoredKey == key else { return }
            if ids.isEmpty { UserDefaults.standard.removeObject(forKey: key) }
            else { UserDefaults.standard.set(ids.sorted(), forKey: key) }
        }
        .onChange(of: directory.filters) { _, values in
            if !values.contains(selection) { selection = .all }
        }
        .onChange(of: directory.canFind) { _, enabled in if !enabled { query = "" } }
    }

    @ViewBuilder private var identity: some View {
        let header = style.settings["header"].string
        let avatar = try? creator["avatar"].decode(Photo.self)
        let cover = try? creator["cover"].decode(Photo.self)
        let following = creator["following"].bool
        VStack(spacing: 9) {
            if header == "banner", let cover {
                Picture(photo: cover).aspectRatio(3.4, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: style.radius)).padding(.bottom, -36)
            }
            if header == "portrait", let photo = avatar ?? cover {
                Picture(photo: photo).aspectRatio(0.83, contentMode: .fit).frame(maxWidth: 175)
                    .clipShape(RoundedRectangle(cornerRadius: style.radius))
            } else {
                Picture(photo: avatar, initials: creator.name).frame(width: 76, height: 76)
                    .clipShape(Circle()).overlay(Circle().stroke(.white, lineWidth: 2))
            }
            if !style.theme["logo"].id.isEmpty {
                BrandImage(id: style.theme["logo"].id, tint: style.theme["logo_color"].string)
            } else { Text(creator.name).font(style.title(23)) }
            if let intro = style.settings["intro"].string.nonempty ?? creator["bio"].string.nonempty {
                Text(intro).multilineTextAlignment(.center).frame(maxWidth: 490)
            }
            if let liveHeader { liveHeader() } else {
                HStack(spacing: 7) {
                    Label(following ? "Gefolgt" : "Folgen", systemImage: following ? "checkmark" : "plus")
                        .padding(.horizontal, 11).padding(.vertical, 7)
                        .foregroundStyle(style.onTint).background(style.tint, in: Capsule())
                    if !style.settings["hide_home"].bool {
                        Text("Zur ganzen Seite").padding(.horizontal, 11).padding(.vertical, 7)
                            .overlay(Capsule().strokeBorder(style.ink.opacity(0.4)))
                    }
                }.font(.callout.weight(.medium)).multilineTextAlignment(.center).padding(.top, 5)
                if !directory.profiles.isEmpty {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 36, maximum: 40))]) {
                        ForEach(Array(directory.profiles.enumerated()), id: \.offset) { _, key in
                            let name = LinkImport.networks.first { $0.key == key }?.name ?? key
                            CreatorChannels(channels: []).logo(key).frame(width: 34, height: 34)
                                .foregroundStyle(style.ink).help(name).accessibilityLabel(name)
                        }
                    }.frame(maxWidth: min(360, CGFloat(directory.profiles.count) * 46))
                }
            }
        }.frame(maxWidth: .infinity).overlay(alignment: .topTrailing) {
            if live != nil, let shareURL {
                ShareLink(item: shareURL) { Label("Teilen", systemImage: "square.and.arrow.up").padding(9) }
                    .labelStyle(.iconOnly).buttonStyle(.plain).background(style.ink.opacity(0.08), in: Circle())
            } else {
                Image(systemName: "square.and.arrow.up").padding(9)
                    .background(style.ink.opacity(0.08), in: Circle()).accessibilityLabel("Teilen")
            }
        }
    }
    private var tools: some View {
        VStack(alignment: .leading, spacing: 10) {
            if directory.canFind {
                HStack {
                    Image(systemName: "magnifyingglass")
                    TextField("Links durchsuchen", text: $query).textFieldStyle(.plain)
                        .onChange(of: query) { _, value in if value.count > 100 { query = String(value.prefix(100)) } }
                    if !query.isEmpty {
                        Button("Zurücksetzen", systemImage: "xmark.circle.fill") { query = "" }
                            .buttonStyle(.plain).labelStyle(.iconOnly)
                    }
                }.padding(10).background(style.ink.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
            }
            if directory.filters.count > 1 {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(directory.filters, id: \.self) { option in
                            Button { selection = option } label: {
                                HStack(spacing: 4) {
                                    if option == .saved { Image(systemName: "bookmark") }
                                    Text(LocalizedStringKey(option.rawValue))
                                    if option == .saved, directory.count(saved) > 0 {
                                        Text(String(directory.count(saved)))
                                    }
                                }.padding(.vertical, 7).padding(.horizontal, 11)
                                    .background(option == selection ? style.tint : style.ink.opacity(0.08), in: Capsule())
                                    .foregroundStyle(option == selection ? style.onTint : style.ink)
                            }.buttonStyle(.plain)
                        }
                    }
                }.scrollIndicators(.hidden)
            }
        }
    }
}

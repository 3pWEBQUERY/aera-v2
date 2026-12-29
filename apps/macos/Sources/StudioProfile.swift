import SwiftUI

enum PageSheet: Identifiable {
    case pictures, design, menu
    case edit(StudioCatalog, Record)
    case form(StudioAction)
    var id: String {
        switch self {
        case .pictures: "pictures"
        case .design: "design"
        case .menu: "menu"
        case .form(let action): action.id.uuidString
        case .edit(let key, let row): key.id + row.id
        }
    }
}

struct StudioProfile: View {
    @Environment(Session.self) private var session
    @Environment(\.colorScheme) private var scheme
    @State private var draft: CreatorPageDraft
    @State private var sheet: PageSheet?
    @State private var course: String?
    @State private var preview = false
    @State private var publish = false
    @State private var confirmReload = false
    @State private var checklist = false
    @State private var wishlist = false
    @State private var revision = 0
    @State private var target: String?
    @FocusState private var field: Field?
    private enum Field { case name, bio }

    init(draft: CreatorPageDraft? = nil) {
        _draft = State(initialValue: draft ?? CreatorPageDraft())
    }
    private var accent: Color { StudioColors.color(draft.theme["accent_color"].string).creatorInk(in: scheme) }
    private var online: Bool { draft.publication["status"].string == "published" }
    private var creator: Record { draft.creator }

    var body: some View {
        Group {
            if session.member?.team != nil || session.member?.creatorId == nil {
                ContentUnavailableView("Kein Zugriff", systemImage: "lock")
            } else if draft.ready {
                workspace
            } else if let problem = draft.loadError {
                Retry(error: problem) { await draft.load(session) }
            } else {
                ProgressView()
            }
        }
        // Keep the host's content area stable as the loading indicator is replaced by the editor.
        .frame(maxWidth: .infinity, minHeight: 460, idealHeight: 640, maxHeight: .infinity)
        .navigationTitle("Seite bearbeiten")
        .task(id: revision) { await draft.load(session) }
        .onChange(of: draft.edits) { draft.changed(session) }
        .onChange(of: field) { previous, _ in
            if previous == .name && draft.edits.name.trimmedMarketText.isEmpty { draft.edits.name = draft.saved.name }
        }
        .onDisappear { if draft.dirty && draft.error == nil { Task { await draft.save(session) } } }
        .navigationDestination(isPresented: $preview) { FanPreview() }
        .navigationDestination(isPresented: $publish) { PagePublication() }
        .navigationDestination(item: $course) { CourseWorkshop(id: $0) }
        .sheet(item: $sheet, onDismiss: { revision += 1 }) { presentedSheet($0) }
        .confirmationDialog("Änderungen verwerfen?", isPresented: $confirmReload, titleVisibility: .visible) {
            Button("Neu laden", role: .destructive) { Task { await draft.load(session, discard: true) } }
            Button("Abbrechen", role: .cancel) {}
        }
    }

    private var workspace: some View {
        @Bindable var draft = draft
        return VStack(spacing: 0) {
            controls.padding(.horizontal, 22).padding(.vertical, 14)
            if let problem = draft.error ?? draft.loadError {
                HStack {
                    Label {
                        MacMessage(problem)
                    } icon: {
                        Image(systemName: "exclamationmark.triangle")
                    }.foregroundStyle(.orange)
                    Spacer()
                    Button("Neu laden") {
                        if draft.dirty { confirmReload = true } else { revision += 1 }
                    }
                }.padding(.horizontal, 22).padding(.bottom, 12)
            }
            Divider()
            ScrollViewReader { reader in
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        hero.id("start")
                        tools
                        if !draft.missing.isEmpty {
                            HStack {
                                Label("Einige Inhalte konnten nicht geladen werden.", systemImage: "icloud.slash")
                                Spacer()
                                Button("Erneut versuchen") { revision += 1 }
                            }.foregroundStyle(.secondary)
                        }
                        if let data = draft.lists[.wishlist] {
                            DisclosureGroup(isExpanded: $wishlist) {
                                StudioCollection(key: .wishlist, draft: draft, open: show, course: $course)
                                    .padding(.top, 10)
                            } label: {
                                HStack {
                                    Label("Wunschliste", systemImage: "gift").font(.headline)
                                    Text(data.items.count, format: .number).foregroundStyle(.secondary)
                                    Spacer()
                                    Text(data["enabled"].bool ? "Sichtbar" : "Ausgeblendet").font(.callout)
                                        .foregroundStyle(.secondary)
                                }
                            }.padding(16).deskSurface().id("wishlist")
                        }
                        HStack {
                            Text("Abschnitte").font(.title2.bold())
                            Spacer()
                            if draft.removed != nil {
                                Button("Rückgängig", systemImage: "arrow.uturn.backward") { draft.restore() }
                            }
                            addMenu
                        }.padding(.top, 5)
                        ForEach($draft.edits.layout.sections) { $part in
                            if part.kind != .header {
                                PageSection(part: $part, draft: draft, open: show, course: $course)
                                    .id(part.kind.rawValue)
                            }
                        }
                        if draft.edits.layout.sections.count > 1 && !draft.edits.layout.missing.isEmpty {
                            addMenu.frame(maxWidth: .infinity)
                        }
                    }.padding(22)
                }
                .onChange(of: target) { _, next in
                    guard let next else { return }
                    withAnimation { reader.scrollTo(next, anchor: .top) }
                    target = nil
                }
            }.background(Color.primary.opacity(0.025))
        }
    }
    private var controls: some View {
        ViewThatFits(in: .horizontal) {
            HStack {
                heading
                Spacer()
                actions
            }
            VStack(alignment: .leading, spacing: 10) {
                heading
                ViewThatFits(in: .horizontal) {
                    actions.fixedSize()
                    actions.labelStyle(.iconOnly)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    private var heading: some View {
        HStack(spacing: 10) {
            Text("Seite bearbeiten").font(.title2.bold())
            if draft.saving || draft.loading {
                ProgressView().controlSize(.small)
            } else if draft.dirty {
                Button("Speichern") { Task { await draft.save(session) } }
                    .disabled(draft.conflict).keyboardShortcut("s")
            } else {
                Label("Gespeichert", systemImage: "checkmark.circle").font(.callout).foregroundStyle(.secondary)
            }
        }.fixedSize()
    }
    private var actions: some View {
        HStack(spacing: 9) {
            Button("Als Fan ansehen", systemImage: "eye") { settled { preview = true } }
            Menu {
                Button("Neuer Beitrag", systemImage: "doc.text") { show(.edit(.posts, Record())) }
                Button("Neue Stufe", systemImage: "star") { show(.edit(.tiers, Record())) }.disabled(
                    draft.currency == nil)
                Button("Neues Produkt", systemImage: "bag") { show(.edit(.products, Record())) }.disabled(
                    draft.currency == nil)
                Button("Neuer Kurs", systemImage: "graduationcap") { show(.edit(.courses, Record())) }
                if let action = StudioCatalog.bundles.area.topActions(Record()).first {
                    Button("Neues Paket", systemImage: "shippingbox") { show(.form(action)) }
                }
            } label: {
                Label("Erstellen", systemImage: "plus")
            }.fixedSize()
            Button(online ? "Veröffentlichung" : "Seite veröffentlichen") { settled { publish = true } }
                .buttonStyle(.borderedProminent).disabled(!draft.publication.exists)
        }.controlSize(.large)
    }
    private var addMenu: some View {
        Menu("Abschnitt hinzufügen", systemImage: "plus") {
            ForEach(draft.edits.layout.missing.filter { $0 != .header }) { kind in
                Button {
                    draft.add(kind)
                    target = kind.rawValue
                } label: {
                    Label(LocalizedStringKey(kind.title), systemImage: kind.icon)
                }
            }
        }.fixedSize().disabled(draft.edits.layout.missing.isEmpty)
    }

    private var hero: some View {
        @Bindable var draft = draft
        let theme = draft.theme
        let banner = theme["layout"].string == "banner"
        let avatar = try? creator["avatar"].decode(Photo.self)
        let cover = try? creator["cover"].decode(Photo.self)
        return VStack(spacing: 0) {
            ZStack(alignment: .topTrailing) {
                if let cover { Picture(photo: cover) } else { ProfileWaves(color: accent) }
                Button("Bilder", systemImage: "camera") { show(.pictures) }
                    .controlSize(.large).padding(14)
            }.frame(height: banner ? 156 : 114)
            HStack(alignment: .top, spacing: 16) {
                Button {
                    show(.pictures)
                } label: {
                    Picture(photo: avatar, initials: draft.edits.name).frame(width: 86, height: 86)
                        .background(Color(nsColor: .textBackgroundColor)).clipShape(Circle())
                        .overlay(Circle().strokeBorder(Color(nsColor: .textBackgroundColor), lineWidth: 4))
                }.buttonStyle(.plain).padding(.top, -33).help("Profilbild")
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        TextField("Name", text: $draft.edits.name).font(
                            CreatorTypeface.font(theme["font"].string, title: true)
                        )
                        .focused($field, equals: .name).onSubmit { field = .bio }
                        if field == .name {
                            counter(draft.edits.name, 40)
                        } else {
                            Image(systemName: "pencil").foregroundStyle(.secondary)
                        }
                    }
                    TextField("Biografie", text: $draft.edits.bio, axis: .vertical).lineLimit(1...5)
                        .font(CreatorTypeface.font(theme["font"].string, title: false)).focused($field, equals: .bio)
                    HStack {
                        Text("@" + creator["handle"].string)
                        if draft.publication.exists {
                            Circle().fill(online ? Color.green : .orange).frame(width: 7, height: 7)
                            Text(online ? "Veröffentlicht" : "Entwurf")
                            if online, let url = Routes.url("/c/" + creator["handle"].string.segment) {
                                ShareLink(item: url) { Label("Teilen", systemImage: "square.and.arrow.up") }
                                    .buttonStyle(.borderless)
                            }
                        }
                        Spacer()
                        if field == .bio { counter(draft.edits.bio, 160) }
                    }.font(.callout).foregroundStyle(.secondary)
                }.padding(.top, 14).textFieldStyle(.plain)
            }.padding(.horizontal, 18).padding(.bottom, 16)
            Divider()
            HStack(spacing: 12) {
                Button("Menü", systemImage: "list.bullet") { show(.menu) }.controlSize(.large)
                if draft.edits.layout.hidden {
                    Text("Ausgeblendet").foregroundStyle(.secondary)
                } else {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 18) {
                            ForEach(Array(tabs.enumerated()), id: \.offset) { _, tab in
                                Button(tab.title.nonempty ?? tab.kind.title) {
                                    if tab.kind == .link { show(.menu) } else { target = tab.kind.rawValue }
                                }.buttonStyle(.plain).foregroundStyle(accent).fontWeight(.semibold)
                            }
                        }
                    }
                }
                Spacer(minLength: 0)
                Button("Design bearbeiten", systemImage: "paintpalette") { show(.design) }
                    .disabled(!theme.exists).controlSize(.large).fixedSize()
            }.padding(.horizontal, 18).padding(.vertical, 12)
        }.clipShape(.rect(cornerRadius: 18)).deskSurface(radius: 18)
    }
    private var tabs: [HomeTab] {
        let layout = draft.edits.layout
        var sections = layout.sections
        if draft.lists[.wishlist]?["enabled"].bool == true { sections.insert(HomePart(.wishlist), at: 0) }
        return layout.menu(sections, banner: true)
    }
    private func counter(_ value: String, _ limit: Int) -> some View {
        Text("\(value.utf16.count) / \(limit)").font(.caption.monospacedDigit())
            .foregroundStyle(value.utf16.count > limit ? Color.red : .secondary)
    }
    private var tools: some View {
        let rows = draft.publication["checklist"].array
        let done = rows.filter { $0["done"].bool }.count
        return VStack(alignment: .leading, spacing: 12) {
            StudioToolLayout {
                NavigationLink {
                    WebsiteStudio()
                } label: {
                    Label("Website-Editor", systemImage: "macwindow")
                }

                if !rows.isEmpty {
                    Button {
                        checklist.toggle()
                    } label: {
                        Label("\(done) / \(rows.count)", systemImage: "checklist")
                    }.help("Bereit zur Veröffentlichung")
                }
                NavigationLink {
                    StudioFeatures()
                } label: {
                    Label("Funktionen", systemImage: "switch.2")
                }
                NavigationLink {
                    FanPreview(editing: true)
                } label: {
                    Label("Beitragsansicht", systemImage: "rectangle.grid.2x2")
                }
                NavigationLink {
                    SEOStudio()
                } label: {
                    Label("Suche und Teilen", systemImage: "text.magnifyingglass")
                }
                NavigationLink {
                    BuyButtonStudio()
                } label: {
                    Label("Kaufbuttons", systemImage: "hand.tap")
                }
                NavigationLink {
                    DesignStudio()
                } label: {
                    Label("Öffentliche Profile", systemImage: "link")
                }
            }.buttonStyle(.borderless).padding(.vertical, 4)
            if checklist {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 202), alignment: .leading)], spacing: 12) {
                    ForEach(rows, id: \.checkKey) { row in
                        Label(
                            LocalizedStringKey(CreatorOptions.checklist[row.checkKey] ?? row.checkKey),
                            systemImage: row["done"].bool ? "checkmark.circle.fill" : "circle"
                        )
                        .foregroundStyle(row["done"].bool ? Color.green : .primary)
                    }
                }.padding().deskSurface()
            }
        }
    }
    private func settled(_ action: @escaping () -> Void) {
        field = nil
        Task {
            await draft.save(session)
            if !draft.dirty { action() }
        }
    }
    private func show(_ next: PageSheet) { settled { sheet = next } }

    @ViewBuilder private func presentedSheet(_ item: PageSheet) -> some View {
        switch item {
        case .pictures:
            VStack(alignment: .leading, spacing: 24) {
                HStack {
                    Text("Bilder").font(.title2.bold())
                    Spacer()
                    Button("Fertig") { sheet = nil }.keyboardShortcut(.cancelAction)
                }
                ProfilePictures(creator: creator, changed: draft.receivedPictures)
            }.padding(24).frame(minWidth: 590)
        case .design: DesignEditor(row: draft.theme) {}
        case .menu:
            PageMenuSheet(layout: draft.edits.layout) { layout in
                draft.edits.layout = layout
                Task { await draft.save(session) }
            }
        case .form(let action): StudioEditor(action) { _ in }
        case .edit(let key, let row):
            switch key {
            case .posts: PostEditor(PublicationTarget(post: row.exists ? row : nil))
            case .tiers:
                if let currency = draft.currency { TierEditor(row: row, currency: currency) {} }
            case .products:
                if let currency = draft.currency { ProductEditor(row: row, currency: currency) {} }
            case .courses: CourseSettings(course: row) { saved in course = saved.id }
            default: EmptyView()
            }
        }
    }
}

extension Record {
    fileprivate var checkKey: String { self["key"].string }
}

private struct PageMenuSheet: View {
    @State var layout: HomeLayout
    let apply: (HomeLayout) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var issue: String?
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Text("Menü").font(.headline)
                Spacer()
                Button("Speichern") {
                    do {
                        _ = try layout.body()
                        apply(layout)
                        dismiss()
                    } catch { issue = error.localizedDescription }
                }.keyboardShortcut(.defaultAction)
            }.padding()
            HomeMenuEditor(layout: $layout)
        }.frame(minWidth: 620, minHeight: 490).problem($issue)
    }
}

/// The editor actions keep their intrinsic width in every supported language.
private struct StudioToolLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(subviews, width: proposal.width ?? .infinity).size
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let result = arrange(subviews, width: bounds.width)
        for (view, point) in zip(subviews, result.points) {
            view.place(
                at: CGPoint(x: bounds.minX + point.x, y: bounds.minY + point.y), anchor: .topLeading,
                proposal: .unspecified)
        }
    }
    private func arrange(_ views: Subviews, width: CGFloat) -> (size: CGSize, points: [CGPoint]) {
        var x: CGFloat = 0
        var y: CGFloat = 0
        var line: CGFloat = 0
        var widest: CGFloat = 0
        var points = [CGPoint]()
        for view in views {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width {
                y += line + 11
                x = 0
                line = 0
            }
            points.append(CGPoint(x: x, y: y))
            line = max(line, size.height)
            widest = max(widest, x + size.width)
            x += size.width + 16
        }
        return (CGSize(width: width.isFinite ? width : widest, height: y + line), points)
    }
}

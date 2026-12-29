import SwiftUI

enum StudioNavigation {
    static let dashboard = DeskArea("Übersicht", "/studio", "house", "any")
    static let publish = DeskArea("Veröffentlichung", "/studio/publish", "globe")
    static let page = DeskArea("Seite bearbeiten", "/pages/home", "rectangle.and.pencil.and.ellipsis")
    static let primary =
        [dashboard, page, publish] + DeskArea.studio.filter { $0.path == "/creators/me/website" || $0.path == "/posts" || $0.path == "/seite/ansicht" }

    static func groups(team: Member.Team?, query: String, language: String) -> [DeskArea.Group] {
        let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let pinned = Set(primary.map(\.path))
        let groups =
            [DeskArea.Group("", primary)]
            + DeskArea.sections.map { group in
                DeskArea.Group(group.name, group.areas.filter { !pinned.contains($0.path) })
            }
        return groups.compactMap { group in
            let tools = group.areas.filter { tool in
                guard tool.permits(team) else { return false }
                if search.isEmpty { return true }
                let labels = [group.name, tool.name, tool.path == page.path ? "Startseite" : ""]
                return labels.contains {
                    !$0.isEmpty
                        && ($0.localizedStandardContains(search)
                            || MacLanguage.text($0, language).localizedStandardContains(search))
                }
            }
            return tools.isEmpty ? nil : DeskArea.Group(group.name, tools)
        }
    }
}

struct Studio: View {
    @Environment(Session.self) private var session
    @State private var selected: String
    @State private var collapsed = false
    @State private var popover = false
    @State private var filter = ""
    @State private var expanded = Set<String>()
    @Environment(CreatorPageDraft.self) private var document: CreatorPageDraft?
    @State private var editor = CreatorPageDraft()

    private let initial: String
    private let opening: StudioPageQuery

    init(initial: String = "/studio", opening: StudioPageQuery = StudioPageQuery()) {
        self.initial = initial
        self.opening = opening
        _selected = State(initialValue: initial)
        _expanded = State(
            initialValue: Set(
                DeskArea.sections.filter { group in
                    group.areas.contains {
                        $0.path == initial && !StudioNavigation.primary.map(\.path).contains(initial)
                    }
                }.map(\.name)))
    }
    private var team: Member.Team? { session.member?.team }
    private var current: DeskArea {
        (StudioNavigation.primary + DeskArea.studio).first { $0.path == selected && $0.permits(team) }
            ?? StudioNavigation.dashboard
    }
    var body: some View {
        GeometryReader { geometry in
            let compact = geometry.size.width < 858
            HStack(spacing: 0) {
                if !compact && !collapsed {
                    rail.frame(width: 228)
                    Divider()
                }
                workspace.id(current.path)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .toolbar {
                ToolbarItem(placement: .automatic) {
                    Button("Werkzeuge", systemImage: "list.bullet.indent") {
                        if compact { popover.toggle() } else { collapsed.toggle() }
                    }.help("Werkzeuge")
                        .popover(isPresented: $popover, arrowEdge: .bottom) {
                            rail.frame(width: 264, height: min(560, max(320, geometry.size.height - 48)))
                        }
                }
            }
        }.navigationTitle(LocalizedStringKey(current.path == "/studio" ? "Creator-Studio" : current.name))
    }

    private func select(_ path: String) {
        selected = path
        popover = false
    }

    @ViewBuilder private var workspace: some View {
        switch current.path {
        case "/studio": StudioOverview(select: select, days: Int(opening["tage"]) ?? 7)
        case "/pages/home": StudioProfile(draft: document ?? editor)
        case "/studio/publish": PagePublication()
        default: DeskDestination(area: current, opening: current.path == initial ? opening : StudioPageQuery())
        }
    }

    @Environment(\.locale) private var locale
    private var rail: some View {
        let groups = StudioNavigation.groups(
            team: team, query: filter, language: locale.language.languageCode?.identifier ?? "de")
        return VStack(alignment: .leading, spacing: 12) {
            Text("Werkzeuge").font(.title2.bold()).padding(.leading, 8)
            HStack(spacing: 6) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("Im Studio suchen", text: $filter).textFieldStyle(.plain)
                if !filter.isEmpty {
                    Button("Suche löschen", systemImage: "xmark.circle.fill") { filter = "" }
                        .labelStyle(.iconOnly).buttonStyle(.plain).foregroundStyle(.secondary)
                }
            }.padding(.horizontal, 10).frame(height: 32)
                .background(.quaternary.opacity(0.5), in: .rect(cornerRadius: 9))
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 3) {
                    ForEach(groups, id: \.name) { group in
                        let open = group.name.isEmpty || !filter.isEmpty || expanded.contains(group.name)
                        if !group.name.isEmpty {
                            Button {
                                if expanded.contains(group.name) {
                                    expanded.remove(group.name)
                                } else {
                                    expanded.insert(group.name)
                                }
                            } label: {
                                HStack {
                                    Text(LocalizedStringKey(group.name)).font(.system(size: 12, weight: .semibold))
                                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                                    Spacer(minLength: 4)
                                    if filter.isEmpty {
                                        Image(systemName: open ? "chevron.down" : "chevron.right").font(.caption.bold())
                                    }
                                }.padding(.horizontal, 8).padding(.vertical, 9).contentShape(Rectangle())
                            }.buttonStyle(.plain).foregroundStyle(.secondary).disabled(!filter.isEmpty)
                        }
                        if open {
                            ForEach(group.areas) { area in
                                StudioToolButton(area: area, selected: area.path == current.path) { select(area.path) }
                            }
                        }
                    }
                    if groups.isEmpty {
                        Button("Alle Werkzeuge zeigen") { filter = "" }.buttonStyle(.link).padding(8)
                    }
                }.padding(.bottom, 18)
            }
        }.padding(.horizontal, 12).padding(.top, 22)
    }
}

private struct StudioToolButton: View {
    let area: DeskArea
    let selected: Bool
    let action: () -> Void
    @State private var hovering = false
    var body: some View {
        Button(action: action) {
            HStack(spacing: 9) {
                Image(systemName: area.icon).frame(width: 20).foregroundStyle(selected ? Color.ovateo : .secondary)
                Text(LocalizedStringKey(area.name)).fontWeight(selected ? .semibold : .regular)
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }.padding(.horizontal, 8).padding(.vertical, 8).frame(minHeight: 34)
                .foregroundStyle(selected ? Color.ovateo : .primary)
                .background(
                    selected ? Color.ovateo.opacity(0.095) : Color.primary.opacity(hovering ? 0.045 : 0),
                    in: .rect(cornerRadius: 9)
                )
                .contentShape(Rectangle())
        }.buttonStyle(.plain).onHover { hovering = $0 }
            .accessibilityAddTraits(selected ? .isSelected : [])
            .accessibilityIdentifier("studio-tool-" + area.path)
    }
}

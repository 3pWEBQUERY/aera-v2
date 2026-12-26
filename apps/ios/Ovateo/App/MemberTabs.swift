import SwiftUI

struct MemberTabs: View {
    enum Tab { case home, discover, library, inbox, profile }
    let user: Member
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var scene
    @State private var selection = Tab.home
    @State private var community: Community

    @MainActor init(user: Member, api: API, shelf: OfflineShelf) {
        self.user = user
        _community = State(initialValue: Community(api: api, shelf: shelf))
    }

    var body: some View {
        @Bindable var community = community
        TabView(selection: $selection) {
            MemberStack { HomeView { selection = .discover } }
                .tabItem { Label("Übersicht", systemImage: "house") }.tag(Tab.home)
            MemberStack { DiscoveryView() }
                .tabItem { Label("Entdecken", systemImage: "magnifyingglass") }.tag(Tab.discover)
            MemberStack { LibraryView() }
                .tabItem { Label("Bibliothek", systemImage: "books.vertical") }.tag(Tab.library)
            MemberStack { InboxView() }
                .tabItem { Label("Postfach", systemImage: "bubble.left.and.bubble.right") }
                .badge(community.unread ? Text("•") : nil).tag(Tab.inbox)
            MemberStack { ProfileView(user: user) }
                .tabItem { Label("Profil", systemImage: "person") }.tag(Tab.profile)
        }
        .environment(community)
        .problem($community.failure)
        .task(id: session.revision) { await community.reload() }
        .task(id: "\(session.revision)-\(scene == .active)") {
            guard scene == .active else { return }
            while !Task.isCancelled {
                await community.refreshBadges()
                do { try await Task.sleep(for: .seconds(45)) } catch { return }
            }
        }
    }
}

private struct MemberStack<Content: View>: View {
    @ViewBuilder var content: () -> Content
    var body: some View {
        NavigationStack {
            content().navigationDestination(for: Creator.self) { creator in CreatorView(original: creator) }
        }
    }
}

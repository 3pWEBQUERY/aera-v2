import SwiftUI

struct MemberTabs: View {
    enum Tab { case home, discover, library, inbox, notices }
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var scene
    @State private var selection = Tab.home
    @State private var noticesPath = NavigationPath()
    @State private var community: Community

    @MainActor init(api: API, shelf: OfflineShelf) {
        _community = State(initialValue: Community(api: api, shelf: shelf))
    }

    var body: some View {
        @Bindable var community = community
        TabView(selection: $selection) {
            MemberStack { HomeView { selection = .discover } }
                .tabItem { Label("Übersicht", systemImage: "house.fill") }.tag(Tab.home)
            MemberStack { DiscoveryView().profileAccess() }
                .tabItem { Label("Entdecken", systemImage: "safari.fill") }
                .badge(community.partnerships.unread ? Text("•") : nil).tag(Tab.discover)
            MemberStack { LibraryView().profileAccess() }
                .tabItem { Label("Bibliothek", systemImage: "books.vertical.fill") }.tag(Tab.library)
            MemberStack { InboxView().profileAccess() }
                .tabItem { Label("Postfach", systemImage: "bubble.left.and.bubble.right.fill") }
                .badge(community.unread ? Text("•") : nil).tag(Tab.inbox)
            NavigationStack(path: $noticesPath) {
                NoticesView()
                    .profileAccess()
                    .navigationDestination(for: Creator.self) { CreatorView(original: $0) }
            }
            .tabItem { Label("Mitteilungen", systemImage: "bell.fill") }
            .badge(community.noticeCount)
            .tag(Tab.notices)
        }
        .onChange(of: session.showNotices, initial: true) { _, requested in
            guard requested else { return }
            noticesPath = NavigationPath()
            selection = .notices
            session.showNotices = false
        }
        .environment(community)
        .problem($community.failure)
        .task(id: session.revision) { await community.reload() }
        .task(id: "\(session.revision)-\(session.push.revision)-\(scene == .active)") {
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

private extension View {
    func profileAccess() -> some View {
        toolbar {
            ToolbarItem(placement: .topBarTrailing) { ProfileButton(size: 32) }
        }
    }
}

struct ProfileButton: View {
    var size: CGFloat = 38
    @Environment(Session.self) private var session

    var body: some View {
        if let member = session.member {
            NavigationLink {
                if let current = session.member { ProfileView(user: current) }
            } label: {
                Picture(photo: member.avatar, initials: member.name)
                    .frame(width: size, height: size)
                    .clipShape(Circle())
                    .overlay(Circle().strokeBorder(Color.primary.opacity(0.12), lineWidth: 0.5))
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Profil")
            .accessibilityIdentifier("profile-avatar")
        }
    }
}

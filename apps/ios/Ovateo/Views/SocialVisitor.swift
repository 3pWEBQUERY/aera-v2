import SwiftUI

/// Public profile shown for an incoming link before there is a member account.
/// Keep this separate from MemberSheet so a visit never requests a personal library.
struct SocialVisitor: View {
  let url: URL
  let link: SocialLink
  let close: () -> Void
  @State private var page = MemberResource()
  @State private var tab = ""
  @State private var community: Community
  @Environment(Session.self) private var session

  @MainActor init(url: URL, link: SocialLink, session: Session, close: @escaping () -> Void) {
    self.url = url
    self.link = link
    self.close = close
    _community = State(initialValue: Community(api: session.api, shelf: session.shelf))
  }
  private var profile: CreatorProfile? {
    guard let value = page.value else { return nil }
    return try? CreatorProfile.read(value, fallback: nil)
  }
  private func load() async { await page.fetch("/creators/" + link.handle.segment, session.api) }
  var body: some View {
    NavigationStack {
      Group {
        if let profile, let layout = SocialLayout(profile), layout.matches(url) {
          SocialScreen(
            layout: layout, source: url, tab: $tab, openOffer: { _ in session.signInPage = .email },
            refresh: load)
        } else if let problem = page.problem {
          Retry(error: problem) { await load() }
        } else if let profile {
          VStack(spacing: 16) {
            Avatar(creator: profile.creator, size: 96)
            Text(profile.creator.name).font(.title.bold())
            if let bio = profile.creator.bio { Text(bio).multilineTextAlignment(.center) }
            if let layout = SocialLayout(profile), let target = layout.url(tab: "") {
              Button("Social-Profil öffnen") { session.push.pendingURL = target }
                .buttonStyle(.borderedProminent)
            }
            Button("Anmelden und Beiträge ansehen") { session.signInPage = .email }
          }.padding()
        } else {
          ProgressView()
        }
      }
      .navigationTitle("@" + link.handle).navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Schliessen", systemImage: "xmark", action: close)
        }
        ToolbarItem(placement: .primaryAction) {
          Button("Anmelden") { session.signInPage = .email }
        }
      }.task(id: link.handle) { await load() }
    }.environment(community)
  }
}

struct SocialPublicPost: View {
  let post: Post
  let login: () -> Void
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        if let name = post.sponsorName { Text("Anzeige · " + name).font(.caption.bold()) }
        Text(post.title).font(.title.bold())
        DateLabel(value: post.publishedAt)
        if post.hasAccess {
          ForEach(post.media.filter { $0.kind == "image" }, id: \.id) { item in
            if let image = SocialLayout.photo(id: item.id, alt: item.altText) {
              ContentPhoto(photo: image)
            }
          }
          Text(post.bodyText.nonempty ?? post.summary).lineSpacing(4)
        } else {
          if let lock = post.locked, let photo = lock.preview {
            LockedPicture(photo: photo, lock: lock)
          }
          if let message = post.locked?.message { Text(message) }
        }
        Button(
          post.hasAccess ? "Anmelden und mitmachen" : post.locked?.action ?? "Anmelden",
          action: login
        )
        .buttonStyle(.borderedProminent).controlSize(.large)
      }.frame(maxWidth: 680, alignment: .leading).padding()
    }
  }
}

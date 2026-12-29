import SwiftUI

struct WebsiteContact: View {
  let profile: CreatorProfile
  let block: Record
  let preview: Bool
  var automatic: Alignment = .leading
  @Environment(Session.self) private var session

  private var alignment: Alignment {
    switch block["contactAlign"].string {
    case "center": return .center
    case "left": return .leading
    case "right": return .trailing
    default: return automatic
    }
  }
  private var message: some View {
    Label("Nachricht", systemImage: "paperplane.fill")
  }
  @ViewBuilder private var actions: some View {
    if block.flag("showFollow") {
      if preview {
        Button("Folgen", systemImage: "plus") {}.buttonStyle(.borderedProminent).disabled(true)
      } else {
        FollowButton(creator: profile.creator)
      }
    }
    if block.flag("showMessage") && profile.page["messages_enabled"].bool {
      if preview {
        Button(action: {}) { message }.disabled(true)
      } else if session.member == nil {
        Button { session.signInPage = .email } label: { message }
      } else {
        NavigationLink {
          ComposeView(handle: profile.creator.handle, initialRecipient: profile.creator)
        } label: { message }.accessibilityIdentifier("website-message")
      }
    }
  }
  var body: some View {
    if block.flag("showFollow") || (block.flag("showMessage") && profile.page["messages_enabled"].bool) {
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 10) { actions }.fixedSize()
        VStack(spacing: 8) { actions }
      }.buttonStyle(.bordered).controlSize(.large).buttonBorderShape(.capsule)
        .frame(maxWidth: .infinity, alignment: alignment)
    }
  }
}

struct WebsiteHomeLinks: View {
  let profile: CreatorProfile
  let preview: Bool
  let hasHero: Bool
  @Environment(Community.self) private var community
  @Environment(Session.self) private var session
  var body: some View {
    if !hasHero {
      WebsiteContact(profile: profile, block: Record(), preview: preview)
      CreatorChannels(channels: profile.networks).disabled(preview)
    }
    if !preview && profile.page["fan_referrals_enabled"].bool && community.following(profile.creator) {
      Button("Freunde einladen", systemImage: "person.badge.plus") {
        session.open("/empfehlen", "Freunde einladen")
      }
    }
  }
}

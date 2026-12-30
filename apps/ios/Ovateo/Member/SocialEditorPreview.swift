#if os(iOS)
  import SwiftUI

  struct SocialEditorPhoto: View {
    let id: String
    var x = 50
    var y = 50
    var zoom = 100
    var alt: String? = nil
    var body: some View {
      Picture(
        photo: Photo(
          crop: .init(x: Double(x), y: Double(y), zoom: Double(zoom)),
          url: "/v1/images/" + id.segment + "/display", alt: alt))
    }
  }

  struct SocialEditorPreview: View {
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    let document: SocialEditorDocument
    let creator: Record
    let targets: [Record]
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var selected = "visitor"
    @State private var result: Record?
    @State private var error: String?
    @State private var wide = false
    @State private var attempt = 0

    var body: some View {
      NavigationStack {
        ScrollView {
          VStack(spacing: 16) {
            Picker(words["Vorschau als"], selection: $selected) {
              Text(words["Gast"]).tag("visitor")
              Text(words["Follower"]).tag("follower")
              let tiers = targets.filter { $0["key"].string.hasPrefix("tier:") }
              ForEach(tiers.indices, id: \.self) { i in
                Text(tiers[i].name).tag(tiers[i]["key"].string)
              }
            }.pickerStyle(.menu).accessibilityIdentifier("social.editor.audience")
            Picker(words["Format"], selection: $wide) {
              Text(words["Handy"]).tag(false)
              Text(words["Desktop"]).tag(true)
            }.pickerStyle(.segmented)
            if let result {
              let projected = SocialEditorDocument(site: result["site"].object)
              if projected.position == nil {
                ContentUnavailableView(
                  words["Dieses Profil ist für die Auswahl ausgeblendet"], systemImage: "eye.slash")
              } else {
                SocialEditorSample(
                  document: projected, targets: result["targets"].array, creator: creator,
                  wide: wide
                )
                .clipShape(.rect(cornerRadius: 16))
                .id(selected)
              }
              Text(
                words[
                  "Vorschau mit sichtbaren Inhalten. Aktionen, Käufe und Nachrichten sind deaktiviert."
                ]
              )
              .font(.footnote).foregroundStyle(.secondary)
            } else if let error {
              Text(error).foregroundStyle(.secondary)
              Button("Erneut versuchen") { attempt += 1 }
            } else {
              ProgressView("Vorschau laden …")
            }
          }.padding()
        }
        .navigationTitle(words["Vorschau"])
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .confirmationAction) { Button(words["Fertig"]) { dismiss() } }
        }
      }
      .onChange(of: selected) { _, _ in
        result = nil
        error = nil
      }
      .task(id: selected + "-\(attempt)") {
        let audience = selected
        var body: [String: Any] = ["site": document.site, "preview_as": audience]
        if audience.hasPrefix("tier:") {
          body["preview_as"] = "tier"
          body["tier_id"] = String(audience.dropFirst(5))
        }
        do {
          let value = try await session.api.record(SocialEditorStore.path + "/preview", .post, body)
          guard selected == audience, !Task.isCancelled else { return }
          result = value
        } catch {
          if selected == audience && !Task.isCancelled { self.error = error.localizedDescription }
        }
      }
    }
  }

  struct SocialEditorSample: View {
    @Environment(Session.self) private var session
    private var words: SocialEditorWords { SocialEditorWords(session.member?.locale) }
    typealias Doc = SocialEditorDocument
    let document: Doc
    let targets: [Record]
    let creator: Record
    var wide = false
    @State private var selected: String?
    private var block: Record { Record(document.block) }
    private var profile: Record { document.social }
    private var style: Record { Record(document.style) }
    private var tabs: [Record] { profile["tabs"].array }
    private var current: String {
      let chosen = selected ?? profile["start"].string
      return tabs.contains(where: { $0["key"].string == chosen })
        ? chosen : tabs.first?["key"].string ?? ""
    }
    private var posts: [Record] {
      Array(targets.lazy.filter { $0["key"].string.hasPrefix("post:") }.prefix(6))
    }
    private var accent: Color { Color.socialHex(style["color"].string) }
    private var radius: CGFloat { CGFloat(style["r"].number) }
    var body: some View {
      VStack(alignment: .leading, spacing: 14) {
        if let image = block["img"].string.nonempty {
          SocialEditorPhoto(
            id: image, x: focus("focalX", "phoneFocalX"), y: focus("focal", "phoneFocal"),
            zoom: document.block["imageZoom"] as? Int ?? 100, alt: block["alt"].string
          )
          .aspectRatio(wide ? 3.5 : 2, contentMode: .fit).clipShape(.rect(cornerRadius: radius))
        }
        HStack(spacing: 12) {
          avatar
          VStack(alignment: .leading, spacing: 4) {
            Text("@" + creator["handle"].string).font(.caption).opacity(0.8)
            Text(block["title"].string.nonempty ?? creator.name)
              .font(
                .system(
                  .title2, design: style["font"].string == "news" ? .serif : .default, weight: .bold
                ))
            if let label = block["kicker"].string.nonempty { Text(label).font(.footnote) }
          }
          Spacer()
          if profile["showShare"].raw as? Bool != false {
            Image(systemName: "square.and.arrow.up").accessibilityHidden(true)
          }
        }
        if let text = block["text"].string.nonempty { Text(text).lineLimit(5).font(.subheadline) }
        if !document.highlights.isEmpty {
          ScrollView(.horizontal) {
            HStack {
              ForEach(document.highlights, id: \.self) { key in
                if let item = targets.first(where: { $0["key"].string == key }) {
                  Text(item.name).font(.caption.bold()).padding(8).overlay(Capsule().stroke(accent))
                }
              }
            }
          }
        }
        if !tabs.isEmpty {
          ScrollView(.horizontal) {
            HStack(spacing: 14) {
              ForEach(tabs.indices, id: \.self) { i in
                let tab = tabs[i]
                let key = tab["key"].string
                Button {
                  selected = key
                } label: {
                  Label(
                    tab["label"].string.nonempty ?? words.social[key], systemImage: Doc.symbol(key)
                  )
                  .font(.subheadline.bold()).padding(.vertical, 12)
                  .overlay(alignment: .bottom) {
                    if current == key { Rectangle().fill(accent).frame(height: 3) }
                  }
                }.buttonStyle(.plain).accessibilityAddTraits(current == key ? .isSelected : [])
              }
            }
          }
        }
        if current == "gallery" && !posts.isEmpty { gallery } else { details }
      }
      .padding(16)
      .foregroundStyle(Color.socialHex(style["ink"].string))
      .background(Color.socialHex(style["bg"].string))
    }
    private func focus(_ normal: String, _ phone: String) -> Int {
      if !wide, let value = document.profile[phone] as? Int { return value }
      return document.block[normal] as? Int ?? 50
    }
    private var avatar: some View {
      Group {
        if let id = block["avatar"].string.nonempty {
          SocialEditorPhoto(id: id)
        } else {
          Text(creator.name.prefix(1)).font(.title.bold())
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(accent.opacity(0.18))
        }
      }.frame(width: 58, height: 58).clipShape(Circle())
    }
    private var gallery: some View {
      let count = document.profile[wide ? "columns" : "phoneColumns"] as? Int ?? (wide ? 3 : 2)
      return LazyVGrid(
        columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: max(1, min(4, count))),
        spacing: 4
      ) {
        ForEach(posts.indices, id: \.self) { i in
          let post = posts[i]
          let crop = document.crop(post["key"].string)
          Rectangle().fill(accent.opacity(0.12)).aspectRatio(
            profile["ratio"].string == "portrait" ? 0.8 : 1, contentMode: .fit
          )
          .overlay {
            if post["locked"].bool {
              Image(systemName: "lock.fill").accessibilityLabel("Gesperrt")
            } else if let id = post["img"].string.nonempty {
              SocialEditorPhoto(
                id: id, x: crop?["x"].number ?? 50, y: crop?["y"].number ?? 50, alt: post.name)
            } else {
              Text(post.name).font(.caption.bold()).lineLimit(3).padding(6)
            }
          }
          .overlay(alignment: .bottomLeading) {
            if let name = post["sponsor_name"].string.nonempty {
              Text(words.social["advert"] + " · " + name).font(.caption2).padding(3)
                .foregroundStyle(.white)
                .background(.black.opacity(0.8))
            }
          }
          .clipShape(.rect(cornerRadius: min(12, radius)))
        }
      }
    }
    private var entries: [Record] {
      switch current {
      case "feed": return Array(posts.prefix(2))
      case "events":
        return document.root["pages"].array.flatMap { $0["blocks"].array }.filter {
          $0["kind"].string == "events" && $0["visible"].bool
        }.flatMap { $0["entries"].array }
      case "club":
        let board = profile["board"].string
        return Array(
          targets.filter {
            !$0["locked"].bool && $0["key"].string.hasPrefix("board:")
              && (board.isEmpty || board == $0["key"].string)
          }.prefix(1))
      default:
        guard
          let prefix = [
            "chat": "room:", "courses": "course:", "shop": "product:", "membership": "tier:",
          ][current]
        else { return [] }
        return Array(
          targets.filter { $0["key"].string.hasPrefix(prefix) && !$0["locked"].bool }.prefix(6))
      }
    }
    @ViewBuilder private var details: some View {
      let items = entries
      if items.isEmpty {
        Text("Ohne verfügbare Inhalte wird dieser Bereich im Profil ausgeblendet.").font(.footnote)
      } else {
        ForEach(items.indices, id: \.self) { i in
          let item = items[i]
          VStack(alignment: .leading, spacing: 6) {
            if let sponsor = item["sponsor_name"].string.nonempty {
              Text(words.social["advert"] + " · " + sponsor).font(.caption.bold())
            }
            if !item["locked"].bool, let img = item["img"].string.nonempty {
              SocialEditorPhoto(id: img, alt: item.name).aspectRatio(1.7, contentMode: .fit)
            }
            Label(
              item.text("title", "heading", "name"),
              systemImage: item["locked"].bool ? "lock.fill" : Doc.symbol(current)
            )
            .font(.headline)
            if !item["locked"].bool, let text = item.text("excerpt", "desc", "body").nonempty {
              Text(text).lineLimit(3).font(.footnote)
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(12).background(accent.opacity(0.10), in: .rect(cornerRadius: radius))
        }
      }
    }
  }
#endif

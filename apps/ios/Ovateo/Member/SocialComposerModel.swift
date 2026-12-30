#if os(iOS)
  import Foundation
  import AVFoundation
  import SwiftUI

  struct CompositionError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
  }

  struct SocialComposition: Equatable {
    struct Attachment: Identifiable, Equatable {
      let id: String
      let kind: String
      let name: String
      var alt = ""
      var decorative = false
      var savedAlt: String?
      var showDetails = false
    }

    enum Audience: String, CaseIterable {
      case everyone = "Öffentlich"
      case followers = "Follower und Mitglieder"
      case members = "Ausgewählte Mitgliedsstufen"
    }

    enum Preview: String, CaseIterable {
      case title = "title_only"
      case blurred, hidden
      var label: String {
        switch self {
        case .title: "Nur Titel"
        case .blurred: "Milchglas"
        case .hidden: "Ausblenden"
        }
      }
    }

    var title = ""
    var text = ""
    var media: [Attachment] = []
    var poll = false
    var question = ""
    var choices = ["", ""]
    var multiple = false
    var closes: Date?
    var audience: Audience = .everyone
    var tiers = Set<String>()
    var preview: Preview = .title
    var comments = true
    var tags = ""
    var email = false
    var pin = false
    var planned: Date?

    var type: String { poll ? "poll" : (media.first?.kind ?? "text") }

    func fields(publishing: Bool, now: Date = Date()) throws -> [String: Any] {
      let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
      let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !title.isEmpty, title.utf16.count <= 120 else {
        throw CompositionError("Gib einen Titel mit bis zu 120 Zeichen ein.")
      }
      guard body.utf16.count <= 50_000 else {
        throw CompositionError("Der Text darf höchstens 50’000 Zeichen enthalten.")
      }
      guard !publishing || !body.isEmpty || !media.isEmpty || poll else {
        throw CompositionError("Füge Text, Medien oder eine Umfrage hinzu.")
      }
      if publishing, let planned, !(planned > now && planned.timeIntervalSince(now) <= 366 * 86400)
      {
        throw CompositionError("Wähle einen Zeitpunkt innerhalb der nächsten 366 Tage.")
      }
      let access: [[String: String]]
      switch audience {
      case .everyone: access = [["kind": "public"]]
      case .followers: access = [["kind": "follower"]]
      case .members:
        guard !tiers.isEmpty && tiers.count <= 50 else {
          throw CompositionError("Wähle mindestens eine Mitgliedsstufe aus.")
        }
        access = tiers.sorted().map { ["kind": "tier", "tier_id": $0] }
      }
      guard media.count <= 30 else {
        throw CompositionError("Pro Beitrag sind höchstens 30 Dateien möglich.")
      }
      for item in media where item.kind == "image" {
        let description = item.alt.trimmingCharacters(in: .whitespacesAndNewlines)
        if publishing && !item.decorative && description.isEmpty {
          throw CompositionError("Beschreibe jedes Bild oder kennzeichne es als dekorativ.")
        }
        if !item.decorative && description.utf16.count > 500 {
          throw CompositionError("Kürze den Alternativtext auf 500 Zeichen.")
        }
      }
      let labels = tags.split(separator: ",").map {
        $0.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(
          in: CharacterSet(charactersIn: "#"))
      }.filter { !$0.isEmpty }
      guard labels.count <= 10, labels.allSatisfy({ $0.utf16.count <= 40 }) else {
        throw CompositionError("Verwende höchstens zehn Schlagwörter mit je 40 Zeichen.")
      }
      let blocks: [[String: Any]] =
        body.isEmpty ? [] : [["kind": "paragraph", "content": ["text": body]]]
      let files: [[String: Any]] = media.map {
        [
          "media_id": $0.id, "is_locked": audience != .everyone,
          "show_file_details": $0.showDetails,
        ]
      }
      var result: [String: Any] = [
        "type": type, "title": title, "blocks": blocks, "media": files, "access": access,
        "locked_visibility": preview.rawValue, "comments_enabled": comments, "tags": labels,
        "send_as_email": email, "poll": NSNull(),
      ]
      if poll {
        let prompt = question.trimmingCharacters(in: .whitespacesAndNewlines)
        let options = choices.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter {
          !$0.isEmpty
        }
        guard !prompt.isEmpty && prompt.utf16.count <= 200 else {
          throw CompositionError("Gib eine Frage mit bis zu 200 Zeichen ein.")
        }
        guard (2...10).contains(options.count), Set(options).count == options.count,
          options.allSatisfy({ $0.utf16.count <= 100 })
        else {
          throw CompositionError(
            "Gib zwei bis zehn verschiedene Antworten mit je höchstens 100 Zeichen ein.")
        }
        var value: [String: Any] = [
          "question": prompt, "options": options, "multiple_choice": multiple,
        ]
        if let closes {
          guard !publishing || closes > (planned ?? now) else {
            throw CompositionError("Die Umfrage muss nach der Veröffentlichung enden.")
          }
          value["closes_at"] = closes.ISO8601Format()
        }
        result["poll"] = value
      }
      return result
    }

    // Bestehende Webentwürfe nur übernehmen, wenn der mobile Editor ihre Inhalte und Rechte abbildet.
    static func resume(_ row: Record) throws -> SocialComposition {
      let incompatible = CompositionError(
        "Dieser Entwurf nutzt zusätzliche Einstellungen. Öffne ihn im Webstudio, um sie beizubehalten."
      )
      let blocks = row["blocks"].array
      let rules = row["access"].array
      guard row["status"].string == "draft", blocks.count <= 1,
        blocks.allSatisfy({
          $0["kind"].string == "paragraph" && $0["content"]["styles"].array.isEmpty
        }),
        !row["link_url"].exists, !row["guest_name"].exists,
        !row["sales_rules"]["free_after_days"].exists,
        !rules.isEmpty, rules.allSatisfy({ !$0["available_from"].exists }),
        let preview = Preview(rawValue: row["locked_visibility"].string)
      else { throw incompatible }
      var form = SocialComposition()
      form.preview = preview
      switch Set(rules.map { $0["kind"].string }) {
      case ["public"]: form.audience = .everyone
      case ["follower"]: form.audience = .followers
      case ["tier"]:
        form.audience = .members
        form.tiers = Set(rules.map { $0["tier_id"].string })
      default: throw incompatible
      }
      for file in row["media"].array {
        let asset = file["media"]
        guard file["is_locked"].bool == (form.audience != .everyone),
          !file["cover_media_id"].exists,
          !file["title"].exists, ["image", "video", "audio"].contains(asset["kind"].string)
        else { throw incompatible }
        let alt = asset["alt_text"]
        form.media.append(
          Attachment(
            id: asset.id, kind: asset["kind"].string, name: asset["file_name"].string,
            alt: alt.string, decorative: alt.exists && alt.string.isEmpty,
            savedAlt: alt.exists ? alt.string : nil, showDetails: file["show_file_details"].bool))
      }
      form.title = row["title"].string
      form.text = blocks.first?["content"]["text"].string ?? ""
      form.tags = row["tags"].array.map(\.string).joined(separator: ", ")
      form.comments = row["comments_enabled"].bool
      form.email = row["send_as_email"].bool
      if row["poll"].exists {
        let poll = row["poll"]
        form.poll = true
        form.question = poll["question"].string
        form.choices = poll["options"].array.map { $0["label"].string }
        form.multiple = poll["multiple_choice"].bool
        form.closes = poll["closes_at"].string.apiDate
      }
      guard form.type == row["type"].string else { throw incompatible }
      return form
    }
  }

  @MainActor @Observable final class SocialComposerStore {
    var draft = SocialComposition()
    private(set) var draftID: String?
    private var updated = ""
    private var saved = SocialComposition()
    private var createKey = UUID().uuidString
    private var attempted: SocialComposition?
    var busy: String?
    var error: String?
    var notice: String?
    var finished = false
    var pinRetry = false
    var changed: Bool { draft != saved }

    func resume(_ row: Record) throws {
      draft = try .resume(row)
      saved = draft
      draftID = row.id
      updated = row["updated_at"].string
      notice = nil
    }

    func save(_ api: API, publish: Bool) async throws {
      let body = try draft.fields(publishing: publish)
      if let draftID {
        let latest = try await api.record("/posts/" + draftID.segment + "/draft")
        guard latest["status"].string == "draft", latest["updated_at"].string == updated else {
          throw CompositionError(
            "Dieser Beitrag wurde inzwischen geändert. Öffne ihn erneut, bevor du weitermachst.")
        }
      }
      for index in draft.media.indices {
        let photo = draft.media[index]
        guard photo.kind == "image" else { continue }
        let description =
          photo.decorative ? "" : photo.alt.trimmingCharacters(in: .whitespacesAndNewlines).nonempty
        if description != photo.savedAlt {
          let alt: Any = description.map { $0 as Any } ?? NSNull()
          _ = try await api.record("/media/" + photo.id.segment, .patch, ["alt_text": alt])
          draft.media[index].savedAlt = description
        }
      }
      let stored: Record
      if let draftID {
        stored = try await api.record("/posts/" + draftID.segment, .patch, body)
      } else {
        if attempted != draft {
          createKey = UUID().uuidString
          attempted = draft
        }
        stored = try await api.record("/posts", .post, body, key: createKey)
      }
      guard !stored.id.isEmpty, stored["status"].string == "draft" else {
        throw APIError.unexpected
      }
      draftID = stored.id
      saved = draft
      updated = stored["updated_at"].string
      notice = "Entwurf gespeichert"
      guard publish else { return }
      var release: [String: Any] = ["send_as_email": draft.email]
      if let when = draft.planned { release["publish_at"] = when.ISO8601Format() }
      let post = try await api.record("/posts/" + stored.id.segment + "/publish", .post, release)
      guard ["scheduled", "published"].contains(post["status"].string) else {
        throw APIError.unexpected
      }
      finished = true
      if post["status"].string == "scheduled" {
        notice =
          draft.planned == nil
          ? "Der Beitrag erscheint nach der Videoprüfung." : "Die Veröffentlichung ist geplant."
        if draft.pin {
          notice = (notice ?? "") + " Nach dem Erscheinen kannst du ihn im Webstudio anheften."
        }
      } else {
        notice = "Beitrag veröffentlicht"
        if draft.pin { await pin(api) }
      }
    }

    func pin(_ api: API) async {
      guard let draftID, finished else { return }
      do {
        _ = try await api.record("/posts/" + draftID.segment + "/pin", .put)
        pinRetry = false
        notice = "Beitrag veröffentlicht und angeheftet"
      } catch {
        pinRetry = true
        notice = "Der Beitrag ist veröffentlicht. Das Anheften ist fehlgeschlagen."
      }
    }

    func perform(_ label: String, _ work: () async throws -> Void) async {
      guard busy == nil else { return }
      busy = label
      error = nil
      notice = nil
      defer { busy = nil }
      do { try await work() } catch {
        if !Task.isCancelled { self.error = error.localizedDescription }
      }
    }
  }

  extension API {
    static func socialFileKind(_ ext: String) -> (kind: String, mime: String)? {
      let name = ext.lowercased()
      let video = [
        "mp4": "video/mp4", "mov": "video/quicktime", "m4v": "video/x-m4v", "webm": "video/webm",
        "mkv": "video/x-matroska",
      ]
      let audio = [
        "m4a": "audio/mp4", "mp3": "audio/mpeg", "aac": "audio/aac", "wav": "audio/wav",
        "ogg": "audio/ogg", "flac": "audio/flac",
      ]
      if let type = video[name] { return ("video", type) }
      if let type = audio[name] { return ("audio", type) }
      return nil
    }

    func uploadSocialFile(_ file: URL) async throws -> SocialComposition.Attachment {
      let access = file.startAccessingSecurityScopedResource()
      defer { if access { file.stopAccessingSecurityScopedResource() } }
      guard file.isFileURL, let format = Self.socialFileKind(file.pathExtension) else {
        throw CompositionError("Wähle eine unterstützte Audio- oder Videodatei.")
      }
      let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
      guard size > 0, size <= (format.kind == "video" ? 500 : 200) * 1024 * 1024 else {
        throw CompositionError(
          "Wähle eine Datei mit höchstens 500 MB für Video oder 200 MB für Audio.")
      }
      var fields: [String: Any] = [
        "kind": format.kind, "purpose": "content", "file_name": file.lastPathComponent,
        "mime_type": format.mime, "size_bytes": size,
      ]
      if let duration = try? await AVURLAsset(url: file).load(.duration) {
        let ms = duration.seconds * 1000
        if ms.isFinite, ms >= 1, ms < Double(Int32.max) { fields["duration_ms"] = Int(ms) }
      }
      try Task.checkCancellation()
      let upload = try await record("/media", .post, fields)
      guard let url = URL(string: upload["upload_url"].string), Routes.secure(url),
        upload["method"].string == "PUT", !upload["media_id"].string.isEmpty
      else { throw APIError.rejected }
      var request = URLRequest(url: url, timeoutInterval: 3600)
      request.httpMethod = "PUT"
      request.allHTTPHeaderFields = upload["headers"].raw as? [String: String]
      let configuration = URLSessionConfiguration.ephemeral
      configuration.httpShouldSetCookies = false
      configuration.httpCookieStorage = nil
      configuration.urlCredentialStorage = nil
      let session = URLSession(
        configuration: configuration, delegate: DirectOnly(), delegateQueue: nil)
      defer { session.finishTasksAndInvalidate() }
      let (_, response) = try await session.upload(for: request, fromFile: file)
      guard let result = response as? HTTPURLResponse, (200..<300).contains(result.statusCode)
      else { throw APIError.unexpected }
      let id = upload["media_id"].string
      let path = "/media/" + id.segment
      var item = try await record(path + "/complete", .post)
      for _ in 0..<90 {
        let status = item["status"].string
        if status == "ready" || (format.kind == "video" && status == "processing") {
          return .init(id: id, kind: format.kind, name: file.lastPathComponent)
        }
        if ["failed", "blocked"].contains(status) {
          throw CompositionError("Die Datei wurde bei der Prüfung abgelehnt.")
        }
        try await Task.sleep(for: .seconds(1))
        item = try await record(path)
      }
      throw CompositionError(
        "Die Datei konnte noch nicht freigegeben werden. Versuche es später erneut.")
    }
  }
#endif

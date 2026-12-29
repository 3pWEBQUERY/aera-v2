import SwiftUI
import UniformTypeIdentifiers

struct ForumAlerts: View {
    let forum: Record
    @Environment(Session.self) private var session
    @State private var choice = "personal"
    @State private var saved = "personal"
    var body: some View {
        HStack {
            Picker("Benachrichtigungen", selection: $choice) {
                Text("Nur persönlich").tag("personal")
                Text("Ankündigungen").tag("announcements")
                Text("Neue Themen").tag("topics")
                Text("Alle Beiträge").tag("all")
            }
            if saved != choice {
                ActionButton("Sichern") {
                    let selected = choice
                    _ = try await session.api.record(
                        "/forums/" + forum.id.segment + "/notifications", .put, ["notifications": selected])
                    saved = selected
                }
            }
        }.task(id: forum.id) {
            choice = forum["notifications"].string.nonempty ?? "personal"
            saved = choice
        }
    }
}

struct ForumPoll: View {
    let topic: Record
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var selection = Set<String>()
    private var poll: Record { topic["poll"] }
    private var mine: Set<String> { Set(poll["my_option_ids"].array.map(\.string)) }
    var body: some View {
        let ended = topic["closed"].bool || (poll["closes_at"].string.apiDate ?? .distantFuture) <= Date()
        VStack(alignment: .leading, spacing: 7) {
            Text(
                ended
                    ? "Umfrage beendet"
                    : poll["multiple_choice"].bool ? "Mehrfachauswahl möglich" : "Eine Antwort auswählen"
            ).font(.headline)
            if poll["closes_at"].exists { Text("Ende am " + poll["closes_at"].date).foregroundStyle(.secondary) }
            let total = poll["options"].array.reduce(0) { $0 + $1["votes"].number }
            Records(poll["options"].array) { row in
                HStack {
                    SelectionToggle(
                        id: row.id, title: row.name, selection: $selection, multiple: poll["multiple_choice"].bool
                    )
                    .disabled(ended || session.member == nil)
                    Spacer()
                    if row["votes"].exists {
                        ProgressView(value: Double(row["votes"].number), total: Double(max(1, total))).frame(width: 120)
                        Text("\(row["votes"].number)").monospacedDigit()
                    }
                }
            }
            if !ended && session.member != nil {
                ActionButton(mine.isEmpty ? "Abstimmen" : "Stimme ändern") {
                    _ = try await session.api.record(
                        "/threads/" + topic.id.segment + "/poll-vote", .put, ["option_ids": selection.sorted()])
                    await changed()
                }.disabled(selection.isEmpty || selection == mine)
            }
        }.task(id: mine) { selection = mine }
    }
}

struct ForumRound: View {
    let topic: Record
    let base: String
    @Environment(Session.self) private var session
    @State private var creatorID = ""
    @State private var question = ""
    @State private var issue: String?
    var body: some View {
        let round = topic["round"]
        VStack(alignment: .leading, spacing: 8) {
            Label("Fragerunde", systemImage: "bubble.left.and.bubble.right").font(.headline)
            Text(round["starts_at"].date + " – " + round["ends_at"].date)
            Text("\(round["answered_count"].number) von \(round["question_count"].number) Fragen beantwortet")
                .foregroundStyle(.secondary)
            if round["state"].string == "open" && !round["prices"].array.isEmpty && session.member != nil {
                TextField("Frage mit verbindlicher Antwort", text: $question, axis: .vertical).lineLimit(2...6)
                Text("Antwortfrist in Tagen – \(round["answer_days"].number)").font(.caption)
                if let issue {
                    Retry(error: issue) { await load() }
                } else if !creatorID.isEmpty && !question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Records(round["prices"].array) { price in
                        CheckoutLink(
                            creatorID: creatorID, kind: "question", item: topic, price: price,
                            extra: ["blocks": [["kind": "paragraph", "content": ["text": question]]]])
                    }
                }
            }
        }.task(id: topic.id) { if !round["prices"].array.isEmpty { await load() } }
    }
    private func load() async {
        guard base.hasSuffix("/forums") else { return }
        do {
            issue = nil
            creatorID = try await session.api.record(String(base.dropLast(7)))["creator"].id
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct LocalReport: View {
    let id: String
    var comment = false
    @Environment(Session.self) private var session
    @State private var reason = ""
    @State private var sent = false
    var body: some View {
        if sent {
            Label("An die Moderation gesendet", systemImage: "checkmark").foregroundStyle(.secondary)
        } else {
            DisclosureGroup("Der Community-Moderation melden") {
                TextField("Begründung (optional)", text: $reason, axis: .vertical).lineLimit(1...5)
                ActionButton("Meldung senden", confirm: "Zur Prüfung an die Moderation dieser Community senden?") {
                    var payload = [comment ? "comment_id" : "thread_id": id]
                    payload["reason"] = reason.trimmingCharacters(in: .whitespacesAndNewlines).nonempty
                    _ = try await session.api.record("/community-reports", .post, payload)
                    sent = true
                }.disabled(reason.count > 500)
            }.font(.callout)
        }
    }
}

struct MacTopicComposer: View {
    let forum: Record
    var creator = false
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var kind = "text"
    @State private var title = ""
    @State private var writing = ForumWriting()
    @State private var link = ""
    @State private var flair = ""
    @State private var byline = ""
    @State private var announcement = false
    @State private var options = ["", ""]
    @State private var multiple = false
    @State private var limited = false
    @State private var end = Date.now.addingTimeInterval(86400)
    @State private var planned = false
    @State private var start = Date.now
    @State private var price = ""
    @State private var currency = "CHF"
    @State private var selection = ""
    @State private var media = [(id: String, name: String)]()
    @State private var importer = false
    @State private var busy = false
    @State private var issue: String?
    private var path: String { "/forums/" + forum.id.segment + "/threads" }
    private var trimmed: [String] { options.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) } }
    private var invalid: Bool {
        if title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || title.count > 200 || byline.count > 80 {
            return true
        }
        switch kind {
        case "poll":
            return trimmed.contains { $0.isEmpty || $0.count > 100 } || Set(trimmed).count != trimmed.count
                || (limited && end <= Date())
        case "link":
            return !["http", "https"].contains(URL(string: link)?.scheme?.lowercased())
                || URL(string: link)?.host == nil
        case "image", "video": return media.isEmpty
        case "post": return selection.isEmpty
        case "questions": return end <= (planned ? start : Date())
        default: return writing.empty
        }
    }
    var body: some View {
        Form {
            Section(forum.name) {
                Picker("Format", selection: $kind) {
                    Text("Text").tag("text")
                    Text("Umfrage").tag("poll")
                    Text("Link").tag("link")
                    Text("Fotos").tag("image")
                    Text("Video").tag("video")
                    if creator {
                        Text("Fragerunde").tag("questions")
                        Text("Beitrag").tag("post")
                    }
                }.onChange(of: kind) { _, _ in media = [] }
                TextField("Titel", text: $title)
                ForumFields(forum: forum.id, writing: $writing)
                if !forum["flairs"].array.filter({ $0["kind"].string != "member" }).isEmpty {
                    Picker("Kategorie", selection: $flair) {
                        Text("Keine").tag("")
                        ForEach(forum["flairs"].array.filter({ $0["kind"].string != "member" }), id: \.id) {
                            Text($0.name).tag($0.id)
                        }
                    }
                }
                TextField("Anzeigename (optional)", text: $byline)
                if creator { Toggle("Ankündigung", isOn: $announcement) }
            }
            extras
            ActionButton("Veröffentlichen", confirm: "Thema in „\(forum.name)“ veröffentlichen?") {
                busy = true
                defer { busy = false }
                _ = try await session.api.record(path, .post, try payload())
                await changed()
                dismiss()
            }.buttonStyle(.borderedProminent).disabled(invalid)
        }.formStyle(.grouped).disabled(busy).navigationTitle("Neues Thema")
            .fileImporter(isPresented: $importer, allowedContentTypes: kind == "video" ? [.movie] : [.image]) {
                result in
                Task {
                    busy = true
                    defer { busy = false }
                    do {
                        let file = try result.get()
                        let id = try await session.api.uploadStudio(file, field: "media_ids", path: path)
                        media.append((id, file.lastPathComponent))
                    } catch { issue = error.localizedDescription }
                }
            }.problem($issue)
    }
    @ViewBuilder private var extras: some View {
        switch kind {
        case "link": TextField("Webadresse", text: $link)
        case "image", "video":
            Section("Anhänge") {
                ForEach(media, id: \.id) { item in
                    HStack {
                        Text(item.name)
                        Spacer()
                        Button("Entfernen") { media.removeAll { $0.id == item.id } }
                    }
                }
                Button("Datei auswählen", systemImage: "paperclip") { importer = true }.disabled(
                    media.count >= (kind == "video" ? 1 : 10))
                if busy { ProgressView() }
            }
        case "post":
            Section("Veröffentlichte Beiträge") {
                MemberList("/posts?status=published") { _, posts, _ in
                    Records(posts, empty: "Keine Beiträge") { row in
                        Button {
                            selection = row.id
                        } label: {
                            Label(row.name, systemImage: selection == row.id ? "checkmark.circle.fill" : "circle")
                        }
                    }
                }.frame(height: 200)
            }
        case "questions":
            Section("Zeitraum und Antwortpreis") {
                Toggle("Beginn planen", isOn: $planned)
                if planned { DatePicker("Beginn", selection: $start) }
                DatePicker("Ende", selection: $end)
                TextField("Antwortpreis (optional)", text: $price)
                Picker("Währung", selection: $currency) {
                    ForEach(["CHF", "EUR", "USD"], id: \.self) { Text($0).tag($0) }
                }
            }
        case "poll":
            Section("Antworten") {
                ForEach(options.indices, id: \.self) { index in
                    HStack {
                        TextField(
                            "Option \(index+1)",
                            text: Binding(
                                get: { options.indices.contains(index) ? options[index] : "" },
                                set: { if options.indices.contains(index) { options[index] = $0 } }))
                        Button("Entfernen", systemImage: "minus.circle") { options.remove(at: index) }.labelStyle(
                            .iconOnly
                        )
                        .disabled(options.count <= 2)
                    }
                }
                Button("Option hinzufügen", systemImage: "plus.circle") { options.append("") }.disabled(
                    options.count == 10)
                Toggle("Mehrfachauswahl", isOn: $multiple)
                Toggle("Ende festlegen", isOn: $limited)
                if limited { DatePicker("Ende", selection: $end) }
            }
        default: EmptyView()
        }
    }
    private func payload() throws -> [String: Any] {
        var data: [String: Any] = ["type": kind, "title": title]
        if !writing.empty { data["blocks"] = try writing.payload() }
        data["author_name"] = byline.trimmingCharacters(in: .whitespacesAndNewlines).nonempty
        data["flair_id"] = flair.nonempty
        if announcement && creator { data["announcement"] = true }
        switch kind {
        case "link": data["link_url"] = link
        case "post": data["post_id"] = selection
        case "video", "image": data["media_ids"] = media.map(\.id)
        case "questions":
            var round: [String: Any] = ["ends_at": end.ISO8601Format()]
            if planned { round["starts_at"] = start.ISO8601Format() }
            if !price.isEmpty {
                guard let minor = CreatorOptions.price(price) else {
                    throw EditFailure("Bitte prüfe den Antwortpreis.")
                }
                round["prices"] = [["currency": currency, "amount_minor": minor]]
            }
            data["round"] = round
        case "poll":
            var poll: [String: Any] = ["multiple_choice": multiple, "options": trimmed]
            if limited { poll["closes_at"] = end.ISO8601Format() }
            data["poll"] = poll
        default: break
        }
        return data
    }
}

struct ForumTools: View {
    let item: Record
    let topic: Record
    let viewer: Record
    let forum: Record
    var comment = false
    var base = ""
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var editing = false
    private var moderator: Bool { ["moderator", "creator"].contains(viewer["role"].string) }
    private var thread: String { "/threads/" + topic.id.segment }
    private var path: String { comment ? "/forum-comments/" + item.id.segment : thread }
    var body: some View {
        if !item.id.isEmpty && !["deleted", "removed"].contains(item["status"].string) {
            DisclosureGroup(comment ? "Antwortoptionen" : "Themenoptionen") {
                if comment && topic.exists {
                    LabeledContent("Punkte", value: String(item["score"].number))
                    ForEach([1, -1], id: \.self) { score in
                        ActionButton(
                            score > 0 ? "Hilfreich" : "Nicht hilfreich",
                            system: score > 0 ? "hand.thumbsup" : "hand.thumbsdown"
                        ) {
                            _ = try await session.api.record(
                                "/votes", .put,
                                ["comment_id": item.id, "value": item["vote"].number == score ? 0 : score])
                            await changed()
                        }
                    }
                    if topic["mine"].bool || moderator {
                        let selected = topic["answer_comment_id"].string == item.id
                        ActionButton(selected ? "Markierung entfernen" : "Als Lösung markieren") {
                            _ = try await session.api.record(
                                thread, .patch, ["answer_comment_id": Record(selected ? nil : item.id).raw])
                            await changed()
                        }
                    }
                }
                if item["mine"].bool {
                    Button("Bearbeiten", systemImage: "pencil") { editing = true }
                    ActionButton(
                        "Löschen", confirm: comment ? "Eigene Antwort löschen?" : "Eigenes Thema löschen?",
                        destructive: true
                    ) {
                        _ = try await session.api.record(path, .delete)
                        if comment { await changed() } else { dismiss() }
                    }
                }
                if moderator {
                    ForumMemberLabel(author: item["author"], forum: forum, changed: changed)
                }
                if !comment && moderator {
                    if !base.isEmpty { MoveForumTopic(topic: topic, base: base, current: forum.id) { dismiss() } }
                    ForEach(["pinned", "closed", "announcement"], id: \.self) { key in
                        let active = item[key].bool
                        let label =
                            key == "pinned"
                            ? (active ? "Loslösen" : "Anheften")
                            : key == "closed"
                                ? (active ? "Wieder öffnen" : "Thema schliessen")
                                : (active ? "Ankündigung entfernen" : "Als Ankündigung markieren")
                        ActionButton(label, confirm: label + "?") {
                            _ = try await session.api.record(path, .patch, [key: !active])
                            await changed()
                        }
                    }
                }
            }.sheet(isPresented: $editing) {
                ForumEdit(item: item, forum: forum, path: path, comment: comment, changed: changed)
            }
        }
    }
}

private struct ForumEdit: View {
    let item: Record
    let forum: Record
    let path: String
    let comment: Bool
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var writing = ForumWriting()
    @State private var flair = ""
    private var blocks: [Record] { item["blocks"].array }
    private var changedText: Bool {
        guard let value = try? writing.payload() else { return true }
        return !(value as NSArray).isEqual(blocks.map(\.raw))
    }
    var body: some View {
        VStack {
            Form {
                if !comment {
                    TextField("Titel", text: $title)
                    if !forum["flairs"].array.filter({ $0["kind"].string != "member" }).isEmpty {
                        Picker("Kategorie", selection: $flair) {
                            Text("Keine").tag("")
                            ForEach(forum["flairs"].array.filter({ $0["kind"].string != "member" }), id: \.id) {
                                Text($0.name).tag($0.id)
                            }
                        }
                    }
                }
                if item["type"].string != "post" {
                    ForumFields(forum: forum.id, writing: $writing)
                }
            }.formStyle(.grouped)
            HStack {
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                ActionButton("Änderungen speichern") {
                    var payload = [String: Any]()
                    if !comment && item.name != title { payload["title"] = title }
                    if !comment && item["flair"].id != flair { payload["flair_id"] = Record(flair.nonempty).raw }
                    if changedText && item["type"].string != "post" { payload["blocks"] = try writing.payload() }
                    guard !payload.isEmpty else { return }
                    _ = try await session.api.record(path, .patch, payload)
                    await changed()
                    dismiss()
                }.buttonStyle(.borderedProminent).disabled(
                    !changedText && (comment || (item.name == title && item["flair"].id == flair)))
            }.padding()
        }.frame(minWidth: 590, minHeight: 450).onAppear {
            title = item.name
            flair = item["flair"].id
            writing = ForumWriting(blocks)
        }
    }
}

struct WikiContent: View {
    let response: Record
    var body: some View {
        if ["creator", "moderator"].contains(response["viewer"]["role"].string), let id = response["forum"].id.nonempty
        {
            NavigationLink("Wiki bearbeiten und Versionsverlauf") { WikiDesk(endpoint: "/forums/" + id.segment) }
        }
        ContentBlocks(data: response["wiki"])
    }
}

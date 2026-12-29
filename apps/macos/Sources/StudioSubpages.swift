import SwiftUI

extension DeskArea {
    var requiresVerification: Bool {
        ["/payments", "/members", "/exports", "/balance", "/payouts", "/statements"].contains(base)
    }
}

struct StudioVerification: View {
    @Environment(Session.self) private var session
    var body: some View {
        ContentUnavailableView {
            Label("Zweiter Faktor erforderlich", systemImage: "checkmark.shield")
        } actions: {
            if session.member?.mfaMethods?.isEmpty == false {
                Button("Anmeldung bestätigen") { session.signInPage = .code }.buttonStyle(.borderedProminent)
            } else {
                NavigationLink("Sicherheit einrichten") { AccountSecurity() }.buttonStyle(.borderedProminent)
            }
        }
    }
}

struct StudioIncome: View {
    let area: DeskArea
    @Environment(Session.self) private var session
    @State private var period: String
    @State private var kind: String
    @State private var cursor: String
    @State private var balance = MemberResource()
    init(area: DeskArea, opening: StudioPageQuery) {
        self.area = area
        _period = State(initialValue: opening["zeit"].nonempty ?? "all")
        _kind = State(initialValue: opening["art"])
        _cursor = State(initialValue: opening["cursor"])
    }
    private var route: String {
        StudioPageQuery.payments(kind: kind, period: period, zone: session.member?.editorialZone ?? .current)
            .studioCursor(cursor)
    }
    private func amount(_ label: String, _ item: Record) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(LocalizedStringKey(label)).foregroundStyle(.secondary)
            Text(item.array.map(\.money).joined(separator: " · ").nonempty ?? "—").font(.title3.bold().monospacedDigit())
        }.padding(12).frame(maxWidth: .infinity, alignment: .leading).deskSurface()
    }
    private var accounts: some View {
        HStack {
            ForEach(DeskArea.studio.filter { ["/balance", "/payouts", "/statements", "/exports"].contains($0.path) }, id: \.path) { tool in
                NavigationLink { DeskDestination(area: tool) } label: { Label(LocalizedStringKey(tool.name), systemImage: tool.icon) }
            }
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 14) {
                ViewThatFits(in: .horizontal) {
                    HStack { Text("Einnahmen").font(.largeTitle.bold()); Spacer(); accounts.fixedSize() }
                    VStack(alignment: .leading) { Text("Einnahmen").font(.largeTitle.bold()); accounts }
                }
                if let issue = balance.problem { Retry(error: issue) { await balance.fetch("/balance", session.api) } }
                if let values = balance.value {
                    HStack(spacing: 12) {
                        amount("Verfügbar", values["available"])
                        amount("Ausstehend", values["pending"])
                        amount("Einbehalten", values["held"])
                    }
                    if values["next_release_at"].exists {
                        LabeledContent("Nächste Freigabe", value: values["next_release_at"].date)
                    }
                }
                HStack {
                    Picker("Art", selection: $kind) {
                        Text("Alle").tag("")
                        ForEach(StudioPageQuery.paymentKinds, id: \.self) { key in
                            Text(LocalizedStringKey(StudioEvent.titles[key] ?? key)).tag(key)
                        }
                    }
                    Picker("Zeitraum", selection: $period) {
                        Text("Alle").tag("all")
                        Text("Dieser Monat").tag("month")
                        Text("Letzter Monat").tag("last")
                        Text("Dieses Jahr").tag("year")
                    }
                    if !cursor.isEmpty { Button("Zur ersten Seite") { cursor = "" } }
                }.onChange(of: kind) { cursor = "" }.onChange(of: period) { cursor = "" }
            }.padding([.horizontal,.top], 20)
            MemberList(route) { _, rows, _ in
                Records(rows, empty: "Keine Zahlungen") { row in
                    NavigationLink { DeskDetail(area: area, row: row) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "creditcard").foregroundStyle(Color.ovateo)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(row["label"].string).font(.headline)
                                Text([row["fan_name"].string, row["paid_at"].date].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            VStack(alignment: .trailing, spacing: 4) {
                                Text(row.setting("amount_minor", row["gross_minor"].number).money).fontWeight(.semibold).monospacedDigit()
                                if row["status"].string == "succeeded" { Text("Bezahlt").foregroundStyle(.green) }
                                else { Text(row.status).foregroundStyle(.secondary) }
                            }
                        }.padding(.vertical, 6)
                    }
                }
            }
        }.task { await balance.fetch("/balance", session.api) }
    }
}

struct StudioComments: View {
    @Environment(Session.self) private var session
    @State private var filter: String
    @State private var cursor: String
    @State private var creator = MemberResource()
    init(opening: StudioPageQuery) {
        _filter = State(initialValue: ["unbeantwortet":"open", "verborgen":"hidden", "gesperrt":"bans"][opening["filter"]] ?? "all")
        _cursor = State(initialValue: opening["cursor"])
    }
    private var path: String { Routes.query("/comments", [("filter",filter), ("limit","25")]).studioCursor(cursor) }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Kommentare").font(.largeTitle.bold())
                Spacer()
                if !cursor.isEmpty { Button("Zur ersten Seite") { cursor = "" } }
            }.padding([.horizontal,.top], 20)
            Picker("Anzeigen", selection: $filter) {
                Text("Alle").tag("all")
                Text("Unbeantwortet").tag("open")
                Text("Ausgeblendet").tag("hidden")
                Text("Sperren").tag("bans")
            }.pickerStyle(.segmented).labelsHidden().padding(.horizontal, 20).onChange(of: filter) { cursor = "" }
            if filter == "bans" { CommunityDesk(initialView: "gesperrt") }
            else {
                MemberList(path) { _, rows, reload in
                    Records(rows, empty: "Keine Kommentare") { row in
                        ModeratedComment(comment: row["comment"], post: row["post"],
                            handle: creator.value?["handle"].string ?? "", reload: reload).id(row["comment"].id)
                    }
                }
            }
        }.task { await creator.fetch("/creators/me", session.api) }
    }
}

private struct ModeratedComment: View {
    let comment: Record
    let post: Record
    let handle: String
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var responding = false
    @State private var ban: StudioAction?
    @State private var thread = Discussion()
    private var author: Record { comment["author"] }
    private var hidden: Bool { comment["hidden"].bool }
    private var pinned: Bool { comment["pinned"].bool }
    private var path: String { "/comments/" + comment.id.segment }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Picture(photo: try? author["avatar"].decode(Photo.self), initials: author.name.nonempty ?? "?")
                .frame(width: 38, height: 38).clipShape(Circle())
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(author.name).font(.headline)
                    Text(comment["created_at"].date).font(.caption).foregroundStyle(.secondary)
                    if pinned { Label("Angeheftet", systemImage: "pin.fill").font(.caption) }
                    if hidden { Label("Ausgeblendet", systemImage: "eye.slash").font(.caption) }
                    Spacer()
                    controls
                }
                if !handle.isEmpty && !post["slug"].string.isEmpty {
                    NavigationLink {
                        ArticleView(handle: handle, slug: post["slug"].string, focusComments: true)
                    } label: { Label(post.name.nonempty ?? "—", systemImage: "doc.text") }.buttonStyle(.link)
                } else { Text(post.name).foregroundStyle(.secondary) }
                if let name = comment["reply_to"].name.nonempty { Text("@" + name).foregroundStyle(.secondary) }
                if !comment["body"].string.isEmpty { Text(comment["body"].string).textSelection(.enabled) }
                Records(comment["media"].array) { NativeMedia(item: $0) }
                HStack {
                    Menu {
                        ForEach(["❤️","👍","😂","😮","😢","🔥","👏","🎉","🙏"], id: \.self) { emoji in
                            Button(emoji) { Task { await thread.toggle(emoji, on: comment, api: session.api); await reload() } }
                        }
                    } label: { Image(systemName: "face.smiling") }.fixedSize()
                    ForEach(comment["reactions"].array, id: \.rawEmoji) { reaction in
                        Button(reaction.rawEmoji + " " + String(reaction["count"].number)) {
                            Task { await thread.toggle(reaction.rawEmoji, on: comment, api: session.api); await reload() }
                        }.tint(reaction["mine"].bool ? Color.ovateo : Color.secondary)
                    }
                    Spacer()
                    if !hidden && post["comments_enabled"].bool {
                        Button("Antworten") { responding = true }.buttonStyle(.borderedProminent)
                    }
                }
            }
        }.padding(.vertical, 10).buttonStyle(.borderless).problem($thread.issue)
        .sheet(item: $ban) { action in StudioEditor(action) { _ in Task { await reload() } } }
        .sheet(isPresented: $responding) {
            VStack(alignment: .leading) {
                HStack {
                    Text(post.name).font(.title2.bold())
                    Spacer()
                    Button("Schliessen") { responding = false }.disabled(thread.sending)
                }.padding()
                if let error = thread.loadError { Retry(error: error) { await prepare() } }
                else if thread.loading { ProgressView() }
                else if thread.canWrite { CommentComposer(thread: thread) }
                else if thread.loaded { Text("Kein Zugriff").padding() }
            }.frame(width: 530).padding().task { await prepare() }
            .interactiveDismissDisabled(thread.sending)
            .onChange(of: thread.scrollTo) { _, id in
                if id != nil { responding = false; Task { await reload() } }
            }
            .onChange(of: thread.reply?.id) { _, id in if id == nil && !thread.sending { responding = false } }
        }
    }
    private func prepare() async {
        await thread.load(post.id, count: nil, api: session.api)
        thread.reply = comment
    }
    private func change(_ payload: [String:Any]) async throws {
        _ = try await session.api.record(path, .patch, payload)
        await reload()
    }
    private var controls: some View {
        Menu {
            ActionButton(hidden ? "Einblenden" : "Ausblenden") { try await change(["hidden": !hidden]) }
            if !comment["parent_id"].exists && !hidden {
                ActionButton(pinned ? "Loslösen" : "Anheften") { try await change(["pinned": !pinned]) }
            }
            ActionButton(post["comments_enabled"].bool ? "Kommentare deaktivieren" : "Kommentare aktivieren") {
                _ = try await session.api.record("/posts/" + post.id.segment + "/comments", .patch, ["enabled": !post["comments_enabled"].bool])
                await reload()
            }
            if !handle.isEmpty && !author["is_creator"].bool && !author.text("id","user_id").isEmpty {
                Button("Sperre hinzufügen") {
                    ban = StudioAction(title: "Sperre hinzufügen", operation: "post /creators/:id/moderation/bans",
                        path: "/creators/" + handle.segment + "/moderation/bans",
                        seed: Record(["user_id": author.text("id","user_id")]), message: "Diese Person in der Community sperren?")
                }
            }
            Divider()
            ActionButton("Löschen", confirm: "Diesen Kommentar löschen?", destructive: true) {
                _ = try await session.api.record(path, .delete)
                await reload()
            }
        } label: { Image(systemName: "ellipsis.circle").accessibilityLabel("Weitere Aktionen") }.fixedSize()
    }
}

private extension Record {
    var rawEmoji: String { self["emoji"].string }
}

#if os(iOS)
import SwiftUI

struct ClubEntryActions: View {
    let handle: String
    let entry: Record
    let comment: Bool
    let access: ClubAccess
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var report = false
    @State private var moderation = false
    private var key: String { comment ? "comment_id" : "thread_id" }
    private var words: ClubWords { ClubWords(session.member?.locale) }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if entry["mine"].bool {
                ActionButton("Löschen", system: "trash", confirm: "Diesen Eintrag dauerhaft löschen?", destructive: true) {
                    let path = comment ? "/forum-comments/" : "/threads/"
                    _ = try await session.api.record(path + entry.id.segment, .delete)
                    await changed()
                }
            } else {
                if access.signedIn {
                    Button { report = true } label: { Label(words.report, systemImage: "flag") }
                        .sheet(isPresented: $report) {
                            ClubReport(key: key, id: entry.id)
                        }
                }
                if access.canModerate(entry["author"]) {
                    Button { moderation = true } label: { Label(words.moderation, systemImage: "shield") }
                        .sheet(isPresented: $moderation) {
                            ClubDecision(handle: handle, item: entry, comment: comment, allowApproval: false, changed: changed)
                        }
                }
            }
        }.frame(minHeight: 44)
    }
}

private struct ClubReport: View {
    let key: String
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    private var words: ClubWords { ClubWords(session.member?.locale) }
    var body: some View {
        NavigationStack {
            Form {
                Section("An die Club-Moderation") {
                    TextField("Grund", text: $reason, axis: .vertical).lineLimit(2...8)
                    ActionButton(words.send, system: "flag") {
                        _ = try await session.api.record("/community-reports", .post, [key: id, "reason": reason.clubTrimmed])
                        dismiss()
                    }.disabled(reason.clubTrimmed.isEmpty || reason.utf16.count > 500)
                }
                NavigationLink("An Ovateo melden") {
                    ReportView(type: key == "thread_id" ? "forum_thread" : "forum_comment", id: id)
                }
            }
            .navigationTitle(words.report)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(words.cancel) { dismiss() } } }
        }
    }
}

struct ClubModeration: View {
    let handle: String
    let viewer: Record
    @Environment(Session.self) private var session
    @State private var status = "pending"
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var base: String { "/creators/" + handle.segment + "/moderation" }
    var body: some View {
        MemberList(base + "/queue?status=" + status) { _, rows, update in
            Section {
                Picker("Status", selection: $status) {
                    Text("Ausstehend").tag("pending")
                    Text("Gemeldet").tag("reported")
                    Text("Entfernt").tag("removed")
                }.pickerStyle(.segmented)
                NavigationLink("Aktive Sperren") { ClubBans(base: base) }
            } footer: {
                Text("Alle Foren und Chats dieses Creators")
            }
            Records(rows, empty: "Keine Einträge") { item in
                ClubQueueRow(handle: handle, viewer: viewer, entry: item, changed: update)
            }
        }.navigationTitle(words.moderation)
    }
}

private struct ClubBans: View {
    let base: String
    @Environment(Session.self) private var session
    var body: some View {
        MemberList(base + "/bans") { _, entries, update in
            Records(entries, empty: "Keine aktiven Sperren") { ban in
                MemberRow(title: ban.name, subtitle: ban["reason"].string,
                          detail: ban["ends_at"].date.nonempty ?? "Unbefristet",
                          icon: ban["kind"].string == "mute" ? "speaker.slash" : "hand.raised")
                ActionButton("Aufheben", confirm: "Die Sperre aufheben?") {
                    _ = try await session.api.record(base + "/bans/" + ban.id.segment, .delete)
                    await update()
                }
            }
        }.navigationTitle("Aktive Sperren")
    }
}

private struct ClubQueueRow: View {
    let handle: String
    let viewer: Record
    let entry: Record
    let changed: () async -> Void
    @State private var decision = false
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ClubByline(entry: entry)
            Text(entry["forum"].name + " · " + entry["thread"].name).font(.headline)
            if let excerpt = entry["excerpt"].string.nonempty { Text(excerpt) }
            if let reason = entry["status_reason"].string.nonempty { Text(reason).foregroundStyle(.secondary) }
            ForEach(Array(entry["reports"].array.enumerated()), id: \.offset) { _, report in
                Label(report["reason"].string.nonempty ?? "Gemeldet", systemImage: "flag")
            }
            if entry["path"].string.contains("/forum/") {
                NavigationLink("Thema ansehen") {
                    ForumView(handle: handle, path: ["forum", entry["forum"]["slug"].string, entry["thread"]["slug"].string])
                }
            }
            if viewer["role"].string == "creator" || entry["author"]["role"].string == "member" {
                Button("Entscheiden") { decision = true }.buttonStyle(.bordered)
                    .sheet(isPresented: $decision) {
                        ClubDecision(handle: handle, item: entry, comment: entry["type"].string == "comment",
                                     allowApproval: true, changed: changed)
                    }
            }
        }.buttonStyle(.borderless)
    }
}

private struct ClubDecision: View {
    let handle: String
    let item: Record
    let comment: Bool
    let allowApproval: Bool
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var days = 7
    private var base: String { "/creators/" + handle.segment + "/moderation" }
    private var validReason: Bool { !reason.clubTrimmed.isEmpty && reason.utf16.count <= 500 }

    var body: some View {
        NavigationStack {
            Form {
                ClubByline(entry: item)
                Section("Eintrag") {
                    if allowApproval {
                        ActionButton("Freigeben", system: "checkmark", confirm: "Eintrag freigeben und offene Meldungen erledigen?") {
                            try await decide("approve")
                        }.disabled(reason.utf16.count > 500)
                    }
                    TextField("Begründung", text: $reason, axis: .vertical).lineLimit(2...8)
                    if item["status"].string != "removed" {
                        ActionButton("Entfernen", system: "trash", confirm: "Diesen Eintrag entfernen?", destructive: true) {
                            try await decide("remove")
                        }.disabled(!validReason)
                    }
                }
                if item["author"]["role"].string != "creator", item["author"]["user_id"].string != session.member?.id {
                    Section("Person in der Community") {
                        Stepper("Dauer in Tagen · \(days)", value: $days, in: 1...3650)
                        penalty("mute", "Stummschalten")
                        penalty("ban", "Sperren")
                    }
                }
            }
            .navigationTitle("Moderation")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } } }
        }
    }

    private func decide(_ action: String) async throws {
        let key = comment ? "comment_ids" : "thread_ids"
        var body: [String: Any] = ["action": action, key: [item.id]]
        if validReason { body["reason"] = reason.clubTrimmed }
        _ = try await session.api.record(base + "/decisions", .post, body)
        dismiss()
        await changed()
    }
    private func penalty(_ kind: String, _ label: String) -> some View {
        ActionButton(label, confirm: "\(label) für \(days) Tage?", destructive: true) {
            _ = try await session.api.record(base + "/bans", .post, [
                "user_id": item["author"]["user_id"].string, "kind": kind, "reason": reason.clubTrimmed, "days": days
            ])
            dismiss()
            await changed()
        }.disabled(!validReason)
    }
}
#endif

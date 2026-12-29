import SwiftUI

struct DeliveryView: View {
    let id: String
    #if os(macOS)
    @Environment(Session.self) private var session
    #endif
    var body: some View {
        MemberList("/products/" + id.segment + "/delivery") { data, _, reload in
            #if os(macOS)
            if let handle = data["creator"]["handle"].string.nonempty {
                Button("Profil öffnen") { session.open("/c/" + handle.segment, data["creator"].name) }
            }
            if data["kind"].string == "license_key", data["license_keys"].array.isEmpty {
                Label("Lizenzschlüssel noch nicht verfügbar", systemImage: "clock")
                Button("Aktualisieren") { Task { await reload() } }
            }
            #endif
            MemberRow(title: data.name, subtitle: data["creator"].name)
            if let text = data["description"].string.nonempty { Text(text) }
            Section("Dateien") { Records(data["files"].array) { NativeMedia(item: $0) } }
            if !data["license_keys"].array.isEmpty {
                Section("Lizenzschlüssel") {
                    #if os(macOS)
                    Records(data["license_keys"].array) { MacLicenseKey(value: $0.string) }
                    #else
                    Records(data["license_keys"].array) { Text($0.string).textSelection(.enabled).font(.body.monospaced()).privacySensitive() }
                    #endif
                }
            }
        }
    }
}

struct PodcastsView: View {
    @Environment(Session.self) private var session
    var body: some View {
        MemberList("/library/podcasts") { _, rows, reload in
            Records(rows, empty: "Noch keine Podcasts") { item in
                let route = "/library/podcasts/" + item["creator"].id.segment
                Section(item["creator"].name) {
                    Label("\(item["episodes"].number) Episoden", systemImage: "headphones")
                    #if os(macOS)
                    if let last = item["last_opened_at"].date.nonempty {
                        LabeledContent("Zuletzt geöffnet", value: last)
                    }
                    #endif
                    if let url = item.mediaURL {
                        #if os(macOS)
                        MacPodcastLink(url: url).id(url)
                        #else
                        ShareLink(item: url) { Label("Persönlichen Feed teilen", systemImage: "square.and.arrow.up") }
                        #endif
                        Text("Dieser Link gibt Zugriff auf deinen privaten Podcast. Verwende ihn nur in deiner eigenen Podcast-App.").font(.caption)
                        ActionButton("Link erneuern", confirm: "Der bisherige Feed-Link wird ungültig. Fortfahren?") {
                            _ = try await session.api.record(route + "/reset", .post); await reload()
                        }
                    } else {
                        ActionButton("Persönlichen Feed erstellen") {
                            _ = try await session.api.record(route, .put); await reload()
                        }
                    }
                }
            }
        }.navigationTitle("Podcasts")
    }
}

#if !os(macOS)
struct CourseReader: View {
    let id: String
    @Environment(Session.self) private var session
    @State private var holder = ""
    private var path: String { "/library/courses/" + id.segment }
    var body: some View {
        MemberList(path) { course, _, reload in
            Section {
                MemberRow(title: course.name, subtitle: course["description"].string)
                let total = course["lesson_count"].number
                let done = course["completed_count"].number
                ProgressView(value: Double(done), total: Double(max(total, 1))) { Text("\(done) von \(total) Lektionen") }
            }
            Records(course["modules"].array) { module in
                Section(module.name) {
                    Records(module["lessons"].array) { item in
                        NavigationLink {
                            LessonView(path: path + "/lessons/" + item.id.segment, changed: reload)
                                .navigationTitle(item.name)
                        } label: {
                            Label(item.name, systemImage: item["completed"].bool ? "checkmark.circle.fill" : "circle")
                        }
                    }
                }
            }
            if course["certificate_enabled"].bool {
                Section("Zertifikat") {
                    if course["certificate"].exists {
                        FileButton(path: path + "/certificate", title: "Zertifikat.pdf")
                    } else if course["completed_count"].number == course["lesson_count"].number {
                        TextField("Name auf dem Zertifikat", text: $holder)
                        ActionButton("Zertifikat ausstellen", confirm: "Zertifikat für \(holder) ausstellen?") {
                            _ = try await session.api.record(path + "/certificate", .post, ["holder_name": holder])
                            await reload()
                        }.disabled(holder.isEmpty)
                    } else { Text("Schliesse zuerst alle Lektionen ab.") }
                }
            }
        }
    }
}

private struct LessonView: View {
    let path: String
    let changed: () async -> Void
    @Environment(Session.self) private var session
    @State private var choices = [Int: Set<Int>]()
    @State private var result: Record?
    var body: some View {
        MemberList(path) { item, _, reload in
            Section {
                if item["media"].exists { NativeMedia(item: item["media"]) }
                ContentBlocks(data: item)
            }
            if item["quiz"].exists {
                let questions = item["quiz"]["questions"].array
                ForEach(questions.indices, id: \.self) { i in
                    let q = questions[i]
                    let answers = q["answers"].array
                    Section(q["question"].string) {
                        ForEach(answers.indices, id: \.self) { j in
                            let selected = choices[i]?.contains(j) == true
                            Button {
                                if selected { choices[i]?.remove(j) }
                                else if q["multiple"].bool { choices[i, default: []].insert(j) }
                                else { choices[i] = [j] }
                            } label: { Label(answers[j].string, systemImage: selected ? "checkmark.circle.fill" : "circle") }
                        }
                    }
                }
                if let result { Text((result["passed"].bool ? "Bestanden" : "Versuche es noch einmal") + " · \(result["score"].number) %") }
                ActionButton("Antworten prüfen") {
                    result = try await session.api.record(path + "/quiz", .post, ["answers": questions.indices.map { choices[$0]?.sorted() ?? [] }])
                    await reload(); await changed()
                }.disabled(questions.indices.contains { choices[$0]?.isEmpty != false })
            } else {
                ActionButton(item["completed"].bool ? "Als offen markieren" : "Lektion abschliessen", system: "checkmark.circle") {
                    _ = try await session.api.record(path + "/progress", .put, ["completed": !item["completed"].bool])
                    await reload(); await changed()
                }
            }
        }
    }
}
#endif

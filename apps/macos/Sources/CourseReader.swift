import SwiftUI

@MainActor @Observable final class CourseStudy {
    let id: String
    var course = Record()
    var lesson = Record()
    var choice = [Int: Set<Int>]()
    var grade = Record()
    var issue: String?
    var busy = false
    var path: String { "/library/courses/" + id.segment }
    var modules: [Record] { course["modules"].array }
    var available: [Record] { modules.filter { $0["is_open"].bool }.flatMap { $0["lessons"].array } }
    var current: Int? { available.firstIndex { $0.id == lesson.id } }
    var next: Record? { available.first { $0.id == course["next_lesson_id"].string } }
    var finished: Bool {
        course["lesson_count"].number > 0 && course["completed_count"].number == course["lesson_count"].number
    }
    var answers: [[Int]] { lesson["quiz"]["questions"].array.indices.map { choice[$0]?.sorted() ?? [] } }
    var media: Record {
        guard lesson["media"].exists else { return Record() }
        var data = lesson["media"].object
        data["progress_ms"] = max(0, lesson["position_ms"].number)
        data["title"] = lesson.name
        return Record(data)
    }
    init(_ id: String) { self.id = id }
    static func lessonID(_ url: URL) -> String? {
        guard Routes.primary(url), let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return nil
        }
        let links = (parts.queryItems ?? []).filter { $0.name == "lektion" }
        guard links.count == 1, let key = links.first?.value, UUID(uuidString: key) != nil else { return nil }
        return key.lowercased()
    }
    static func share(_ id: String, _ lesson: String) -> URL? {
        guard UUID(uuidString: id) != nil, UUID(uuidString: lesson) != nil else { return nil }
        return Routes.url(Routes.query("/bibliothek/kurs/" + id.segment, [("lektion", lesson)]))
    }
    func refresh(_ api: API) async throws {
        let updated = try await api.record(path)
        guard updated.id == id else { throw APIError.unexpected }
        try Task.checkCancellation()
        course = updated
        if lesson.exists && current == nil { close() }
    }
    func close() {
        lesson = Record()
        choice = [:]
        grade = Record()
    }
    func read(_ key: String, api: API) async throws {
        guard !key.isEmpty, available.contains(where: { $0.id == key }) else {
            throw EditFailure("Diese Lektion ist noch nicht freigegeben oder wurde entfernt.")
        }
        let route = path + "/lessons/" + key.segment
        let row = try await api.record(route)
        try Task.checkCancellation()
        guard row.id == key else { throw APIError.unexpected }
        close()
        lesson = row
        let updated = try await api.record(route + "/progress", .put, [:])
        guard updated.id == id else { throw APIError.unexpected }
        course = updated
        if current == nil { close() }
    }
    func complete(api: API) async throws {
        guard current != nil, lesson["kind"].string != "quiz" else { throw APIError.rejected }
        let mark = !lesson["completed"].bool
        let updated = try await api.record(
            path + "/lessons/" + lesson.id.segment + "/progress", .put, ["completed": mark])
        guard updated.id == id else { throw APIError.unexpected }
        course = updated
        if let current {
            var data = lesson.object
            data["completed"] = available[current]["completed"].bool
            lesson = Record(data)
        } else {
            close()
        }
    }
    func select(_ value: Int, question: Int) {
        let questions = lesson["quiz"]["questions"].array
        guard !grade.exists, questions.indices.contains(question),
            questions[question]["answers"].array.indices.contains(value)
        else { return }
        if choice[question]?.contains(value) == true {
            choice[question]?.remove(value)
        } else if questions[question]["multiple"].bool {
            choice[question, default: []].insert(value)
        } else {
            choice[question] = [value]
        }
    }
    func submit(_ api: API) async throws {
        let values = answers
        guard !grade.exists, current != nil, !values.isEmpty, !values.contains(where: { $0.isEmpty }) else {
            throw APIError.rejected
        }
        let result = try await api.record(path + "/lessons/" + lesson.id.segment + "/quiz", .post, ["answers": values])
        guard result["correct"].array.count == values.count, result["passed"].exists, result["score"].exists else {
            throw APIError.unexpected
        }
        grade = result
        var data = lesson.object
        data["quiz_attempts"] = lesson["quiz_attempts"].number + 1
        data["quiz_score"] = max(lesson["quiz_score"].number, result["score"].number)
        data["completed"] = lesson["completed"].bool || result["passed"].bool
        lesson = Record(data)
        try await refresh(api)
    }
    func issueCertificate(_ name: String, api: API) async throws {
        guard finished, course["certificate_enabled"].bool, !course["certificate"].exists,
            (1...80).contains(name.trimmedMarketText.utf16.count)
        else { throw APIError.rejected }
        let value = try await api.record(path + "/certificate", .post, ["holder_name": name.trimmedMarketText])
        guard !value["holder_name"].string.isEmpty else { throw APIError.unexpected }
        var data = course.object
        data["certificate"] = value.raw
        course = Record(data)
    }
}

struct CourseReader: View {
    @Environment(Session.self) private var session
    @State private var study: CourseStudy
    @State private var holder = ""
    @State private var confirm = false
    let initial: String?
    init(id: String, initial: String? = nil) {
        self.initial = initial
        _study = State(initialValue: CourseStudy(id))
    }
    var body: some View {
        Group {
            if study.course.exists {
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        header
                        if let issue = study.issue { Retry(error: issue) { await load(nil) } }
                        if study.lesson.exists { detail.id(study.lesson.id) } else { overview }
                        if study.finished || study.course["certificate"].exists { certificate }
                    }.padding(24).frame(maxWidth: 850, alignment: .leading).frame(maxWidth: .infinity)
                }.id(study.lesson.id)
            } else if let issue = study.issue {
                Retry(error: issue) { await load(initial) }
            } else {
                ProgressView()
            }
        }.navigationTitle(study.course.name.nonempty ?? "Kurs").disabled(study.busy)
            .overlay(alignment: .topTrailing) { if study.busy { ProgressView().controlSize(.small).padding() } }
            .task { if !study.course.exists { await load(initial) } }
    }
    private var header: some View {
        let course = study.course
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                if study.lesson.exists {
                    Button("Kursübersicht", systemImage: "list.bullet") {
                        study.close()
                        study.issue = nil
                    }
                } else {
                    Text(course["creator"].name).foregroundStyle(.secondary)
                }
                Spacer()
                if let url = CourseStudy.share(study.id, study.lesson.id) { ShareLink(item: url).labelStyle(.iconOnly) }
                Button("Aktualisieren", systemImage: "arrow.clockwise") {
                    Task { await load(study.lesson.id.nonempty) }
                }.labelStyle(.iconOnly)
            }
            Text(course.name).font(study.lesson.exists ? .headline : .largeTitle.bold()).lineLimit(3)
            let total = max(0, course["lesson_count"].number)
            let done = min(total, max(0, course["completed_count"].number))
            ProgressView(value: Double(done), total: Double(max(1, total))) {
                Text("\(done) von \(total) Lektionen").foregroundStyle(.secondary).font(.callout)
            }.tint(Color.ovateo)
        }
    }
    @ViewBuilder private var overview: some View {
        if let cover = try? study.course["cover"].decode(Photo.self) {
            Picture(photo: cover).frame(height: 210).clipShape(.rect(cornerRadius: 14))
        }
        if let description = study.course["description"].string.nonempty { Text(description).textSelection(.enabled) }
        if let next = study.next {
            Button {
                open(next.id)
            } label: {
                Label("Fortsetzen · " + next.name, systemImage: "play.fill")
            }.buttonStyle(.borderedProminent).controlSize(.large)
        }
        ForEach(study.modules, id: \.id) { module in
            VStack(alignment: .leading, spacing: 11) {
                let locked = !module["is_open"].bool
                Text(module.name).font(.title3.bold())
                if locked {
                    Label(
                        module["opens_at"].string.apiDate.map {
                            EditorialMonth.stamp($0, zone: session.member?.editorialZone ?? .current)
                        } ?? "Noch gesperrt", systemImage: "lock.fill"
                    ).foregroundStyle(.secondary)
                }
                ForEach(module["lessons"].array, id: \.id) { row in
                    Divider()
                    Button {
                        open(row.id)
                    } label: {
                        HStack(spacing: 12) {
                            Image(
                                systemName: row["completed"].bool
                                    ? "checkmark.circle.fill" : CourseLessonKind.symbol(row["kind"].string)
                            ).foregroundStyle(Color.ovateo)
                            Text(row.name).multilineTextAlignment(.leading)
                            Spacer()
                            if row["duration_ms"].number > 0 {
                                Text(
                                    Duration.milliseconds(row["duration_ms"].number).formatted(
                                        .time(pattern: .minuteSecond))
                                ).font(.callout.monospacedDigit()).foregroundStyle(.secondary)
                            }
                            Image(systemName: locked ? "lock" : "chevron.right").foregroundStyle(.secondary)
                        }.contentShape(Rectangle()).padding(.vertical, 4)
                    }.buttonStyle(.plain).disabled(locked)
                }
            }.padding(16).background(.quaternary.opacity(0.42), in: .rect(cornerRadius: 14))
        }
        if !study.finished && study.course["certificate_enabled"].bool {
            Label("Schliesse zuerst alle Lektionen ab.", systemImage: "rosette").foregroundStyle(.secondary)
        }
    }
    @ViewBuilder private var detail: some View {
        let lesson = study.lesson
        Text(lesson.name).font(.title.bold())
        if study.media.exists {
            if study.media["status"].string == "ready" {
                NativeMedia(item: study.media)
            } else {
                Label("Die Datei ist noch nicht verfügbar.", systemImage: "clock")
            }
        }
        ForEach(Array(lesson["blocks"].array.enumerated()), id: \.offset) { _, block in
            StyledBlock(kind: block["kind"].string, content: block["content"])
        }
        if lesson["kind"].string == "quiz" {
            StudyQuiz(study: study, send: { execute { try await study.submit(session.api) } })
        } else {
            Button(
                lesson["completed"].bool ? "Als offen markieren" : "Lektion abschliessen",
                systemImage: "checkmark.circle"
            ) {
                execute { try await study.complete(api: session.api) }
            }.buttonStyle(.borderedProminent)
        }
        Divider()
        if let index = study.current {
            HStack {
                if index > 0 {
                    Button("Vorherige Lektion", systemImage: "arrow.left") { open(study.available[index - 1].id) }
                }
                Spacer()
                if index + 1 < study.available.count {
                    Button("Nächste Lektion", systemImage: "arrow.right") { open(study.available[index + 1].id) }
                } else {
                    Button("Kursübersicht") { study.close() }
                }
            }
        }
    }
    @ViewBuilder private var certificate: some View {
        let value = study.course["certificate"]
        VStack(alignment: .leading, spacing: 10) {
            Label("Kurs abgeschlossen", systemImage: "checkmark.seal.fill").font(.title3.bold()).foregroundStyle(
                Color.ovateo)
            if value.exists {
                Text(value["holder_name"].string + " · " + value["number"].string + " · " + value["issued_at"].date)
                    .textSelection(.enabled)
                FileButton(path: study.path + "/certificate", title: "Zertifikat.pdf")
            } else if study.course["certificate_enabled"].bool {
                TextField("Name auf dem Zertifikat", text: $holder).textFieldStyle(.roundedBorder)
                Button("Zertifikat ausstellen") { confirm = true }.disabled(
                    !(1...80).contains(holder.trimmedMarketText.utf16.count)
                )
                .confirmationDialog(
                    "Zertifikat für \(holder) ausstellen?", isPresented: $confirm, titleVisibility: .visible
                ) {
                    Button("Ausstellen") { execute { try await study.issueCertificate(holder, api: session.api) } }
                    Button("Abbrechen", role: .cancel) {}
                } message: {
                    Text("Der Name lässt sich später nicht mehr ändern.")
                }
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).background(
            Color.ovateo.opacity(0.08), in: .rect(cornerRadius: 12))
    }
    private func load(_ key: String?) async {
        guard !study.busy else { return }
        study.busy = true
        defer { study.busy = false }
        study.issue = nil
        do {
            try await study.refresh(session.api)
            if let key { try await study.read(key, api: session.api) }
            if holder.isEmpty { holder = session.member?.name ?? "" }
        } catch { if !Task.isCancelled { study.issue = error.localizedDescription } }
    }
    private func open(_ key: String) { execute { try await study.read(key, api: session.api) } }
    private func execute(_ operation: @escaping @MainActor () async throws -> Void) {
        guard !study.busy else { return }
        study.busy = true
        study.issue = nil
        Task {
            defer { study.busy = false }
            do { try await operation() } catch { study.issue = error.localizedDescription }
        }
    }
}

enum CourseLessonKind {
    static let names = ["text": "Text", "video": "Video", "file": "Datei", "quiz": "Quiz"]
    static func symbol(_ kind: String) -> String {
        ["video": "play.rectangle", "file": "doc", "quiz": "checklist", "text": "text.alignleft"][kind] ?? "book"
    }
}

private struct StudyQuiz: View {
    let study: CourseStudy
    let send: () -> Void
    var body: some View {
        let quiz = study.lesson["quiz"]
        VStack(alignment: .leading, spacing: 14) {
            Text("Bestehensgrenze · \(quiz["pass_percent"].number) %").font(.headline)
            if study.lesson["quiz_attempts"].number > 0 {
                Text(
                    "Bisher bestes Ergebnis · \(study.lesson["quiz_score"].number) % · Versuche: \(study.lesson["quiz_attempts"].number)"
                ).foregroundStyle(.secondary)
            }
            ForEach(Array(quiz["questions"].array.enumerated()), id: \.offset) { index, row in
                VStack(alignment: .leading, spacing: 10) {
                    Text(row["question"].string).font(.headline)
                    if row["multiple"].bool { Text("Mehrfachauswahl").font(.caption).foregroundStyle(.secondary) }
                    ForEach(Array(row["answers"].array.enumerated()), id: \.offset) { j, answer in
                        let selected = study.choice[index]?.contains(j) == true
                        Button {
                            study.select(j, question: index)
                        } label: {
                            Label(
                                answer.string,
                                systemImage: row["multiple"].bool
                                    ? (selected ? "checkmark.square.fill" : "square")
                                    : (selected ? "largecircle.fill.circle" : "circle")
                            )
                            .foregroundStyle(selected ? Color.ovateo : .primary).frame(
                                maxWidth: .infinity, alignment: .leading
                            ).contentShape(Rectangle())
                        }.buttonStyle(.plain).disabled(study.grade.exists).accessibilityAddTraits(
                            selected ? .isSelected : [])
                    }
                    let results = study.grade["correct"].array
                    if results.indices.contains(index) {
                        if results[index].bool {
                            Label("Richtig", systemImage: "checkmark.circle").foregroundStyle(.green)
                        } else {
                            Label("Falsch", systemImage: "xmark.circle").foregroundStyle(.orange)
                        }
                    }
                }.padding(14).background(.quaternary.opacity(0.44), in: .rect(cornerRadius: 12))
            }
            if study.grade.exists {
                Text(
                    (study.grade["passed"].bool ? "Bestanden" : "Nicht bestanden") + " · "
                        + String(study.grade["score"].number) + " %"
                ).font(.title3.bold())
                Button("Noch einmal versuchen") {
                    study.grade = Record()
                    study.choice = [:]
                }
            } else {
                Button("Antworten prüfen", action: send).buttonStyle(.borderedProminent).disabled(
                    study.answers.isEmpty || study.answers.contains(where: { $0.isEmpty }))
            }
        }
    }
}

import SwiftUI
import UniformTypeIdentifiers

struct QuizDraft {
    struct Answer: Identifiable {
        let id = UUID()
        var text = ""
        var correct = false
    }
    struct Question: Identifiable {
        let id = UUID()
        var text = ""
        var answers = [Answer(), Answer()]
        func data() throws -> [String: Any] {
            guard text.marketLength(1, 300), (2...8).contains(answers.count),
                answers.contains(where: \.correct), answers.allSatisfy({ $0.text.marketLength(1, 200) })
            else {
                throw EditFailure(
                    "Jede Frage braucht 2 bis 8 Antworten. Markiere mindestens eine richtige Antwort. Fragen dürfen 300 Zeichen und Antworten 200 Zeichen lang sein."
                )
            }
            return [
                "question": text.trimmedMarketText,
                "answers": answers.map { ["text": $0.text.trimmedMarketText, "correct": $0.correct] as [String: Any] },
            ]
        }
    }
    var questions: [Question]
    var percent: Int
    init(_ row: Record = Record()) {
        percent = row.exists ? row["pass_percent"].number : 70
        questions =
            row.exists
            ? row["questions"].array.map { item in
                Question(
                    text: item["question"].string,
                    answers: item["answers"].array.map {
                        Answer(text: $0["text"].string, correct: $0["correct"].bool)
                    })
            } : [Question()]
    }
    func data() throws -> [String: Any] {
        guard (1...100).contains(percent), (1...50).contains(questions.count) else {
            throw EditFailure("Ein Quiz braucht 1 bis 50 Fragen und eine Bestehensgrenze von 1 bis 100 Prozent.")
        }
        return ["pass_percent": percent, "questions": try questions.map { try $0.data() }]
    }
}

struct LessonDraft {
    var id: String
    var title: String
    var kind: String
    var mediaID: String
    var filename: String
    var blocks: [WritingBlock]
    var quiz: QuizDraft
    init(_ lesson: Record = Record()) {
        id = lesson.id
        title = lesson.name
        kind = lesson["kind"].string.nonempty ?? "text"
        mediaID = lesson["media"].id
        filename = lesson["media"].name
        blocks = WritingBlock.read(lesson["blocks"].array, open: false)
        quiz = QuizDraft(lesson["quiz"])
    }
    func data(module: String) throws -> [String: Any] {
        guard title.marketLength(1, 120), CourseLessonKind.names[kind] != nil else {
            throw EditFailure("Der Titel darf 1 bis 120 Zeichen lang sein.")
        }
        guard blocks.count <= 500, kind != "text" || !blocks.isEmpty else {
            throw EditFailure("Gib den Lektionstext ein. Bis zu 500 Abschnitte sind möglich.")
        }
        let text = try blocks.map { block -> [String: Any] in
            guard ["heading", "paragraph", "quote", "list"].contains(block.kind), !block.text.trimmedMarketText.isEmpty
            else { throw EditFailure("Überprüfe die Textabschnitte und ihre Formatierung.") }
            return ["kind": block.kind, "content": block.content.raw]
        }
        var result: [String: Any] = ["title": title.trimmedMarketText, "blocks": text]
        if id.isEmpty {
            result["module_id"] = module
            result["kind"] = kind
        }
        if kind == "quiz" { result["quiz"] = try quiz.data() }
        if ["file", "video"].contains(kind) {
            guard !mediaID.isEmpty else { throw EditFailure("Wähle zuerst eine Datei aus.") }
            result["media_id"] = mediaID
        }
        return result
    }
}

struct LessonEditor: View {
    @Environment(Session.self) private var session
    let route: String
    let module: String
    let summary: Record
    let saved: () async -> Void
    @State private var draft = LessonDraft()
    @State private var issue: String?
    @State private var loadError: String?
    @State private var edit: WritingBlock?
    @State private var choosing = false
    @State private var uploading = false
    var ready: Bool { !summary.exists || !draft.id.isEmpty }
    var path: String { route + "/lessons" + (summary.exists ? "/" + summary.id.segment : "") }
    var body: some View {
        OfferEditor(
            title: summary.exists ? "Lektion bearbeiten" : "Lektion hinzufügen",
            enabled: ready && draft.title.marketLength(1, 120), uploading: uploading, save: save
        ) {
            if ready {
                Section {
                    TextField("Titel", text: $draft.title)
                    if !summary.exists {
                        Picker("Art der Lektion", selection: $draft.kind) {
                            ForEach(["text", "video", "file", "quiz"], id: \.self) { kind in
                                Label(
                                    LocalizedStringKey(CourseLessonKind.names[kind] ?? kind),
                                    systemImage: CourseLessonKind.symbol(kind)
                                ).tag(kind)
                            }
                        }.pickerStyle(.segmented).disabled(uploading).onChange(of: draft.kind) { _, _ in
                            draft.mediaID = ""
                            draft.filename = ""
                        }
                    }
                }
                if draft.kind == "quiz" { QuizWriter(quiz: $draft.quiz) }
                if ["file", "video"].contains(draft.kind) { media }
                writing
            } else if let loadError {
                Retry(error: loadError, action: load)
            } else {
                ProgressView()
            }
        }.task(id: path) { await load() }
            .sheet(item: $edit) { block in
                BlockWriter(block, restricted: false) { value in
                    if let index = draft.blocks.firstIndex(where: { $0.id == block.id }) {
                        draft.blocks[index] = value
                    } else {
                        draft.blocks.append(value)
                    }
                }
            }.problem($issue)
    }
    private var media: some View {
        Section {
            if !draft.filename.isEmpty { Label(draft.filename, systemImage: CourseLessonKind.symbol(draft.kind)) }
            HStack {
                Button(draft.kind == "video" ? "Video wählen" : "Datei wählen", systemImage: "folder") {
                    choosing = true
                }.disabled(uploading)
                if uploading { ProgressView("Wird hochgeladen …").controlSize(.small) }
            }
        }.fileImporter(
            isPresented: $choosing,
            allowedContentTypes: draft.kind == "video"
                ? [.movie, .video] + ["webm", "mkv", "m4v"].compactMap { UTType(filenameExtension: $0) } : [.data]
        ) { result in
            uploading = true
            Task {
                defer { uploading = false }
                do {
                    let url = try result.get()
                    draft.mediaID = try await session.api.uploadStudio(
                        url, field: "media_id", path: path, lessonKind: draft.kind)
                    draft.filename = url.lastPathComponent
                } catch { issue = error.localizedDescription }
            }
        }
    }
    private var writing: some View {
        Section("Lektionstext") {
            ForEach(draft.blocks) { block in
                HStack {
                    StyledBlock(kind: block.kind, content: block.content).frame(
                        maxWidth: .infinity, alignment: .leading)
                    OrderArrows(ids: draft.blocks.map(\.id), id: block.id) { draft.blocks.swapAt($0, $1) }
                    Button("Bearbeiten", systemImage: "pencil") { edit = block }.labelStyle(.iconOnly)
                    Button("Entfernen", systemImage: "minus.circle", role: .destructive) {
                        draft.blocks.removeAll { $0.id == block.id }
                    }.labelStyle(.iconOnly)
                }
            }
            Button("Abschnitt hinzufügen", systemImage: "plus") { edit = WritingBlock(locked: false) }.disabled(
                draft.blocks.count >= 500)
        }
    }
    private func load() async {
        guard summary.exists, !ready else { return }
        do {
            let lesson = try await session.api.record(path)
            guard lesson.id == summary.id, lesson["module_id"].string == module else { throw APIError.unexpected }
            draft = LessonDraft(lesson)
        } catch { loadError = error.localizedDescription }
    }
    private func save() async throws {
        guard ready else { throw APIError.rejected }
        _ = try await session.api.record(path, summary.exists ? .patch : .post, draft.data(module: module))
        await saved()
    }
}

private struct QuizWriter: View {
    @Binding var quiz: QuizDraft
    var body: some View {
        Section("Quiz") {
            Stepper("Bestehensgrenze · \(quiz.percent) %", value: $quiz.percent, in: 1...100)
            Text(
                "Markiere alle richtigen Antworten. Bei mehreren richtigen Antworten müssen die Teilnehmenden alle davon auswählen."
            ).foregroundStyle(.secondary)
        }
        ForEach($quiz.questions) { $question in
            let key = question.id
            Section {
                HStack {
                    TextField("Frage", text: $question.text, axis: .vertical).lineLimit(1...5)
                    OrderArrows(ids: quiz.questions.map(\.id), id: key) { quiz.questions.swapAt($0, $1) }
                    Button("Frage entfernen", systemImage: "trash", role: .destructive) {
                        quiz.questions.removeAll { $0.id == key }
                    }
                    .labelStyle(.iconOnly).disabled(quiz.questions.count == 1)
                }
                ForEach($question.answers) { $answer in
                    let answerID = answer.id
                    HStack {
                        Toggle("Richtig", isOn: $answer.correct).toggleStyle(.checkbox).labelsHidden()
                        TextField("Antwort", text: $answer.text, axis: .vertical).lineLimit(1...4)
                        Button("Antwort entfernen", systemImage: "minus.circle", role: .destructive) {
                            question.answers.removeAll { $0.id == answerID }
                        }
                        .labelStyle(.iconOnly).disabled(question.answers.count <= 2)
                    }
                }
                Button("Antwort hinzufügen", systemImage: "plus") { question.answers.append(.init()) }.disabled(
                    question.answers.count >= 8)
            }
        }
        Button("Frage hinzufügen", systemImage: "plus") { quiz.questions.append(.init()) }.disabled(
            quiz.questions.count >= 50)
    }
}

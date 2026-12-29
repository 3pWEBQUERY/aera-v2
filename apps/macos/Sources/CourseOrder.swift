import SwiftUI

struct CourseOutline: Equatable {
    struct Module: Identifiable, Equatable {
        let id: String
        var lessons: [String]
    }
    var modules: [Module]
    init(_ course: Record) {
        modules = course["modules"].array.map { Module(id: $0.id, lessons: $0["lessons"].array.map(\.id)) }
    }
    mutating func move(_ lesson: String, to target: String) {
        guard let source = modules.firstIndex(where: { $0.lessons.contains(lesson) }),
            let destination = modules.firstIndex(where: { $0.id == target }), source != destination
        else { return }
        modules[source].lessons.removeAll { $0 == lesson }
        modules[destination].lessons.append(lesson)
    }
    func data(original: CourseOutline, latest: CourseOutline) throws -> [String: Any] {
        guard original == latest else {
            throw EditFailure("Der Kurs wurde auf einem anderen Gerät geändert. Aktualisiere ihn vor dem Sortieren.")
        }
        let ids = modules.map(\.id)
        let lessons = modules.flatMap(\.lessons)
        guard Set(ids).count == ids.count, Set(lessons).count == lessons.count,
            ids.sorted() == original.modules.map(\.id).sorted(),
            lessons.sorted() == original.modules.flatMap(\.lessons).sorted()
        else { throw EditFailure("Der Kurs muss jedes Modul und jede Lektion genau einmal enthalten.") }
        return ["modules": modules.map { ["id": $0.id, "lesson_ids": $0.lessons] as [String: Any] }]
    }
}

struct CourseOrderEditor: View {
    @Environment(Session.self) private var session
    let course: Record
    let saved: (Record) -> Void
    private let names: [String: String]
    @State private var outline: CourseOutline
    init(course: Record, saved: @escaping (Record) -> Void) {
        self.course = course
        self.saved = saved
        let modules = course["modules"].array
        let rows = modules + modules.flatMap { $0["lessons"].array }
        names = Dictionary(rows.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        _outline = State(initialValue: CourseOutline(course))
    }
    var body: some View {
        OfferEditor(title: "Reihenfolge", enabled: outline != CourseOutline(course), save: save) {
            ForEach(outline.modules) { module in
                Section {
                    HStack {
                        Text(names[module.id] ?? "").font(.headline)
                        Spacer()
                        OrderArrows(ids: outline.modules.map(\.id), id: module.id) { a, b in
                            outline.modules.swapAt(a, b)
                        }
                    }
                    ForEach(module.lessons, id: \.self) { lesson in
                        HStack {
                            Text(names[lesson] ?? "")
                            Spacer()
                            if outline.modules.count > 1 {
                                Menu("Verschieben nach") {
                                    ForEach(outline.modules.filter { $0.id != module.id }) { other in
                                        Button(names[other.id] ?? "") { outline.move(lesson, to: other.id) }
                                    }
                                }.fixedSize()
                            }
                            OrderArrows(ids: module.lessons, id: lesson) { a, b in
                                guard let index = outline.modules.firstIndex(where: { $0.id == module.id }) else {
                                    return
                                }
                                outline.modules[index].lessons.swapAt(a, b)
                            }
                        }.padding(.leading)
                    }
                }
            }
        }
    }
    private func save() async throws {
        let route = "/courses/" + course.id.segment
        let latest = try await session.api.record(route)
        let payload = try outline.data(original: CourseOutline(course), latest: CourseOutline(latest))
        saved(try await session.api.record(route + "/order", .put, payload))
    }
}

struct OrderArrows<ID: Equatable>: View {
    let ids: [ID]
    let id: ID
    let swap: (Int, Int) -> Void
    var body: some View {
        if let index = ids.firstIndex(of: id) {
            HStack(spacing: 10) {
                Button("Nach oben", systemImage: "chevron.up") { swap(index, index - 1) }.disabled(index == 0)
                Button("Nach unten", systemImage: "chevron.down") { swap(index, index + 1) }.disabled(
                    index + 1 == ids.count)
            }.labelStyle(.iconOnly).buttonStyle(.borderless)
        }
    }
}

import SwiftUI

struct CourseCatalog: View {
    @State private var creating = false
    @State private var created: String?
    @State private var revision = 0
    @State private var search = ""
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Kurse").font(.title.bold())
                Spacer()
                TextField("Kurse durchsuchen", text: $search).frame(maxWidth: 220)
                Button("Neuer Kurs", systemImage: "plus") { creating = true }.buttonStyle(.borderedProminent)
            }.padding()
            MemberList("/courses") { _, rows, _ in
                let matches = rows.filter { search.isEmpty || $0.name.localizedStandardContains(search) }
                if matches.isEmpty { ContentUnavailableView("Keine Kurse", systemImage: "graduationcap") }
                ForEach(matches, id: \.id) { row in
                    NavigationLink {
                        CourseWorkshop(id: row.id)
                    } label: {
                        CourseSummary(row: row)
                    }
                }
            }.id(revision)
        }.navigationTitle("Kurse")
            .sheet(isPresented: $creating) {
                CourseSettings(course: Record()) { row in
                    revision += 1
                    created = row.id
                }
            }
            .navigationDestination(item: $created) { CourseWorkshop(id: $0) }
    }
}

private struct CourseSummary: View {
    let row: Record
    var body: some View {
        HStack(spacing: 14) {
            Group {
                if let photo = try? row["cover"].decode(Photo.self) {
                    Picture(photo: photo)
                } else {
                    Image(systemName: "graduationcap").font(.title).foregroundStyle(.secondary)
                }
            }.frame(width: 105, height: 72).background(.quaternary).clipShape(.rect(cornerRadius: 9))
            VStack(alignment: .leading, spacing: 5) {
                Text(row.name).font(.headline)
                Text(
                    "\(row["modules"].array.count) Module · \(row["modules"].array.flatMap{$0["lessons"].array}.count) Lektionen"
                )
                Text("\(row["participants"].number) Teilnehmende · \(row["completed"].number) Abschlüsse")
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Text(LocalizedStringKey(row["status"].string == "draft" ? "Entwurf" : row.status))
                .font(.callout.weight(.medium)).foregroundStyle(
                    row["status"].string == "published" ? Color.green : .secondary)
        }.padding(.vertical, 6)
    }
}

private enum CourseTool: Identifiable {
    case settings, outline
    case module(Record)
    case lesson(String, Record)
    var id: String {
        switch self {
        case .settings: return "settings"
        case .outline: return "outline"
        case .module(let module): return "module" + module.id
        case .lesson(let module, let lesson): return "lesson" + module + lesson.id
        }
    }
}

struct CourseWorkshop: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var course = Record()
    @State private var issue: String?
    @State private var tool: CourseTool?
    @State private var changing = false
    private var route: String { "/courses/" + id.segment }
    private var modules: [Record] { course["modules"].array }
    private var total: Int { modules.reduce(0) { $0 + $1["lessons"].array.count } }
    private var live: Bool { course["status"].string == "published" }
    var body: some View {
        Group {
            if course.exists {
                List {
                    if let issue { Retry(error: issue, action: reload) }
                    Section {
                        CourseSummary(row: course)
                        if !course["description"].string.isEmpty { Text(course["description"].string).lineLimit(4) }
                        controls
                        if total == 0 {
                            Text("Füge vor der Veröffentlichung mindestens eine Lektion hinzu.").foregroundStyle(
                                .secondary)
                        }
                        if course["tier_ids"].array.isEmpty && course["prices"].array.isEmpty {
                            Text(
                                "Zum Veröffentlichen braucht der Kurs eine Mitgliedsstufe oder einen Preis in der Standardwährung."
                            ).foregroundStyle(.secondary)
                        }
                    }
                    ForEach(modules, id: \.id) { module in moduleSection(module) }
                    Button("Modul hinzufügen", systemImage: "plus") { tool = .module(Record()) }.disabled(
                        modules.count >= 50)
                    if course["status"].string != "archived" {
                        ActionButton(
                            "Kurs archivieren", system: "archivebox",
                            confirm:
                                "Käufer behalten ihren Zugang. Mitglieder verlieren den Zugang über ihre Stufe. Kurs archivieren?",
                            destructive: true
                        ) {
                            try await change {
                                _ = try await session.api.record(route, .delete)
                                dismiss()
                            }
                        }
                    }
                }.disabled(changing)
            } else if let issue {
                Retry(error: issue, action: reload)
            } else {
                ProgressView()
            }
        }.navigationTitle(course.name)
            .task(id: id) { await reload() }
            .sheet(item: $tool) { target in
                switch target {
                case .settings: CourseSettings(course: course) { course = $0 }
                case .outline: CourseOrderEditor(course: course) { course = $0 }
                case .module(let module): ModuleEditor(route: route, module: module) { course = $0 }
                case .lesson(let module, let lesson):
                    LessonEditor(route: route, module: module, summary: lesson) { await reload() }
                }
            }
    }
    @ViewBuilder private var controls: some View {
        HStack {
            Button("Kurs bearbeiten", systemImage: "slider.horizontal.3") { tool = .settings }
            Button("Reihenfolge", systemImage: "arrow.up.arrow.down") { tool = .outline }.disabled(modules.isEmpty)
            Button("Aktualisieren", systemImage: "arrow.clockwise") { Task { await reload() } }.labelStyle(.iconOnly)
            Spacer()
            ActionButton(
                live ? "Als Entwurf sichern" : "Veröffentlichen", system: live ? "eye.slash" : "paperplane",
                confirm: live ? "Kurs aus dem öffentlichen Angebot nehmen?" : "Kurs jetzt veröffentlichen?"
            ) {
                try await change {
                    course = try await session.api.record(route, .patch, ["status": live ? "draft" : "published"])
                }
            }.buttonStyle(.borderedProminent).disabled(!live && total == 0)
        }.buttonStyle(.bordered)
    }
    private func moduleSection(_ module: Record) -> some View {
        Section {
            HStack {
                VStack(alignment: .leading) {
                    Text(module.name).font(.title3.bold())
                    if module["release_at"].exists {
                        Text(module["release_at"].date).foregroundStyle(.secondary)
                    } else if module["release_days"].number > 0 {
                        Text("Nach \(module["release_days"].number) Tagen").foregroundStyle(.secondary)
                    } else {
                        Text("Sofort verfügbar").foregroundStyle(.secondary)
                    }
                }
                Spacer()
                Button("Modul bearbeiten", systemImage: "pencil") { tool = .module(module) }.labelStyle(.iconOnly)
                ActionButton(
                    "Modul löschen", system: "trash",
                    confirm: "Modul mit allen Lektionen und Lernfortschritten löschen?", destructive: true
                ) {
                    try await change {
                        course = try await session.api.record(route + "/modules/" + module.id.segment, .delete)
                    }
                }.labelStyle(.iconOnly)
            }.buttonStyle(.borderless)
            ForEach(module["lessons"].array, id: \.id) { lesson in
                HStack {
                    Button {
                        tool = .lesson(module.id, lesson)
                    } label: {
                        Label(lesson.name, systemImage: CourseLessonKind.symbol(lesson["kind"].string))
                            .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }
                    if let status = lesson["media_status"].string.nonempty, status != "ready" {
                        Text(Record(["status": status]).status).foregroundStyle(.secondary)
                    }
                    ActionButton(
                        "Lektion löschen", system: "trash", confirm: "Diese Lektion mit ihrem Lernfortschritt löschen?",
                        destructive: true
                    ) {
                        try await change {
                            course = try await session.api.record(route + "/lessons/" + lesson.id.segment, .delete)
                        }
                    }.labelStyle(.iconOnly)
                }.buttonStyle(.borderless).padding(.leading, 12)
            }
            Button("Lektion hinzufügen", systemImage: "plus") { tool = .lesson(module.id, Record()) }.disabled(
                total >= 300)
        }
    }
    private func change(_ action: () async throws -> Void) async throws {
        guard !changing else { return }
        changing = true
        defer { changing = false }
        try await action()
    }
    private func reload() async {
        do {
            try await change {
                let row = try await session.api.record(route)
                guard row.id == id else { throw APIError.unexpected }
                course = row
                issue = nil
            }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct CourseSettings: View {
    @Environment(Session.self) private var session
    let course: Record
    let saved: (Record) -> Void
    @State private var name: String
    @State private var summary: String
    @State private var certificate: Bool
    @State private var cover: String
    @State private var access: OfferAccess
    @State private var currency = "CHF"
    @State private var uploading = false
    init(course: Record, saved: @escaping (Record) -> Void) {
        self.course = course
        self.saved = saved
        _name = State(initialValue: course.name)
        _summary = State(initialValue: course["description"].string)
        _certificate = State(initialValue: course["certificate"].bool)
        _cover = State(initialValue: course["cover"]["media_id"].string)
        _access = State(initialValue: OfferAccess(course))
    }
    var body: some View {
        OfferEditor(
            title: course.exists ? "Kurs bearbeiten" : "Neuer Kurs",
            enabled: name.marketLength(1, 80) && summary.marketLength(0, 4000), uploading: uploading, save: save
        ) {
            Section {
                TextField("Kursname", text: $name)
                TextField("Beschreibung", text: $summary, axis: .vertical).lineLimit(3...9)
                Toggle("Zertifikat nach Abschluss", isOn: $certificate)
            }
            OfferCover(id: $cover, uploading: $uploading, route: "/courses")
            OfferPrices(prices: $access.prices, currency: currency)
            OfferTierChoices(selected: $access.tiers)
        }.task {
            if let value = try? await session.api.record("/creators/me")["default_currency"].string.nonempty {
                currency = value
            }
        }
    }
    private func save() async throws {
        var values = try access.changes()
        if name != course.name { values["name"] = name.trimmedMarketText }
        if summary != course["description"].string {
            values["description"] = summary.trimmedMarketText.nonempty as Any? ?? NSNull()
        }
        if certificate != course["certificate"].bool { values["certificate"] = certificate }
        if cover != course["cover"]["media_id"].string { values["cover_media_id"] = cover.nonempty as Any? ?? NSNull() }
        if !course.exists { values["status"] = "draft" }
        guard !values.isEmpty else { return }
        let updated = try await session.api.record(
            course.exists ? "/courses/" + course.id.segment : "/courses", course.exists ? .patch : .post, values)
        guard !updated.id.isEmpty else { throw APIError.unexpected }
        saved(updated)
    }
}

struct TimedModule {
    enum Schedule { case now, relative, fixed }
    var title: String
    var schedule: Schedule
    var days: Int
    var date: Date
    init(_ row: Record) {
        title = row.name
        schedule = row["release_at"].exists ? .fixed : row["release_days"].exists ? .relative : .now
        days = max(1, row["release_days"].number)
        date = row["release_at"].string.apiDate ?? .now
    }
    func data() throws -> [String: Any] {
        guard title.marketLength(1, 120), schedule != .relative || (1...365).contains(days) else {
            throw APIError.rejected
        }
        var data: [String: Any] = ["title": title.trimmedMarketText, "release_days": NSNull(), "release_at": NSNull()]
        if schedule == .relative { data["release_days"] = days }
        if schedule == .fixed { data["release_at"] = date.ISO8601Format() }
        return data
    }
}

private struct ModuleEditor: View {
    @Environment(Session.self) private var session
    let route: String
    let module: Record
    let saved: (Record) -> Void
    @State private var draft: TimedModule
    init(route: String, module: Record, saved: @escaping (Record) -> Void) {
        self.route = route
        self.module = module
        self.saved = saved
        _draft = State(initialValue: TimedModule(module))
    }
    var body: some View {
        OfferEditor(
            title: module.exists ? "Modul bearbeiten" : "Modul hinzufügen", enabled: draft.title.marketLength(1, 120),
            save: {
                let path = route + "/modules" + (module.exists ? "/" + module.id.segment : "")
                saved(try await session.api.record(path, module.exists ? .patch : .post, draft.data()))
            }
        ) {
            TextField("Titel", text: $draft.title)
            Picker("Freischaltung", selection: $draft.schedule) {
                Text("Sofort").tag(TimedModule.Schedule.now)
                Text("Nach Kursbeginn").tag(TimedModule.Schedule.relative)
                Text("Fester Termin").tag(TimedModule.Schedule.fixed)
            }.pickerStyle(.segmented)
            if draft.schedule == .relative { Stepper("Nach \(draft.days) Tagen", value: $draft.days, in: 1...365) }
            if draft.schedule == .fixed { DatePicker("Freigeben am", selection: $draft.date) }
        }
    }
}

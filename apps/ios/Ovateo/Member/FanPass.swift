import SwiftUI

struct FanPass: Decodable {
    struct Entry: Identifiable, Decodable {
        let id, title, creator, url, date: String
        let detail: String?
        let months: Int?
        var destination: URL? {
            if url.hasPrefix("/"), let internalURL = Routes.url(url), Routes.allowed(internalURL) {
                return internalURL
            }
            return Routes.memberLink(url)
        }
    }

    struct Guide: Identifiable, Decodable {
        let id, title, creator, handle, note: String
        let plannedOn, completedAt: String?
        var sponsor: String? = nil
        let done: [Int]
        let steps, revision: Int
        let changed, live: Bool
        let servings: Int?
        let ingredients: [ShoppingList.Ingredient]?
    }

    struct Streak: Identifiable, Decodable {
        let id, creator: String
        let months: Int
        let paused: Bool
    }
    let streaks: [Streak]?
    let saved: [Guide]
    let memberships, library, tickets, rewards, history: [Entry]

    var recipes: [Guide] {
        plan.filter { !$0.changed && $0.ingredients?.isEmpty == false }
    }

    var plan: [Guide] {
        saved.sorted {
            if ($0.completedAt == nil) != ($1.completedAt == nil) { return $0.completedAt == nil }
            return ($0.plannedOn ?? "~") < ($1.plannedOn ?? "~")
        }
    }
}

struct FanPassView: View {
    @Environment(Session.self) private var session
    @State private var pass: FanPass?
    @State private var problem: String?
    @State private var removing: FanPass.Guide?
    @State private var pending = false
    @State private var generation = 0

    var body: some View {
        List {
            if let problem { Retry(error: problem) { await refresh() } }
            if let pass {
                Section {
                    FanPassSummary(
                        members: pass.memberships.count, saved: pass.saved.count,
                        completed: pass.saved.filter { $0.completedAt != nil }.count
                    )
                    .listRowInsets(EdgeInsets())
                }
                let recipes = pass.recipes
                if !recipes.isEmpty {
                    Section {
                        NavigationLink {
                            ShoppingListView(recipes: recipes)
                        } label: {
                            Label("Einkaufsliste", systemImage: "basket")
                                .badge(recipes.count)
                        }
                    }
                }
                Section("Mein Plan") {
                    if pass.saved.isEmpty {
                        Text(
                            "Speichere eine Folge bei einem Creator. Hier erscheinen deine Termine und Notizen."
                        )
                        .foregroundStyle(.secondary)
                    }
                    ForEach(pass.plan) { guide in
                        NavigationLink {
                            EpisodeView(handle: guide.handle, id: guide.id)
                        } label: {
                            FanGuideRow(guide: guide)
                        }
                        .swipeActions(allowsFullSwipe: false) {
                            Button("Entfernen", systemImage: "trash", role: .destructive) {
                                removing = guide
                            }.disabled(pending)
                        }
                    }
                }
                entries("Mitgliedschaften", pass.memberships)
                entries("Termine und Tickets", pass.tickets, ticket: true)
                entries("Produkte und Kurse", pass.library)
                if let streaks = pass.streaks, !streaks.isEmpty {
                    Section("Mitgliedsdauer ohne Pausen") {
                        ForEach(streaks) { entry in
                            LabeledContent(entry.creator) {
                                let duration =
                                    entry.months == 0
                                    ? "Unter einem Monat" : entry.months == 1 ? "Ein Monat" : "\(entry.months) Monate"
                                Text(duration + (entry.paused ? " · Pausiert" : ""))
                            }
                        }
                    }
                }
                entries("Treueprämien", pass.rewards)
                entries("Abstimmungen und Wartelisten", pass.history, activity: true)
            }
        }
        .navigationTitle("Fan-Pass")
        .overlay { if pass == nil && problem == nil { ProgressView("Fan-Pass laden") } }
        .task { await refresh() }
        .refreshable { await refresh() }
        .confirmationDialog(
            "Folge mit Fortschritt, Notiz und Datum entfernen?",
            isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
            titleVisibility: .visible, presenting: removing
        ) { guide in
            Button("Aus dem Fan-Pass entfernen", role: .destructive) { Task { await remove(guide) } }
            Button("Abbrechen", role: .cancel) {}
        }
    }

    @ViewBuilder
    private func entries(
        _ title: String, _ rows: [FanPass.Entry], ticket: Bool = false, activity: Bool = false
    ) -> some View {
        if !rows.isEmpty {
            Section(title) {
                ForEach(rows) { entry in
                    let name =
                        entry.months == nil
                        ? entry.title
                        : (["post": "Exklusiver Beitrag", "product": "Produkt freigeschaltet"][
                            entry.detail ?? ""] ?? entry.title)
                    if let url = entry.destination {
                        NavigationLink {
                            MemberDetail(url: url, title: name)
                        } label: {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(entry.creator).font(.subheadline).foregroundStyle(.secondary)
                                Text(name).font(.headline)
                                if let months = entry.months { Text("\(months) Monate").font(.callout) }
                                if activity { Text(entry.detail ?? "Warteliste").font(.callout) }
                                if ticket,
                                    let date = try? Date(
                                        entry.date, strategy: .iso8601.time(includingFractionalSeconds: true))
                                {
                                    Text(date.formatted(date: .abbreviated, time: .shortened)).font(.callout)
                                }
                            }.padding(.vertical, 4)
                        }
                    }
                }
            }
        }
    }

    private func refresh() async {
        generation += 1
        let request = generation
        do {
            let response: FanPass = try await session.api.get("/me/fan-pass")
            guard generation == request, !Task.isCancelled else { return }
            pass = response
            problem = nil
        } catch {
            guard !Task.isCancelled, generation == request else { return }
            if let error = error as? APIError {
                switch error {
                case .expired, .secondFactor, .service(403, _): pass = nil
                default: break
                }
            }
            problem = error.localizedDescription
        }
    }

    private func remove(_ guide: FanPass.Guide) async {
        pending = true
        defer { pending = false }
        do {
            _ = try await session.api.record(
                "/episodes/forget", .post, ["id": guide.id, "revision": guide.revision])
            await refresh()
        } catch {
            if !Task.isCancelled { problem = "Entfernen fehlgeschlagen. Aktualisiere deinen Fan-Pass." }
        }
    }
}

private struct FanPassSummary: View {
    let members, saved, completed: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Label("Ovateo", systemImage: "wallet.bifold").font(.title2.bold())
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 22) { totals }
                VStack(alignment: .leading, spacing: 10) { totals }
            }
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .background(
            LinearGradient(
                colors: [Color(red: 0.08, green: 0.1, blue: 0.22), .indigo],
                startPoint: .topLeading, endPoint: .bottomTrailing))
    }
    private var totals: some View {
        Group {
            total("Abos", members)
            total("Gespeichert", saved)
            total("Erledigt", completed)
        }
    }
    private func total(_ label: String, _ count: Int) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text("\(count)").font(.title2.bold()).monospacedDigit()
            Text(label).font(.subheadline)
        }.fixedSize().accessibilityElement(children: .combine)
    }
}

private struct FanGuideRow: View {
    let guide: FanPass.Guide
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(guide.creator).font(.subheadline).foregroundStyle(.secondary)
            Text(guide.title).font(.headline)
            if let sponsor = guide.sponsor {
                Text("Bezahlte Partnerschaft mit " + sponsor).font(.caption.weight(.semibold))
            }
            if guide.changed {
                Text("Anleitung geändert").font(.callout)
            } else if guide.steps > 0 {
                ProgressView(value: Double(guide.done.count), total: Double(guide.steps))
                    .accessibilityLabel("Fortschritt")
            }
            if let day = guide.plannedOn {
                Label(day.split(separator: "-").reversed().joined(separator: "."), systemImage: "calendar")
                    .font(.callout)
            }
            if !guide.note.isEmpty { Text(guide.note).font(.callout).lineLimit(3).privacySensitive() }
        }.padding(.vertical, 5)
    }
}

#Preview("Fan-Pass") {
    VStack {
        FanPassSummary(members: 3, saved: 9, completed: 4)
        FanPassSummary(members: 0, saved: 0, completed: 0)
    }.padding()
}

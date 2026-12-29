import SwiftUI

struct ClubInteractions: View {
    let issue: FootballIssue
    let response: Record
    let section: String
    var detail = ""
    var fragment: String?
    let readOnly: Bool
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.locale) private var locale
    private var frames: [Record] { response["frames"].array }
    private var action: ClubFanAction {
        ClubFanAction(book: issue.book, frames: frames,
                      readOnly: readOnly || issue.retained || issue.reader["blocked"].bool || session.member == nil)
    }
    private var rounds: [Record] {
        response["rounds"].array.filter { row in
            let kind = row["rules"]["kind"].string
            return ["manager", "quiz", "scouts"].contains(kind) && (section == "community" || kind == section)
                && (detail.isEmpty || row["rules"]["players"].array.contains { $0.string == detail })
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if section == "market" || section == "board" {
                if section == "board" {
                    ClubLiveBoard(source: ClubVoteSource(book: issue.book, frame: issue.frame, readOnly: readOnly),
                                  frames: frames, rows: response["rounds"].array.filter { $0["rules"]["kind"].string == "board" },
                                  fragment: fragment, reload: reload)
                }
                ClubMarket(action: action, market: section == "market", detail: detail, entries: response["entries"].array,
                           fragment: fragment, reload: reload)
            } else {
                ForEach(rounds, id: \.id) { round in
                    if let start = frames.first(where: { $0.id == round["snapshot_id"].string }) {
                        ClubRound(action: action, row: round, start: start, reload: reload)
                            .id(round.id + round["mine"].id + round["mine"]["updated_at"].string)
                            .background(ClubAnchor(target: fragment, value: "round-" + round.id))
                        Divider()
                    }
                }
                ClubSeasonTotals(rounds: rounds, frames: frames, book: issue.book)
                if section == "manager", !response["rounds"].array.contains(where: { $0["rules"]["kind"].string == "manager" }) {
                    ClubManagerPractice(frames: frames)
                } else if section == "community" || section == "quiz" {
                    ClubTrainingQuiz(frames: frames, rounds: response["rounds"].array, book: issue.book,
                                     language: locale.language.languageCode?.identifier ?? "de")
                }
            }
        }
    }
}

struct ClubConsent: View {
    @Binding var details: ClubIdentity
    var body: some View {
        DisclosureGroup("Name und Freigaben") {
            VStack(alignment: .leading, spacing: 7) {
                TextField("Anzeigename", text: $details.name)
                Toggle("Namen öffentlich zeigen", isOn: $details.consent)
                Toggle("Zitat im Stream erlauben", isOn: $details.quoted)
                Toggle("Mitgliedschaft anzeigen", isOn: $details.badge)
                Toggle("Für die Vereinszeitung freigeben", isOn: $details.paper)
            }.padding(.vertical, 5)
        }
    }
}

private struct ClubTeamPicker: View {
    let players: [Record]
    @Binding var pick: ClubTeamPick
    @State private var query = ""
    var body: some View {
        if players.count > 15 { TextField("Spieler suchen", text: $query) }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 200), alignment: .leading)], alignment: .leading) {
            ForEach(players.filter { query.isEmpty || $0.name.localizedStandardContains(query) || pick.players.contains($0.id) }, id: \.id) { player in
                Toggle(player.name + " · " + player["position"].string + " #" + player.id,
                       isOn: Binding(get: { pick.players.contains(player.id) }, set: { pick.select(player.id, $0) }))
                    .disabled(pick.players.count == 5 && !pick.players.contains(player.id))
            }
        }
        HStack {
            Picker("Kapitän", selection: $pick.captain) {
                Text("Bitte wählen").tag("")
                ForEach(players.filter { pick.players.contains($0.id) }, id: \.id) { player in
                    Text(player.name + " #" + player.id).tag(player.id)
                }
            }
            Text("\(pick.players.count) / 5").monospacedDigit()
        }
    }
}

private struct ClubManagerPractice: View {
    let frames: [Record]
    @State private var since = ""
    @State private var team = ClubTeamPick()
    @State private var reveal = false
    var body: some View {
        let options = ClubPractice.baselines(frames)
        let start = options.first { $0.id == since } ?? options.first
        Text("Managertraining").font(.title3.bold())
        if let start, let end = frames.last {
            let players = ClubPractice.players(start: start, end: end)
            Picker("Zeitraum", selection: Binding(get: { start.id }, set: {
                since = $0
                team = ClubTeamPick()
                reveal = false
            })) {
                ForEach(options, id: \.id) { row in
                    Text("#\(row["episode"].number) · \(row["day"].string) – \(end["day"].string)").tag(row.id)
                }
            }
            if players.count >= 5 {
                Text("Tore × 5 · Vorlagen × 3 · Einsätze × 1 · Kapitän × 2").font(.callout)
                if reveal {
                    let chosen = players.filter { team.players.contains($0.id) }.sorted { $0.points > $1.points }
                    let total = chosen.reduce(0) { $0 + $1.points * ($1.id == team.captain ? 2 : 1) }
                    LabeledContent("Punkte", value: String(total)).font(.headline)
                    ForEach(chosen) { player in
                        let bonus = player.id == team.captain ? 2 : 1
                        MemberRow(title: player.player.name + (bonus == 2 ? " × 2" : ""),
                                  subtitle: "⚽ \(player.goals) · A \(player.assists) · Σ \(player.appearances)",
                                  detail: String(player.points * bonus))
                    }
                    Button("Zurück") { reveal = false }
                } else {
                    ClubTeamPicker(players: players.map(\.player), pick: $team)
                    Button("Auswerten") { reveal = true }.disabled(!team.ready)
                }
            } else { Text("Keine ausreichenden Ligadaten") }
        } else { Text("Keine ausreichenden Ligadaten") }
    }
}

private struct ClubTrainingQuiz: View {
    let frames: [Record]
    let rounds: [Record]
    let book: Record
    let language: String
    @Environment(Session.self) private var session
    @State private var episode = ""
    @State private var index = 0
    @State private var answer: Int?
    @State private var score = 0
    @State private var best = 0
    @State private var decks = [[ClubQuizQuestion]]()
    @State private var loaded = ""
    private var deckKey: String {
        let editions = frames.map(\.id).joined(separator: ",")
        let published = rounds.map { $0.id + $0["published_at"].string }.joined(separator: ",")
        return language + ":" + editions + ":" + published
    }
    private var chosen: String { episode.nonempty ?? decks.first?.first?.frame ?? "" }
    private var questions: [ClubQuizQuestion] {
        var seen = Set<String>()
        return decks.filter { chosen == "all" || $0.first?.frame == chosen }.flatMap { $0 }.filter { seen.insert($0.title).inserted }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            let quiz = questions
            if quiz.indices.contains(index) {
                let question = quiz[index]
                Text("Übungsquiz ohne Wertung").font(.title3.bold())
                if decks.count > 1 {
                    Picker("Ausgabe", selection: Binding(get: { chosen }, set: { episode = $0; reset(); best = 0 })) {
                        Text("Alle").tag("all")
                        ForEach(decks.compactMap(\.first)) { item in Text("#\(item.episode)").tag(item.frame) }
                    }
                }
                HStack {
                    Text("#\(question.episode) · \(index + 1) / \(quiz.count)")
                    Spacer()
                    Text("Punkte")
                    Text(String(score)).bold()
                    if best > 0 { Text("Bestleistung"); Text(String(best)).bold() }
                }
                ProgressView(value: Double(index + (answer == nil ? 0 : 1)), total: Double(quiz.count))
                Text(question.title).font(.headline)
                HStack {
                    ForEach(question.choices.indices, id: \.self) { option in
                        Button(question.choices[option]) { choose(option, question, quiz.count) }.disabled(answer != nil)
                    }
                    if answer == nil { Button("Lösung anzeigen") { choose(-1, question, quiz.count) } }
                }
                if let answer {
                    Label(question.choices[question.answer], systemImage: answer == question.answer ? "checkmark.circle.fill" : "info.circle")
                    HStack {
                        if let match = question.report { Button("Spielbericht") { open(question, "matches", match) } }
                        if let player = question.profile { Button("Spielerprofil") { open(question, "profiles", player) } }
                        Spacer()
                        if index + 1 == quiz.count { Button("Neu starten") { reset() } }
                        else { Button("Weiter") { index += 1; self.answer = nil } }
                    }
                }
            } else { Text("Keine Quizfragen verfügbar").foregroundStyle(.secondary) }
        }.task(id: deckKey) {
            guard loaded != deckKey else { return }
            loaded = deckKey
            decks = frames.reversed().map { ClubQuizQuestion.deck($0, rounds: rounds, language: language) }.filter { !$0.isEmpty }
            reset()
        }
    }
    private func choose(_ value: Int, _ question: ClubQuizQuestion, _ count: Int) {
        guard answer == nil else { return }
        answer = value
        if value == question.answer { score += 1 }
        if index + 1 == count { best = max(best, score) }
    }
    private func reset() { index = 0; answer = nil; score = 0 }
    private func open(_ item: ClubQuizQuestion, _ section: String, _ detail: String) {
        let stand = frames.first { $0.id == item.frame }?.text("lineage", "id") ?? item.frame
        guard let url = ClubDestination.address(book: book, section: section, stand: stand, detail: detail) else { return }
        session.present(url, book.name)
    }
}

private struct ClubRound: View {
    let action: ClubFanAction
    let row: Record
    let start: Record
    let reload: () async -> Void
    @Environment(Session.self) private var session
    @State private var pick = ClubTeamPick()
    @State private var identity = ClubIdentity()
    @State private var index = -1
    @State private var scout = ""
    @State private var text = ""
    @State private var video = ""
    @State private var sent = false
    @State private var initialized = false
    private var rules: Record { row["rules"] }
    private var kind: String { rules["kind"].string }
    private var mine: Record { row["mine"]["body"] }
    private var players: [Record] {
        let ids = Set(rules["players"].array.map(\.string))
        return start["data"]["players"].array.filter { ids.contains($0.id) }
    }
    private func name(_ id: String) -> String { players.first { $0.id == id }?.name ?? id }
    private var valid: Bool {
        guard identity.name.marketLength(0, 48) else { return false }
        switch kind {
        case "quiz": return rules["choices"].array.indices.contains(index)
        case "manager": return pick.allowed(row)
        default: return players.contains { $0.id == scout } && text.marketLength(0, 80) &&
            (video.isEmpty || (video.hasPrefix("https://") && MacAppointment.link(video) != nil && video.utf16.count <= 500))
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(rules.name).font(.title3.bold())
            if let terms = rules["terms"].string.nonempty { Text(terms) }
            LabeledContent("Frist", value: MacAppointment.time(rules["deadline"], zone: rules["zone"].string))
            if kind == "manager" {
                LabeledContent("Wechsel", value: "\(mine["used"].number) / \(rules["changes"].number)")
                LabeledContent("Kapitän", value: "× \(rules["captain"].number)")
                DisclosureGroup("Punkte") {
                    weights(rules["weights"])
                    ForEach(["GK", "D", "M", "F"], id: \.self) { pos in
                        if rules["positionWeights"][pos].exists { Text(pos).bold(); weights(rules["positionWeights"][pos]) }
                    }
                }
            }
            if mine.exists {
                if kind == "manager" { Text(mine["players"].array.map { name($0.string) + ($0.string == mine["captain"].string ? " ©" : "") }.joined(separator: " · ")) }
                else if kind == "scouts" { Text(name(mine["player"].string) + " · " + mine["text"].string) }
                else if let chosen = mine["choice"].raw as? Int, rules["choices"].array.indices.contains(chosen) {
                    Label(rules["choices"].array[chosen].string, systemImage: "checkmark")
                }
            }
            if row["result"].exists && row["published_at"].exists {
                result
            } else if action.writable, row["eligible"].bool, !mine.exists || (kind == "manager" && rules["changes"].number > 0),
                      let deadline = rules["deadline"].string.apiDate, deadline > .now {
                editor
            }
        }.onAppear {
            guard !initialized else { return }
            initialized = true
            pick = ClubTeamPick(players: mine["players"].array.map(\.string), captain: mine["captain"].string, publish: mine["publishTeam"].bool)
        }
    }
    @ViewBuilder private var editor: some View {
        if kind == "manager" {
            ClubTeamPicker(players: players, pick: $pick)
            Toggle("Team nach der Auswertung veröffentlichen", isOn: $pick.publish)
        } else if kind == "quiz" {
            Picker("Antwort", selection: $index) {
                Text("Bitte wählen").tag(-1)
                ForEach(rules["choices"].array.indices, id: \.self) { i in Text(rules["choices"].array[i].string).tag(i) }
            }.pickerStyle(.radioGroup)
        } else {
            Picker("Spieler", selection: $scout) {
                Text("Bitte wählen").tag("")
                ForEach(players, id: \.id) { player in Text(player.name + " #" + player.id).tag(player.id) }
            }
            TextField("Begründung", text: $text)
            TextField("Video", text: $video)
        }
        ClubConsent(details: $identity)
        ActionButton("Absenden", confirm: "Auswahl verbindlich absenden?") {
            guard valid, let deadline = rules["deadline"].string.apiDate, deadline > .now else { throw APIError.rejected }
            var fields = identity.fields
            if kind == "manager" { fields["players"] = pick.players; fields["captain"] = pick.captain; fields["publishTeam"] = pick.publish }
            else if kind == "quiz" { fields["choice"] = index }
            else { fields["player"] = scout; fields["text"] = text; fields["video"] = video.nonempty }
            let request = try action.entry("answer", stand: start.id, fields: fields, round: row.id)
            try await action.send(request, session: session, reload: reload)
            sent = kind != "manager"
        }.disabled(!valid || sent)
    }
    private func weights(_ weights: Record) -> some View {
        Text(["goals", "assists", "appearances", "minutes"].map { DeskText.label($0) + " × " + String(weights[$0].number) }.joined(separator: " · "))
    }
    @ViewBuilder private var result: some View {
        let result = row["result"]
        Text("Ergebnis").font(.headline)
        Text(result["outcome"].string)
        if let video = result["video"].string.nonempty.flatMap(MacAppointment.link) { Link("Video", destination: video) }
        if let video = mine["video"].string.nonempty.flatMap(MacAppointment.link) { Link("Mein Video", destination: video) }
        if let choice = result["choice"].raw as? Int, rules["choices"].array.indices.contains(choice) {
            Label(rules["choices"].array[choice].string, systemImage: "checkmark.circle")
        }
        ForEach(result["scores"].array, id: \.id) { score in
            HStack {
                ClubJump(title: name(score.id), book: action.book, section: "profiles",
                         stand: action.lineage(row["resolved_id"].string), detail: score.id)
                Spacer()
                Text(String(score["score"].number)).monospacedDigit()
            }
        }
        ForEach(row["ranking"].array, id: \.participantNumber) { participant in
            let title = "\(participant["rank"].number). " + (participant.name.nonempty ?? "Du") + " · \(participant["points"].number)"
            if participant["team"].exists {
                DisclosureGroup(title) {
                    ForEach(participant["team"]["players"].array, id: \.string) { person in
                        let score = result["scores"].array.first { $0.id == person.string }?["score"].number ?? 0
                        let factor = participant["team"]["captain"].string == person.string ? rules["captain"].number : 1
                        HStack {
                            ClubJump(title: name(person.string), book: action.book, section: "profiles",
                                     stand: start.text("lineage", "id"), detail: person.string)
                            Spacer()
                            Text("\(score) × \(factor) = \(score * factor)")
                        }
                    }
                }
            } else { Text(title) }
        }
    }
}

private extension Record {
    var participantNumber: Int { self["participant"].number }
}

private struct ClubSeasonTotals: View {
    let rounds: [Record]
    let frames: [Record]
    let book: Record
    struct Score { var name: String; var points: Int; var rounds = [Record]() }
    private var tables: [String: [Int: Score]] {
        var groups = [String: [Int: Score]]()
        for row in rounds where row["published_at"].exists && row["result"].exists {
            let kind = row["rules"]["kind"].string
            guard ["scouts", "manager"].contains(kind),
                  let start = frames.first(where: { $0.id == row["snapshot_id"].string }),
                  frames.contains(where: { $0.id == row["resolved_id"].string }) else { continue }
            let key = start["season"].string + " · " + kind.capitalized
            for person in row["ranking"].array where person["participant"].exists {
                let entry = Score(name: person.name.nonempty ?? "Du", points: 0)
                groups[key, default: [:]][person.participantNumber, default: entry].points += person["points"].number
                groups[key, default: [:]][person.participantNumber, default: entry].rounds.append(row)
            }
        }
        return groups
    }
    var body: some View {
        let groups = tables
        ForEach(groups.keys.sorted(), id: \.self) { key in
            DisclosureGroup(key) {
                let scores = (groups[key] ?? [:]).values.sorted { $0.points > $1.points }
                ForEach(scores.indices, id: \.self) { index in
                    let score = scores[index]
                    let rank = (scores.firstIndex { $0.points == score.points } ?? index) + 1
                    DisclosureGroup("\(rank). " + score.name + " · " + String(score.points)) {
                        ForEach(score.rounds, id: \.id) { row in
                            if let end = frames.first(where: { $0.id == row["resolved_id"].string }) {
                                ClubJump(title: row["rules"].name + " · #" + String(end["episode"].number),
                                         book: book, section: "community", stand: end.text("lineage", "id"),
                                         anchor: "round-" + row.id)
                            }
                        }
                    }
                }
            }
        }
    }
}

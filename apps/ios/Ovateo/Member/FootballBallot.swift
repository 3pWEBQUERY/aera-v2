import SwiftUI

/// A published outcome may appear in a later issue than the original question.
struct FootballBallot: Identifiable {
    let id, title: String
    let rules, result: Record
    let choices: [String]
    let deadline: Date
    let board, eligible, answered, closed: Bool
    let mine: Int?
    let counts: [Int]
    let book, stand: String

    init?(_ round: Record, book: Record, frame: Record, sections: Set<String>) {
        let rule = round["rules"]
        let kind = rule["kind"].string
        let final = round["published_at"].exists && round["result"].exists
        let options = rule["choices"].array.map(\.string)
        guard !round.id.isEmpty, !rule.name.isEmpty, let end = rule["deadline"].string.apiDate,
              options.count >= 2, options.allSatisfy({ !$0.isEmpty }),
              (kind == "quiz" && sections.contains("community")) || (kind == "board" && sections.contains("board")),
              round["snapshot_id"].string == frame.id || (final && round["resolved_id"].string == frame.id)
        else { return nil }
        id = round.id
        self.book = book.id
        stand = round["snapshot_id"].string
        rules = rule
        board = kind == "board"
        title = rule.name
        choices = options
        deadline = end
        eligible = round["eligible"].bool
        answered = round["mine"].exists
        mine = round["mine"]["body"]["choice"].raw as? Int
        result = final ? round["result"] : Record()
        closed = book["archived"].bool || round["published_at"].exists || round["result"].exists
        let visible = final ? result["counts"] : (board && rule["secret"].raw as? Bool == false && !closed ? round["live"] : Record())
        let totals = visible.array.compactMap { $0.raw as? Int }
        counts = totals.count == options.count ? totals : []
    }

    func payload(_ choice: Int, now: Date = Date()) -> [String: Any]? {
        guard eligible, !closed, !answered, now < deadline, choices.indices.contains(choice) else { return nil }
        return ["op": "entry", "kind": "answer", "book": book, "stand": stand,
                "round": id, "body": ["choice": choice]]
    }
}

struct FootballBallotView: View {
    let ballot: FootballBallot
    let send: ([String: Any]) async throws -> Void
    @Environment(Session.self) private var session
    @State private var selection: Int?
    @State private var confirm = false
    @State private var submitted = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        TimelineView(.explicit([Date.distantPast, ballot.deadline])) { _ in
            let open = !ballot.closed && Date() < ballot.deadline
            let answered = ballot.answered || submitted
            let canChoose = open && !answered && ballot.eligible && session.member != nil
            VStack(alignment: .leading, spacing: 12) {
                Label(ballot.board ? "Vereinsabstimmung" : "Fan-Quiz",
                      systemImage: ballot.board ? "checklist" : "questionmark.circle.fill")
                    .font(.subheadline.bold()).foregroundStyle(Color.ovateo)
                Text(ballot.title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                if let terms = ballot.rules["terms"].string.nonempty { Text(terms).font(.subheadline) }
                if ballot.board {
                    Text(boardInfo).font(.footnote).foregroundStyle(.secondary)
                }
                if open {
                    Text("Bis \(ballot.deadline.formatted(date: .abbreviated, time: .shortened))")
                        .font(.footnote.bold())
                }
                ForEach(ballot.choices.indices, id: \.self) { index in
                    let selected = (ballot.mine ?? selection) == index
                    Button {
                        selection = index
                    } label: {
                        HStack {
                            if selected || canChoose {
                                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(selected ? Color.ovateo : Color.secondary)
                            }
                            Text(ballot.choices[index]).multilineTextAlignment(.leading)
                            Spacer(minLength: 0)
                            if !ballot.counts.isEmpty {
                                Text(String(ballot.counts[index])).bold().monospacedDigit()
                            }
                        }
                        .padding(.horizontal, 12).padding(.vertical, 10).frame(minHeight: 46)
                        .background(selected ? Color.ovateo.opacity(0.15) : Color(uiColor: .tertiarySystemFill),
                                    in: .rect(cornerRadius: 12))
                    }
                    .buttonStyle(.plain).disabled(!canChoose)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
                if answered {
                    Label(ballot.board ? "Stimme abgegeben" : "Antwort abgegeben", systemImage: "checkmark")
                        .font(.subheadline.bold())
                }
                if ballot.result.exists {
                    if let index = ballot.result["choice"].raw as? Int, ballot.choices.indices.contains(index) {
                        Text(ballot.board ? "Ergebnis · \(ballot.choices[index])" : "Richtig ist „\(ballot.choices[index])“")
                            .font(.headline)
                    }
                    if let quorum = ballot.result["quorum"].raw as? Bool {
                        Text(quorum ? "Quorum erreicht" : "Quorum verfehlt").font(.subheadline)
                    }
                    if let outcome = ballot.result["outcome"].string.nonempty { Text(outcome) }
                } else if !open {
                    Text("Teilnahme beendet").font(.footnote).foregroundStyle(.secondary)
                } else if canChoose {
                    Button {
                        confirm = true
                    } label: {
                        Text(ballot.board ? "Abstimmen" : "Antwort abgeben").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent).controlSize(.large).disabled(selection == nil)
                } else if !answered {
                    Text(session.member == nil ? "Melde dich an, um teilzunehmen." : "Für diese Runde bist du nicht stimmberechtigt.")
                        .font(.footnote)
                }
            }
            .padding(18).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(uiColor: .secondarySystemBackground), in: .rect(cornerRadius: 18))
            .disabled(busy)
        }
        .onChange(of: ballot.choices) { _, _ in selection = nil; confirm = false }
        .confirmationDialog("Deine Auswahl ist endgültig.", isPresented: $confirm, titleVisibility: .visible) {
            if let selection, let payload = ballot.payload(selection) {
                Button("„\(ballot.choices[selection])“ bestätigen") {
                    guard !submitted, !busy, ballot.payload(selection) != nil else { return }
                    busy = true
                    Task {
                        defer { busy = false }
                        do { try await send(payload); submitted = true }
                        catch { self.error = error.localizedDescription }
                    }
                }
            }
            Button("Abbrechen", role: .cancel) {}
        }
        .problem($error)
    }

    private var boardInfo: String {
        let rules = ballot.rules
        let tie = ["creator": "Creator entscheidet", "reject": "Antrag abgelehnt", "repeat": "Neuwahl"]
        return [rules["members"].bool ? "Mitglieder" : "Registrierte Fans",
                rules["secret"].bool ? "Geheim" : "Offen",
                rules["binding"].bool ? "Verbindlich" : "Beratend",
                "Quorum \(rules["quorum"].number)",
                tie[rules["tie"].string].map { "Bei Gleichstand \($0)" }]
            .compactMap { $0 }.joined(separator: " · ")
    }
}

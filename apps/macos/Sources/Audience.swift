import SwiftUI

struct StudioAudience {
    static let keys = ["status", "tier_id", "min_months", "at_risk", "purchase", "product_id", "query"]
    static func path(_ endpoint: String, _ values: [String: Any]) -> String {
        Routes.query(
            endpoint,
            keys.map { key in
                let value = Record(values[key])
                return (key, key == "at_risk" ? (value.bool ? "true" : nil) : StudioField.render(value).nonempty)
            })
    }
    static func filter(_ root: StudioField) throws -> [String: Any] {
        guard let field = root.child("filter"), field.enabled else { return [:] }
        guard let values = try field.value() as? [String: Any], !values.isEmpty else {
            throw EditFailure("Wähle mindestens einen Filter oder deaktiviere ihn, um an alle zu senden.")
        }
        return values
    }
    static func isBroadcast(_ operation: String) -> Bool {
        ["post /broadcasts", "put /broadcasts/:id"].contains(operation)
    }
    static func reach(_ action: StudioAction, _ root: StudioField) throws -> String? {
        if isBroadcast(action.operation) { return path("/broadcasts/audience", try filter(root)) }
        if ["post /retention/loyalty", "put /retention/loyalty/:id"].contains(action.operation) {
            guard let months = try root.child("months")?.value() as? Int else {
                throw EditFailure("Gib die Mitgliedsdauer in Monaten ein.")
            }
            return "/retention/loyalty/reach?months=" + String(months)
        }
        return nil
    }
}

struct ReachEstimate: View {
    let action: StudioAction
    let root: StudioField
    @Environment(Session.self) private var session
    @State private var value: Record?
    @State private var last = ""
    @State private var issue: String?
    var body: some View {
        let key = Result { try StudioAudience.reach(action, root) }
        switch key {
        case .success(let route?):
            Section("Voraussichtliche Reichweite") {
                if last == route, let value {
                    if value["members"].exists {
                        LabeledContent("Treue Mitglieder", value: "\(value["members"].number)")
                    } else {
                        LabeledContent("Im Postfach", value: "\(value["count"].number)")
                        if root.child("send_as_email")?.flag == true {
                            LabeledContent("Auch per E-Mail", value: "\(value["email_count"].number)")
                        }
                    }
                } else if last == route, let issue {
                    Retry(error: issue) { await load(route) }
                } else {
                    ProgressView("Empfängerkreis wird ermittelt").controlSize(.small)
                }
            }.task(id: route) {
                do { try await Task.sleep(for: .milliseconds(350)) } catch { return }
                await load(route)
            }
        case .failure(let error):
            Label(error.localizedDescription, systemImage: "info.circle").foregroundStyle(.secondary)
        default: EmptyView()
        }
    }
    private func load(_ route: String) async {
        do {
            let row = try await session.api.record(route)
            guard !Task.isCancelled else { return }
            last = route
            value = row
            issue = nil
        } catch {
            if !Task.isCancelled {
                last = route
                value = nil
                issue = error.localizedDescription
            }
        }
    }
}

struct MemberFilterBar: View {
    @Binding var filter: Record
    @Binding var action: StudioAction?
    @Environment(Session.self) private var session
    @State private var segments = MemberResource()
    @State private var edit = false
    @State private var selection = ""
    @State private var fields = StudioAction(title: "", operation: "post /segments", path: "/segments").fields()
    @State private var issue: String?
    private var current: [String: Any] { ["filter": filter.object] }
    var body: some View {
        HStack {
            Picker("Segment", selection: $selection) {
                Text(filter.object.isEmpty ? "Alle Mitglieder" : "Eigene Auswahl").tag("")
                ForEach(segments.rows, id: \.id) { row in
                    Text(row.name + " (\(row["member_count"].number))").tag(row.id)
                }
            }.labelsHidden().frame(maxWidth: 260).onChange(of: selection) { _, id in
                if let segment = segments.rows.first(where: { $0.id == id }) { filter = segment["filter"] }
            }
            Button("Filter", systemImage: "line.3.horizontal.decrease") {
                fields = StudioAction(title: "", operation: "post /segments", path: "/segments", seed: Record(current))
                    .fields()
                edit = true
            }.popover(isPresented: $edit) {
                VStack {
                    Form {
                        if let group = fields.child("filter") {
                            ForEach(group.children) { field in StudioControl(field: field) }
                        }
                    }.formStyle(.grouped)
                    HStack {
                        Button("Abbrechen") { edit = false }
                        Spacer()
                        Button("Anwenden") {
                            do {
                                let raw = try fields.child("filter")?.value() as? [String: Any] ?? [:]
                                selection = ""
                                filter = Record(raw)
                                edit = false
                            } catch { issue = error.localizedDescription }
                        }.keyboardShortcut(.defaultAction)
                    }.padding()
                }.frame(width: 410, height: 445).problem($issue)
            }
            if !filter.object.isEmpty {
                Button("Zurücksetzen") {
                    selection = ""
                    filter = Record()
                }
                Button("Als Segment speichern") {
                    action = StudioAction(
                        title: "Segment speichern", operation: "post /segments", path: "/segments", seed: Record(current))
                }
            }
            Spacer()
            Button("Rundnachricht", systemImage: "paperplane") {
                action = StudioAction(
                    title: "Rundnachricht verfassen", operation: "post /broadcasts", path: "/broadcasts",
                    seed: Record(current), message: "Nachricht an den gewählten Empfängerkreis senden oder einplanen?")
            }
        }.padding(.horizontal).padding(.bottom, 12)
            .task { await segments.fetch("/segments?limit=50", session.api) }
        if let problem = segments.problem {
            Retry(error: problem) { await segments.fetch("/segments?limit=50", session.api) }
        }
    }
}

import SwiftUI

struct LinkGuestDetails {
    var name = ""
    var email = ""
    var phone = ""
    var message = ""
    var answers: [Int: String] = [:]

    func payload(block: Record, start: String, zone: TimeZone = .current) -> [String: Any]? {
        func clean(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
        let n = clean(name), e = clean(email), m = clean(message)
        let data = block["content"]
        guard !n.isEmpty, n.utf16.count <= 120, e.utf16.count <= 200,
              e.range(of: #"^[^\s@?&<>"]+@[^\s@?&<>"]+\.[^\s@?&<>"]+$"#, options: .regularExpression) != nil
        else { return nil }
        var result: [String: Any] = ["name": n, "email": e]
        switch block["kind"].string {
        case "booking":
            guard start.apiDate != nil, m.utf16.count <= 3000 else { return nil }
            result["start"] = start
            result["time_zone"] = zone.identifier
            result["message"] = m
        case "form":
            if !data["no_message"].bool {
                guard !m.isEmpty, m.utf16.count <= 3000 else { return nil }
                result["message"] = m
            }
            if data["ask_phone"].bool, let p = clean(phone).nonempty {
                guard p.utf16.count <= 40 else { return nil }
                result["phone"] = p
            }
            let ordered = data["items"].array.indices.map { clean(answers[$0] ?? "") }
            guard ordered.allSatisfy({ $0.utf16.count <= 500 }) else { return nil }
            result["answers"] = ordered
        default: return nil
        }
        return result
    }
}

struct LinkSlotDay: Identifiable {
    let id: Date
    let times: [String]
    static func group(_ stamps: [String], calendar: Calendar = .current) -> [Self] {
        var seen = Set<Date>()
        var days = [Date: [(Date, String)]]()
        for stamp in stamps {
            guard let date = stamp.apiDate, seen.insert(date).inserted else { continue }
            days[calendar.startOfDay(for: date), default: []].append((date, stamp))
        }
        return days.keys.sorted().map { day in
            Self(id: day, times: (days[day] ?? []).sorted { $0.0 < $1.0 }.map(\.1))
        }
    }
}

@MainActor @Observable final class LinkGuestModel {
    let block: Record
    var guest = LinkGuestDetails()
    var days: [LinkSlotDay]?
    var chosen: Date?
    var start = ""
    var issue: String?
    var sent = false
    var busy = false
    var unavailable = false
    var booking: Bool { block["kind"].string == "booking" }
    var data: Record { block["content"] }
    var base: String { "/link-blocks/" + block.id.segment }
    var payload: [String: Any]? { guest.payload(block: block, start: start) }

    init(block: Record) { self.block = block }

    func refresh(_ api: API) async {
        guard booking else { return }
        issue = nil
        start = ""
        days = nil
        do {
            let result = try await api.record(base + "/slots")
            try Task.checkCancellation()
            let values = LinkSlotDay.group(result["slots"].array.map(\.string))
            days = values
            if !values.contains(where: { $0.id == chosen }) { chosen = values.first?.id }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }

    func submit(_ api: API) async {
        guard !busy, !sent, let payload, !booking || days?.contains(where: { $0.times.contains(start) }) == true else { return }
        busy = true
        issue = nil
        defer { busy = false }
        do {
            _ = try await api.record(base + (booking ? "/bookings" : "/requests"), .post, payload)
            sent = true
        } catch APIError.service(_, "slot_taken") where booking {
            unavailable = true
            await refresh(api)
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
}

struct LinkGuestForm: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var model: LinkGuestModel
    @State private var confirm = false
    @FocusState private var editingName: Bool
    init(block: Record) { _model = State(initialValue: LinkGuestModel(block: block)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Image(systemName: model.booking ? "calendar" : "envelope").font(.title2).foregroundStyle(Color.ovateo)
                Text(model.data.name).font(.title2.bold())
                Spacer()
                Button("Schliessen", systemImage: "xmark") { dismiss() }
                    .labelStyle(.iconOnly).keyboardShortcut(.cancelAction).disabled(model.busy)
            }
            if model.sent {
                ContentUnavailableView {
                    Label(model.booking ? "Termin gebucht" : "Anfrage verschickt", systemImage: "checkmark.circle.fill")
                } description: {
                    if let d = model.start.apiDate { Text(d.formatted(date: .complete, time: .shortened)) }
                } actions: { Button("Fertig") { dismiss() }.keyboardShortcut(.defaultAction) }
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if let note = model.data["note"].string.nonempty { Text(note).foregroundStyle(.secondary) }
                        if model.booking && model.start.isEmpty { slots } else { details }
                        if let issue = model.issue { Text(issue).foregroundStyle(.red).textSelection(.enabled) }
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(4)
                }
                if !model.booking || !model.start.isEmpty {
                    Divider()
                    HStack {
                        if model.booking {
                            Button("Andere Uhrzeit") { model.start = ""; model.issue = nil }
                        }
                        Spacer()
                        if model.busy { ProgressView().controlSize(.small) }
                        Button(model.booking ? "Termin buchen" : "Anfrage senden") { confirm = true }
                            .buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
                            .disabled(model.payload == nil)
                            .confirmationDialog("Angaben an diesen Creator senden?", isPresented: $confirm, titleVisibility: .visible) {
                                Button(model.booking ? "Termin buchen" : "Anfrage senden") {
                                    Task { await model.submit(session.api) }
                                }
                                Button("Abbrechen", role: .cancel) {}
                            }
                    }.disabled(model.busy)
                }
            }
        }
        .controlSize(.large).padding(24).frame(width: 510, height: 510)
        .interactiveDismissDisabled(model.busy)
        .task {
            if model.guest.name.isEmpty { model.guest.name = session.member?.displayName ?? "" }
            if model.guest.email.isEmpty { model.guest.email = session.member?.email ?? "" }
            await model.refresh(session.api)
        }
    }

    @ViewBuilder private var slots: some View {
        if model.unavailable {
            Label("Diese Zeit ist nicht mehr frei. Wähle einen anderen Termin.", systemImage: "clock.badge.exclamationmark")
                .foregroundStyle(.orange)
        }
        if let days = model.days {
            if days.isEmpty { ContentUnavailableView("Keine freien Termine", systemImage: "calendar.badge.minus") }
            else {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(days) { day in
                            Button { model.chosen = day.id } label: {
                                VStack(spacing: 3) {
                                    Text(day.id, format: .dateTime.weekday(.abbreviated)).font(.caption)
                                    Text(day.id, format: .dateTime.day().month(.abbreviated)).font(.headline)
                                }.frame(minWidth: 70, minHeight: 46)
                                    .background(model.chosen == day.id ? Color.ovateo : Color.secondary.opacity(0.1),
                                                in: .rect(cornerRadius: 10))
                                    .foregroundStyle(model.chosen == day.id ? Color.white : Color.primary)
                            }.buttonStyle(.plain).accessibilityAddTraits(model.chosen == day.id ? .isSelected : [])
                        }
                    }.padding(3)
                }
                if let group = days.first(where: { $0.id == model.chosen }) {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 96))]) {
                        ForEach(group.times, id: \.self) { stamp in
                            if let date = stamp.apiDate {
                                Button {
                                    model.start = stamp
                                    model.unavailable = false
                                    editingName = true
                                } label: {
                                    Text(date, style: .time).monospacedDigit().frame(maxWidth: .infinity)
                                }.help(date.formatted(.dateTime.hour().minute().timeZone()))
                            }
                        }
                    }
                }
            }
        } else if model.issue == nil { ProgressView() }
        HStack {
            Label(TimeZone.current.identifier, systemImage: "globe").foregroundStyle(.secondary)
            Spacer()
            Button("Aktualisieren", systemImage: "arrow.clockwise") {
                Task { await model.refresh(session.api) }
            }.disabled(model.days == nil && model.issue == nil)
        }
    }

    private var details: some View {
        @Bindable var model = model
        return VStack(alignment: .leading, spacing: 14) {
            if let date = model.start.apiDate {
                Text(date.formatted(date: .complete, time: .shortened)).font(.headline)
                Text(TimeZone.current.identifier).foregroundStyle(.secondary)
            }
            TextField("Name", text: $model.guest.name).focused($editingName)
            TextField("E-Mail", text: $model.guest.email)
            if !model.booking {
                if model.data["ask_phone"].bool { TextField("Telefon", text: $model.guest.phone) }
                ForEach(Array(model.data["items"].array.enumerated()), id: \.offset) { i, question in
                    VStack(alignment: .leading) {
                        Text(question["question"].string).font(.headline)
                        TextField("Antwort", text: Binding(get: { model.guest.answers[i] ?? "" },
                            set: { model.guest.answers[i] = $0 }), axis: .vertical).lineLimit(2...6)
                        if (model.guest.answers[i] ?? "").utf16.count > 500 { Text("Maximal 500 Zeichen").foregroundStyle(.red) }
                    }
                }
            }
            if model.booking || !model.data["no_message"].bool {
                TextField("Nachricht", text: $model.guest.message, axis: .vertical).lineLimit(4...9)
                Text(verbatim: "\(model.guest.message.utf16.count) / 3000")
                    .font(.caption.monospacedDigit()).foregroundStyle(model.guest.message.utf16.count > 3000 ? Color.red : .secondary)
            }
        }.textFieldStyle(.roundedBorder).disabled(model.busy)
    }
}

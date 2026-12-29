import SwiftUI

struct CreatorLinks: View {
    let handle: String
    let slug: String
    var body: some View {
        #if os(macOS)
        PublicLinkDirectory(handle: handle, slug: slug)
        #else
        MemberList(Routes.query("/creators/" + handle.segment, [("page","links"), ("slug",slug)])) { data, _, _ in
            if let creator = try? data["creator"].decode(Creator.self) {
                let page = data["page"]
                let settings = page["settings"]
                Section {
                    HStack {
                        Avatar(creator: creator, size: 56)
                        Text(creator.name).font(.headline)
                        Spacer()
                        FollowButton(creator: creator)
                    }
                    if let intro = settings["intro"].string.nonempty { Text(intro) }
                    if let value = settings["redirect_url"].string.nonempty {
                        LinkContent(item: Record(["url":value]))
                    }
                }
                Records(page["sections"].array) { block in
                    let content = block["content"]
                    let kind = block["kind"].string
                    switch kind {
                    case "header", "follow": EmptyView()
                    case "socials":
                        CreatorChannels(channels: CreatorChannel.links(content["items"].array),blockID:block.id)
                            .listRowSeparator(.hidden)
                    case "posts": NavigationLink(content.name.nonempty ?? "Beiträge", value: creator)
                    case "offers":
                        if let source = Routes.url(creator.site) {
                            NavigationLink(content.name.nonempty ?? "Angebote") {
                                StoreView(handle: handle, section: "", slug: "", source: source)
                            }
                        }
                    case "form", "booking":
                        NavigationLink {
                            CreatorForm(block: block)
                        } label: {
                            MemberRow(title: content.name, subtitle: content["note"].string, icon: kind == "form" ? "envelope" : "calendar")
                        }
                    case "link":
                        if content["lock"].exists && content.mediaURL == nil {
                            LockedLink(block: block)
                        } else { LinkContent(item: content,blockID:block.id) }
                    default:
                        Section {
                            LinkContent(item: content,blockID:block.id)
                            Records(content["items"].array) { LinkContent(item: $0,blockID:block.id) }
                        }
                    }
                }
            }
        }
        #endif
    }
}

struct LinkContent: View {
    let item: Record
    var blockID = ""
    var body: some View {
        if let photo = try? item["image"].decode(Photo.self) {
            ContentPhoto(photo: photo).fullWidthMediaRow()
        }
        if let url = item.mediaURL {
            Group {
            if let market = Routes.marketLink(url.absoluteString) {
                NavigationLink(item.name.nonempty ?? "Marken-Marktplatz") { PartnershipDestination(url: market) }
            } else if Routes.allowed(url) {
                NavigationLink(item.name.nonempty ?? "In Ovateo öffnen") { MemberDetail(url: url, title: item.name) }
            } else if Routes.sponsoringPortal(url) || !Routes.belongsToOvateo(url) {
                Link(destination: url) {
                    MemberRow(title: item.name.nonempty ?? url.host ?? "Link öffnen", subtitle: item["note"].string, icon: "arrow.up.right.square")
                }
            }
            }
            #if os(macOS)
            .creatorClick(blockID)
            #endif
        } else {
            if !item.name.isEmpty { Text(item.name).font(.headline) }
            ForEach(["text", "author", "note", "answer", "code", "phone", "address", "email"], id: \.self) { key in
                if let value = item[key].string.nonempty { Text(value).textSelection(.enabled) }
            }
        }
    }
}

struct LockedLink: View {
    let block: Record
    @Environment(Session.self) private var session
    @State private var code = ""
    @State private var target: Record?
    var body: some View {
        let content = block["content"]
        let lock = content["lock"].string
        if let target {
            LinkContent(item: target)
        } else {
            Section(content.name) {
                if lock == "code" { SecureField("Zugangscode", text: $code) }
                if lock == "follow" { Text("Folge diesem Creator, um den Link zu öffnen.") }
                ActionButton(lock == "age" ? "Ich bin mindestens 18 Jahre alt" : "Link freischalten", system: "lock.open") {
                    let fields: [String:Any] = lock == "age" ? ["adult":true] : lock == "code" ? ["code":code] : [:]
                    target = try await session.api.record("/link-blocks/" + block.id.segment + "/open", .post, fields)
                    code = ""
                }.disabled(lock == "code" && code.isEmpty)
            }
        }
    }
}

private struct CreatorForm: View {
    let block: Record
    @Environment(Session.self) private var session
    @State private var name = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var text = ""
    @State private var answers: [Int:String] = [:]
    @State private var slots: [Record]?
    @State private var start = ""
    @State private var sent = false
    @State private var problem: String?
    private var content: Record { block["content"] }
    private var booking: Bool { block["kind"].string == "booking" }
    private var base: String { "/link-blocks/" + block.id.segment }
    var body: some View {
        List {
            if sent {
                Label(booking ? "Termin gebucht" : "Anfrage verschickt", systemImage: "checkmark.circle.fill")
            } else {
                if booking {
                    if let slots {
                        if slots.isEmpty { Text("Keine freien Termine") }
                        else {
                            Picker("Termin", selection: $start) {
                                Text("Bitte auswählen").tag("")
                                ForEach(slots.map(\.string), id: \.self) { Text(Record($0).date).tag($0) }
                            }
                        }
                    } else if let problem { Retry(error: problem) { await load() } }
                    else { ProgressView() }
                }
                Section("Deine Angaben") {
                    TextField("Name", text: $name).textContentType(.name)
                    TextField("E-Mail", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                    if content["ask_phone"].bool { TextField("Telefon", text: $phone).keyboardType(.phonePad) }
                    ForEach(Array(content["items"].array.enumerated()), id: \.offset) { i, q in
                        TextField(q.name, text: Binding(get: { answers[i] ?? "" }, set: { answers[i] = $0 }), axis: .vertical)
                    }
                    if !content["no_message"].bool { TextField("Nachricht", text: $text, axis: .vertical).lineLimit(3...9) }
                }
                ActionButton(booking ? "Termin buchen" : "Anfrage senden", confirm: "Angaben an diesen Creator senden?") {
                    var fields: [String:Any] = ["name":name, "email":email, "message":text]
                    if booking {
                        fields["start"] = start
                        fields["time_zone"] = TimeZone.current.identifier
                    } else {
                        fields["phone"] = phone
                        fields["answers"] = content["items"].array.indices.map { answers[$0] ?? "" }
                    }
                    _ = try await session.api.record(base + (booking ? "/bookings" : "/requests"), .post, fields)
                    sent = true
                }.disabled(name.isEmpty || !email.contains("@") || (booking && start.isEmpty))
            }
        }
        .navigationTitle(content.name)
        .task {
            if name.isEmpty { name = session.member?.displayName ?? "" }
            if email.isEmpty { email = session.member?.email ?? "" }
            if booking { await load() }
        }
    }
    private func load() async {
        do { slots = try await session.api.record(base + "/slots")["slots"].array }
        catch { problem = error.localizedDescription }
    }
}

struct LinkBooking: View {
    let token: String
    @Environment(Session.self) private var session
    @State private var booking: Record?
    @State private var problem: String?
    var body: some View {
        List {
            if let booking {
                MemberRow(title: booking.name, subtitle: booking["creator_name"].string, detail: booking["starts_at"].date, icon: "calendar")
                if booking["status"].string == "booked" {
                    ActionButton("Termin absagen", confirm: "Diesen Termin verbindlich absagen?", destructive: true) {
                        _ = try await session.api.record("/link-bookings/cancel", .post, ["token":token])
                        await load()
                    }
                } else { Text(booking["status"].string == "past" ? "Der Termin ist vorbei." : "Der Termin wurde abgesagt.") }
            } else if let problem { Retry(error: problem) { await load() } }
            else { ProgressView() }
        }.task(id: token) { await load() }
    }
    private func load() async {
        do {
            guard !token.isEmpty else { throw APIError.rejected }
            booking = try await session.api.record("/link-bookings/view", .post, ["token": token])
        } catch { problem = error.localizedDescription }
    }
}

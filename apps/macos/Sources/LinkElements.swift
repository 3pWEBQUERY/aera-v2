import Contacts
import SwiftUI
import UniformTypeIdentifiers

enum LinkElements {
    static func upcoming(_ rows: [Record], now: Date = .now) -> [Record] {
        let today = String(now.ISO8601Format().prefix(10))
        return rows.filter { $0["date"].string >= today && ($0["date"].string + "T12:00:00Z").apiDate != nil }
            .sorted { $0["date"].string < $1["date"].string }
    }
    static func countdown(_ deadline: Date, now: Date) -> [Int] {
        let remaining = max(0, Int(deadline.timeIntervalSince(now)))
        return [remaining / 86400, (remaining / 3600) % 24, (remaining / 60) % 60, remaining % 60]
    }
    static func card(_ row: Record, page: URL?) throws -> Data {
        let contact = CNMutableContact()
        contact.givenName = row.name
        if let phone = row["phone"].string.nonempty {
            contact.phoneNumbers = [CNLabeledValue(label: CNLabelWork, value: CNPhoneNumber(stringValue: phone))]
        }
        if let mail = row["email"].string.nonempty {
            contact.emailAddresses = [CNLabeledValue(label: CNLabelWork, value: mail as NSString)]
        }
        if let address = row["address"].string.nonempty {
            let location = CNMutablePostalAddress()
            location.street = address
            contact.postalAddresses = [CNLabeledValue(label: CNLabelWork, value: location)]
        }
        if let page, Routes.primary(page) {
            contact.urlAddresses = [
                CNLabeledValue(label: CNLabelURLAddressHomePage, value: page.absoluteString as NSString)
            ]
        }
        return try CNContactVCardSerialization.data(with: [contact])
    }
    static func mailto(_ address: String) -> URL? {
        let parts = address.split(separator: "@", omittingEmptySubsequences: false)
        guard parts.count == 2, !parts[0].isEmpty, parts[1].contains("."),
            !address.contains(where: { $0.isWhitespace }),
            address.rangeOfCharacter(from: CharacterSet(charactersIn: "?&#%").union(.controlCharacters)) == nil
        else { return nil }
        var link = URLComponents()
        link.scheme = "mailto"
        link.path = address
        return link.url
    }
}

struct LinkElement: View {
    let block: Record
    let page: URL?
    @State private var copied = false
    @State private var issue: String?
    private var bodyData: Record { block["content"] }
    private var kind: String { block["kind"].string }
    private var entries: [Record] { bodyData["items"].array }
    var body: some View {
        switch kind {
        case "folder":
            DisclosureGroup(bodyData.name) {
                Records(entries) { entry in LinkContent(item: entry, blockID: block.id) }
            }.font(.headline)
        case "quotes":
            Section(bodyData.name) {
                Records(entries) { item in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(item["quote"].string).font(.title3.italic()).textSelection(.enabled)
                        Text(item["author"].string).font(.headline).foregroundStyle(.secondary)
                    }.padding(.leading, 14).overlay(alignment: .leading) { Color.ovateo.frame(width: 3) }.padding(
                        .vertical, 7)
                }
            }
        case "compare":
            if entries.count == 2, let a = try? entries[0]["image"].decode(Photo.self),
                let b = try? entries[1]["image"].decode(Photo.self)
            {
                Section(bodyData.name) {
                    PhotoComparison(
                        before: a, after: b, beforeTitle: entries[0]["alt"].string.nonempty ?? "Vorher",
                        afterTitle: entries[1]["alt"].string.nonempty ?? "Nachher")
                }
            }
        case "pictures": gallery
        case "dates":
            let events = LinkElements.upcoming(entries)
            if !events.isEmpty {
                Section(bodyData.name.nonempty ?? "Termine") {
                    Records(events) { item in
                        VStack(alignment: .leading, spacing: 5) {
                            Label(ProfileDate.label(item["date"].string), systemImage: "calendar").foregroundStyle(
                                .secondary)
                            LinkContent(item: item, blockID: block.id)
                            if let place = item["place"].string.nonempty {
                                Label(place, systemImage: "mappin.and.ellipse").textSelection(.enabled)
                            }
                        }.padding(.vertical, 5)
                    }
                }
            }
        case "faq":
            let answers = entries.filter { !$0.name.isEmpty && !$0["answer"].string.isEmpty }
            if !answers.isEmpty {
                Section(bodyData.name.nonempty ?? "Häufige Fragen") {
                    Records(answers) { item in
                        DisclosureGroup(item.name) {
                            Text(item["answer"].string).textSelection(.enabled).padding(.vertical, 7)
                        }
                    }
                }
            }
        case "contact": contact
        case "code":
            VStack(alignment: .leading, spacing: 10) {
                Text(bodyData.name).font(.headline)
                if let note = bodyData["note"].string.nonempty { Text(note) }
                HStack {
                    Text(bodyData["code"].string).font(.title2.monospaced().bold()).textSelection(.enabled)
                    Spacer()
                    Button(copied ? "Kopiert" : "Code kopieren", systemImage: copied ? "checkmark" : "doc.on.doc") {
                        NSPasteboard.general.clearContents()
                        copied = NSPasteboard.general.setString(bodyData["code"].string, forType: .string)
                    }.buttonStyle(.bordered)
                }
                target
            }.padding(.vertical, 7).onChange(of: bodyData["code"].string) { copied = false }
        case "countdown":
            if let end = bodyData["at"].string.apiDate {
                VStack(alignment: .leading, spacing: 10) {
                    Text(bodyData.name).font(.headline)
                    TimelineView(.periodic(from: .now, by: 1)) { instant in
                        if instant.date >= end {
                            Text("Jetzt").font(.title2.bold()).foregroundStyle(Color.ovateo)
                        } else {
                            let units: [LocalizedStringKey] = ["Tage", "Stunden", "Minuten", "Sekunden"]
                            HStack(spacing: 12) {
                                ForEach(
                                    Array(LinkElements.countdown(end, now: instant.date).enumerated()), id: \.offset
                                ) { i, n in
                                    VStack {
                                        Text(String(format: "%02d", n)).font(.title.monospacedDigit().bold())
                                        Text(units[i]).font(.caption).foregroundStyle(.secondary)
                                    }.frame(minWidth: 60)
                                }
                            }
                        }
                    }
                    Text(end.formatted(date: .complete, time: .shortened)).foregroundStyle(.secondary)
                    target
                }.padding(.vertical, 8)
            }
        case "heading": Text(bodyData.name).font(.title2.bold())
        case "spotlight":
            VStack(alignment: .leading, spacing: 6) {
                if let label = bodyData["label"].string.nonempty {
                    Text(label).font(.caption.bold()).foregroundStyle(Color.ovateo)
                }
                LinkContent(item: bodyData, blockID: block.id)
            }
        default:
            LinkContent(item: bodyData, blockID: block.id)
        }
    }
    @ViewBuilder private var target: some View {
        if let url = bodyData.mediaURL {
            LinkContent(
                item: Record(["url": url.absoluteString, "title": url.host ?? "Link öffnen"]), blockID: block.id)
        }
    }
    @ViewBuilder private var gallery: some View {
        switch bodyData["layout"].string {
        case "grid":
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150))], spacing: 10) {
                Records(entries) { item in picture(item).aspectRatio(1, contentMode: .fit) }
            }
        case "scroll":
            ScrollView(.horizontal) {
                LazyHStack(spacing: 12) { Records(entries) { item in picture(item).frame(width: 265, height: 260) } }
            }.frame(height: 260)
        default: Records(entries) { item in LinkContent(item: item, blockID: block.id) }
        }
    }
    @ViewBuilder private func picture(_ item: Record) -> some View {
        if let photo = try? item["image"].decode(Photo.self) {
            let image = Picture(photo: photo).clipShape(.rect(cornerRadius: 10)).accessibilityLabel(
                item["alt"].string.nonempty ?? photo.alt ?? "Bild")
            if let url = item.mediaURL {
                if Routes.allowed(url) {
                    NavigationLink {
                        MemberDetail(url: url, title: item.name)
                    } label: {
                        image
                    }.creatorClick(block.id)
                } else if !Routes.belongsToOvateo(url) {
                    Link(destination: url) { image }.creatorClick(block.id)
                } else {
                    image
                }
            } else {
                image
            }
        }
    }
    private var contact: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(bodyData.name).font(.headline)
            if let phone = bodyData["phone"].string.nonempty {
                let digits = phone.filter { $0.isNumber || $0 == "+" }
                if digits.count >= 6, let call = URL(string: "tel:" + digits) {
                    Link(destination: call) { Label(phone, systemImage: "phone") }
                }
            }
            if let mail = LinkElements.mailto(bodyData["email"].string) {
                Link(destination: mail) { Label(bodyData["email"].string, systemImage: "envelope") }
            }
            if let address = bodyData["address"].string.nonempty {
                Label(address, systemImage: "mappin.and.ellipse").textSelection(.enabled)
            }
            Button("Kontakt sichern …", systemImage: "person.crop.circle.badge.plus") {
                let panel = NSSavePanel()
                panel.allowedContentTypes = [.vCard]
                panel.nameFieldStringValue = "Kontakt.vcf"
                if panel.runModal() == .OK, let url = panel.url {
                    do { try LinkElements.card(bodyData, page: page).write(to: url, options: .atomic) } catch {
                        issue = error.localizedDescription
                    }
                }
            }.buttonStyle(.bordered)
        }.padding(.vertical, 7).problem($issue)
    }
}

private struct PhotoComparison: View {
    let before, after: Photo
    let beforeTitle, afterTitle: String
    @State private var split = 0.5
    var body: some View {
        VStack {
            GeometryReader { geo in
                let width = geo.size.width
                ZStack(alignment: .leading) {
                    Picture(photo: after)
                    Picture(photo: before).mask(alignment: .leading) { Rectangle().frame(width: width * split) }
                    Rectangle().fill(.white).frame(width: 3).shadow(radius: 3)
                        .overlay {
                            Image(systemName: "arrow.left.and.right").padding(7).background(
                                .regularMaterial, in: .circle)
                        }
                        .offset(x: width * split - 1.5)
                }.clipShape(.rect(cornerRadius: 12)).contentShape(Rectangle())
                    .gesture(
                        DragGesture(minimumDistance: 0).onChanged { event in
                            split = min(1, max(0, event.location.x / max(1, width)))
                        })
            }.aspectRatio(1.7, contentMode: .fit)
            HStack {
                Text(beforeTitle).lineLimit(2)
                Slider(value: $split, in: 0...1).frame(minWidth: 100).accessibilityLabel("Bildvergleich")
                Text(afterTitle).lineLimit(2)
            }
        }.padding(.vertical, 6)
    }
}

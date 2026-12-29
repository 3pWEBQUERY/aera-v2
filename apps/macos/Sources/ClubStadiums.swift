import ImageIO
import SwiftUI

struct ClubStadium: Decodable, Identifiable {
    let id, slug, stadium: String
    let teams: [String: String]
    let credit, file, license, link: String
    static let all: [ClubStadium] = {
        guard let url = Bundle.main.url(forResource: "fm-stadiums", withExtension: "json"),
            let data = try? Data(contentsOf: url)
        else { return [] }
        return (try? JSONDecoder().decode([ClubStadium].self, from: data)) ?? []
    }()
    static let byID = Dictionary(all.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    var names: [String] { Array(Set(teams.values)).sorted() }
    var source: URL? {
        URL(string: "https://commons.wikimedia.org/wiki/File:" + file.replacingOccurrences(of: " ", with: "_").segment)
    }
    var url: URL? {
        guard ClubPacket.validKey(slug) else { return nil }
        return Bundle.main.url(forResource: slug, withExtension: "jpg", subdirectory: "stadia")
            ?? Bundle.main.url(forResource: slug, withExtension: "jpg")
    }
    static func home(_ data: Record, catalog: [String: ClubStadium] = byID) -> ClubStadium? {
        guard data["game"].string == "FM27",
            let club = data["clubs"].array.first(where: { $0.id == data["club"].string }),
            let photo = catalog[club["stadiumId"].string], photo.teams[club["identity"].string] != nil
        else { return nil }
        return photo
    }
    static func game(_ data: Record, match: Record, catalog: [String: ClubStadium] = byID) -> ClubStadium? {
        guard data["game"].string == "FM27", let photo = catalog[match["stadiumId"].string] else { return nil }
        if match["homeId"].string == data["team"].string {
            return home(data, catalog: catalog)?.id == photo.id ? photo : nil
        }
        return photo.teams.values.contains(match["home"].string) ? photo : nil
    }
    static func matches(_ frame: Record) -> Set<String> {
        let data = frame["data"]
        var matched = Set(data["matches"].array.compactMap { game(data, match: $0)?.id })
        if let photo = home(data) { matched.insert(photo.id) }
        return matched
    }
    static func filtered(_ catalog: [ClubStadium], term: String, matched: Set<String>) -> [ClubStadium] {
        func folded(_ input: String) -> String {
            input.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current).filter {
                $0.isLetter || $0.isNumber
            }
        }
        let word = folded(term)
        return catalog.filter {
            word.isEmpty || folded(([$0.stadium] + $0.names).joined(separator: " ")).contains(word)
        }.sorted {
            if matched.contains($0.id) != matched.contains($1.id) { return matched.contains($0.id) }
            return $0.stadium.localizedStandardCompare($1.stadium) == .orderedAscending
        }
    }
    static func thumbnail(_ url: URL, pixels: Int) -> CGImage? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: pixels,
        ]
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateThumbnailAtIndex(src, 0, options as CFDictionary)
    }
}

struct ClubStadiumImage: View {
    let photo: ClubStadium
    var matched = false
    var full = false
    @State private var image: CGImage?
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Rectangle().fill(Color.secondary.opacity(0.08)).aspectRatio(320 / 164, contentMode: .fit)
                .overlay {
                    if let image {
                        Image(decorative: image, scale: 1).resizable().aspectRatio(contentMode: full ? .fit : .fill)
                    } else {
                        Image(systemName: "photo")
                    }
                }.clipShape(.rect(cornerRadius: 12)).accessibilityLabel(photo.stadium)
            HStack {
                if matched { Image(systemName: "checkmark.seal.fill").foregroundStyle(.green) }
                Text(photo.stadium).font(.headline)
            }
            Text(photo.names.joined(separator: " · ")).font(.callout)
            Group {
                if let url = photo.source { Link(photo.file, destination: url) }
                Text(photo.credit).textSelection(.enabled)
                HStack {
                    if let url = URL(string: photo.link), Routes.secure(url) { Link(photo.license, destination: url) }
                    Text("Wikimedia Commons · verkleinert")
                }
            }.font(.caption)
        }.task(id: photo.slug) {
            image = nil
            guard let url = photo.url else { return }
            let pixels = full ? 1800 : 620
            let picture = await Task.detached(priority: .utility) { ClubStadium.thumbnail(url, pixels: pixels) }.value
            if !Task.isCancelled { image = picture }
        }
    }
}

struct ClubStadiumLibrary: View {
    var frame = Record()
    @State private var presented = false
    @State private var term = ""
    @State private var onlyMatches = false
    @State private var focus: ClubStadium?
    var body: some View {
        let matches = ClubStadium.matches(frame)
        Button {
            presented = true
        } label: {
            Label("Stadionfotos", systemImage: "photo.on.rectangle.angled")
            Text("FM27 · " + String(matches.count) + " / " + String(ClubStadium.all.count)).monospacedDigit()
        }.sheet(isPresented: $presented) {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Stadionfotos").font(.title.bold())
                    Spacer()
                    Button("Fertig") { presented = false }.keyboardShortcut(.cancelAction)
                }
                HStack {
                    TextField("Verein oder Stadion", text: $term).textFieldStyle(.roundedBorder)
                    Toggle("Nur Treffer im Heft", isOn: $onlyMatches).disabled(matches.isEmpty)
                }
                let catalog = onlyMatches ? ClubStadium.all.filter { matches.contains($0.id) } : ClubStadium.all
                let list = ClubStadium.filtered(catalog, term: term, matched: matches)
                ScrollView {
                    if list.isEmpty { ContentUnavailableView("Keine Treffer", systemImage: "magnifyingglass") }
                    LazyVGrid(
                        columns: [GridItem(.adaptive(minimum: 250), spacing: 18)], alignment: .leading, spacing: 22
                    ) {
                        ForEach(list) { item in
                            VStack(alignment: .leading, spacing: 8) {
                                ClubStadiumImage(photo: item, matched: matches.contains(item.id))
                                Button("Vergrössern", systemImage: "arrow.up.left.and.arrow.down.right") {
                                    focus = item
                                }
                            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                        }
                    }.padding(.horizontal, 4)
                }
            }.padding(22).frame(minWidth: 680, idealWidth: 820, minHeight: 440, idealHeight: 650)
                .sheet(item: $focus) { photo in
                    VStack {
                        ClubStadiumImage(photo: photo, full: true)
                        Button("Fertig") { focus = nil }.keyboardShortcut(.cancelAction)
                    }
                    .padding(18).frame(width: 680)
                }
        }
    }
}

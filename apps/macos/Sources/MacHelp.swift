import AVKit
import SwiftUI

struct HelpBook: Decodable {
    struct Topic: Decodable, Identifiable {
        let slug, title, audience: String
        var id: String { slug }
    }
    struct Article: Decodable, Identifiable {
        let slug, title, path, intro, action, topic, category, keywords: String
        let steps: [String]
        let hint: String?
        let video: Movie?
        var id: String { slug }
    }
    struct Movie: Decodable {
        let id: String
        let times: [Int]
        let duration: Int
        func url(_ code: String, music: Bool) -> URL? {
            guard id.range(of: "^[a-z]+$", options: .regularExpression) != nil else { return nil }
            return Routes.url(
                "/tutorials/" + id + (music && id == "tutorial" ? "-music" : "")
                    + (code == "de" ? "-de.mp4" : "-en.mp4"))
        }
    }
    struct Cue: Decodable {
        let start, end: Double
        let text: String
    }
    let title, search, tutorials: String
    let topics: [Topic]
    let articles: [Article]
    let popular, guides: [String]
    let captions, music: [Cue]
    static let all: [String: HelpBook] = {
        guard let url = Bundle.main.url(forResource: "Help", withExtension: "json"),
            let data = try? Data(contentsOf: url)
        else { return [:] }
        return (try? JSONDecoder().decode([String: HelpBook].self, from: data)) ?? [:]
    }()
    func lookup(_ name: String) -> Article? { articles.first { $0.slug == name } }
    private func normalize(_ input: String) -> String {
        input.lowercased().replacingOccurrences(of: "ä", with: "ae").replacingOccurrences(of: "ö", with: "oe")
            .replacingOccurrences(of: "ü", with: "ue").replacingOccurrences(of: "ß", with: "ss")
            .folding(options: .diacriticInsensitive, locale: nil)
            .split { !$0.isLetter && !$0.isNumber }.joined(separator: " ")
    }
    func results(_ query: String) -> [Article] {
        let phrase = normalize(String(query.prefix(120)))
        let words = phrase.split(separator: " ").map(String.init)
        guard !words.isEmpty else { return [] }
        return articles.compactMap { article -> (Article, Int)? in
            let name = normalize(article.title)
            let body = normalize(
                ([article.category, article.intro, article.keywords, article.hint ?? ""] + article.steps).joined(
                    separator: " "))
            guard words.allSatisfy({ name.contains($0) || body.contains($0) }) else { return nil }
            let bonus = words.count > 1 && body.contains(phrase) ? 5 : 0
            return (article, words.reduce(bonus) { $0 + (name.contains($1) ? 5 : 1) })
        }.sorted { $0.1 > $1.1 }.map { $0.0 }
    }
}

struct HelpRoute {
    let section, slug, query: String
    init?(_ url: URL) {
        guard Routes.allowed(url) else { return nil }
        var path = url.path.split(separator: "/").map(String.init)
        if Routes.primary(url) {
            guard path.first == "hilfe" else { return nil }
            path.removeFirst()
        } else if url.host != "help.ovateo.com" {
            return nil
        }
        section = path.first ?? ""
        slug = path.dropFirst().first ?? ""
        let text =
            URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "q" }?.value ?? ""
        query = String(text.prefix(120))
    }
}

struct MacHelp: View {
    var route: HelpRoute?
    @Environment(\.locale) private var locale
    @State private var search = ""
    private var language: String { locale.language.languageCode?.identifier ?? "de" }
    var body: some View {
        if let book = HelpBook.all[language] ?? HelpBook.all["de"] {
            if route?.section == "artikel", let article = book.lookup(route?.slug ?? "") {
                HelpDetail(article: article, book: book, code: language).id(language + article.slug)
            } else {
                List {
                    if !search.isEmpty {
                        rows(book.results(search), book)
                    } else if route?.section == "anleitungen" {
                        rows(book.guides.compactMap(book.lookup), book)
                    } else if let route, route.section == "thema" {
                        rows(book.articles.filter { $0.topic == route.slug }, book)
                    } else {
                        Section {
                            NavigationLink {
                                List { rows(book.guides.compactMap(book.lookup), book) }.navigationTitle(book.tutorials)
                            } label: {
                                Label(book.tutorials, systemImage: "play.rectangle")
                            }
                            NavigationLink {
                                HelpView()
                            } label: {
                                Label("Hilfe & Kontakt", systemImage: "envelope")
                            }
                        }
                        Section("Häufig gelesen") { rows(book.popular.compactMap(book.lookup), book) }
                        Section("Themen") {
                            ForEach(book.topics) { topic in
                                NavigationLink {
                                    List { rows(book.articles.filter { $0.topic == topic.slug }, book) }
                                        .navigationTitle(topic.title)
                                } label: {
                                    LabeledContent(topic.title) {
                                        Text(LocalizedStringKey(topic.audience)).foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }
                    }
                }.navigationTitle(book.title)
                    .searchable(text: $search, prompt: Text(book.search))
                    .onAppear { if route?.section == "suche" && search.isEmpty { search = route?.query ?? "" } }
            }
        } else {
            HelpView()
        }
    }
    @ViewBuilder private func rows(_ entries: [HelpBook.Article], _ book: HelpBook) -> some View {
        if entries.isEmpty { ContentUnavailableView("Keine Treffer", systemImage: "magnifyingglass") }
        ForEach(entries) { article in
            NavigationLink {
                HelpDetail(article: article, book: book, code: language)
            } label: {
                MemberRow(
                    title: article.title, subtitle: article.intro,
                    icon: article.video == nil ? "doc.text" : "play.circle")
            }
        }
    }
}

private struct HelpDetail: View {
    let article: HelpBook.Article
    let book: HelpBook
    let code: String
    @Environment(\.openURL) private var openURL
    @State private var player = AVPlayer()
    @State private var music = false
    @State private var subtitles = true
    @State private var playbackError = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text(article.category).foregroundStyle(.secondary)
                Text(article.title).font(.largeTitle.bold())
                Text(article.intro).font(.title3).textSelection(.enabled)
                if let movie = article.video {
                    VideoPlayer(player: player).aspectRatio(16 / 9, contentMode: .fit).clipShape(
                        .rect(cornerRadius: 10)
                    )
                    .onAppear { if player.currentItem == nil { load(movie) } }
                    .onDisappear { player.pause() }
                    .onChange(of: music) { load(movie) }
                    .onReceive(NotificationCenter.default.publisher(for: .AVPlayerItemFailedToPlayToEndTime)) { event in
                        if let item = event.object as? AVPlayerItem, item === player.currentItem {
                            playbackError = true
                        }
                    }
                    if playbackError { Button("Erneut versuchen") { load(movie) } }
                    HStack {
                        if movie.id == "tutorial" {
                            Picker("Ton", selection: $music) {
                                Text("Sprache").tag(false)
                                Text("Musik").tag(true)
                            }.pickerStyle(.segmented).fixedSize()
                        }
                        Spacer()
                        Toggle("Untertitel", isOn: $subtitles)
                    }
                    if subtitles {
                        TimelineView(.periodic(from: .now, by: 0.2)) { _ in
                            let time = player.currentTime().seconds
                            let cues = movie.id == "tutorial" && !music ? book.captions : book.music
                            Text(cues.first { $0.start <= time && time < $0.end }?.text ?? "")
                                .lineLimit(3, reservesSpace: true).multilineTextAlignment(.center)
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
                ForEach(article.steps.indices, id: \.self) { index in
                    HStack(alignment: .firstTextBaseline, spacing: 14) {
                        if let movie = article.video, movie.times.indices.contains(index) {
                            let time = movie.times[index]
                            Button(String(format: "%d:%02d", time / 60, time % 60)) {
                                player.seek(to: CMTime(seconds: Double(time), preferredTimescale: 600))
                                player.play()
                            }.monospacedDigit()
                        } else {
                            Text(String(index + 1)).bold().foregroundStyle(Color.ovateo)
                        }
                        Text(article.steps[index]).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                    }
                }
                if let hint = article.hint, !hint.isEmpty {
                    Label(hint, systemImage: "lightbulb").padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.ovateo.opacity(0.07), in: .rect(cornerRadius: 10))
                }
                HStack {
                    if let url = Routes.url(article.path) {
                        Button(article.action) { openURL(url) }.buttonStyle(.borderedProminent)
                    }
                    Spacer()
                    if let url = Routes.url("/hilfe/artikel/" + article.slug) { ShareLink(item: url) }
                }
                Divider()
                ForEach(book.articles.filter { $0.topic == article.topic && $0.id != article.id }) { other in
                    NavigationLink(other.title) { HelpDetail(article: other, book: book, code: code) }
                }
            }.frame(maxWidth: 740, alignment: .leading).padding(28).frame(maxWidth: .infinity)
        }.navigationTitle(book.title)
    }
    private func load(_ movie: HelpBook.Movie) {
        guard let url = movie.url(code, music: music) else { return }
        let time = player.currentTime()
        let playing = player.rate != 0
        playbackError = false
        player.replaceCurrentItem(with: AVPlayerItem(url: url))
        if time.isNumeric { player.seek(to: time) }
        if playing { player.play() }
    }
}

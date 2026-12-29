import AppKit
import SwiftUI

extension EpisodeReading.Step {
    var coordinates: (lat: Double, lon: Double)? {
        guard let point = location, point.count == 2, (-90...90).contains(point[0]), (-180...180).contains(point[1])
        else { return nil }
        return (point[0], point[1])
    }
    var map: URL? {
        guard let point = coordinates else { return nil }
        return URL(
            string:
                "https://www.openstreetmap.org/?mlat=\(point.lat)&mlon=\(point.lon)#map=14/\(point.lat)/\(point.lon)")
    }
    var photo: Photo? {
        guard let image, UUID(uuidString: image) != nil else { return nil }
        return Photo(url: "/v1/images/" + image + "/display", alt: title)
    }
}

struct EpisodeStepDetails: View {
    let data: EpisodeReading
    let handle: String
    let step: EpisodeReading.Step
    var body: some View {
        let episode = data.episode
        if episode.content.field == "travel", let url = step.map {
            Link("OpenStreetMap", destination: url).buttonStyle(.borderless)
        }
        if episode.content.field == "dev", let index = EpisodeFormat.phases.firstIndex(of: step.phase ?? "planned") {
            Text(LocalizedStringKey(EpisodeFormat.phaseNames[index])).font(.callout.bold()).foregroundStyle(.secondary)
        }
        if let product = step.product, let offer = data.offers.first(where: { $0.id == product }),
            let route = offer.route
        {
            EpisodeOfferLink(handle: handle, episode: episode.id, live: episode.live, offer: offer, route: route)
        }
    }
}

struct EpisodeTimer: View {
    let seconds: Int
    @State private var end: Date?
    @State private var remaining: Int?
    var body: some View {
        HStack {
            if let end {
                TimelineView(.periodic(from: .now, by: 1)) { tick in
                    if end <= tick.date {
                        Label("Fertig", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    } else {
                        Button {
                            remaining = max(0, Int(ceil(end.timeIntervalSinceNow)))
                            self.end = nil
                        } label: {
                            Label(
                                EpisodeFormat.time(Int(ceil(end.timeIntervalSince(tick.date)))),
                                systemImage: "pause.fill")
                        }
                    }
                }
            } else if (remaining ?? seconds) > 0 {
                Button {
                    end = Date.now.addingTimeInterval(TimeInterval(remaining ?? seconds))
                } label: {
                    Label(EpisodeFormat.time(remaining ?? seconds), systemImage: "play.fill")
                }
            }
            Button("Zurücksetzen", systemImage: "arrow.counterclockwise") {
                end = nil
                remaining = nil
            }.disabled(remaining == nil && end == nil)
        }.monospacedDigit().buttonStyle(.borderless)
    }
}

struct EpisodeStepPhoto: View {
    @Environment(Session.self) private var session
    let photo: Photo
    let title: String
    @State private var open = false
    @State private var image: NSImage?
    @State private var issue: String?
    var body: some View {
        Button {
            open = true
        } label: {
            Picture(photo: photo).aspectRatio(16 / 9, contentMode: .fit).frame(maxWidth: 500)
                .clipShape(.rect(cornerRadius: 12))
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "arrow.up.left.and.arrow.down.right").padding(8).background(
                        .regularMaterial, in: Circle()
                    ).padding(10)
                }
        }.accessibilityLabel(title).buttonStyle(.plain)
            .sheet(isPresented: $open) {
                VStack {
                    HStack {
                        Text(title).font(.headline)
                        Spacer()
                        Button("Schliessen") { open = false }.keyboardShortcut(.cancelAction)
                    }
                    if let image {
                        ZoomImage(image: image)
                    } else if let issue {
                        Text(issue)
                    } else {
                        ProgressView()
                    }
                }.padding().frame(minWidth: 480, idealWidth: 800, minHeight: 340, idealHeight: 580)
                    .task {
                        guard let path = photo.path else { return }
                        do { image = try await session.api.image(path) } catch {
                            if !Task.isCancelled { issue = error.localizedDescription }
                        }
                    }
            }
    }
}

struct EpisodeGuideOverview: View {
    let content: EpisodeReading.Content
    let checked: Set<Int>
    let portions: Int
    let indices: [Int]
    var body: some View {
        let remaining = content.steps.indices.filter { !checked.contains($0) }.map { content.steps[$0] }
        if content.field == "fitness" {
            let duration = remaining.map(\.seconds).reduce(0, +)
            if duration > 0 { LabeledContent("Verbleibende Trainingszeit", value: EpisodeFormat.time(duration)) }
        }
        if ["podcast", "music", "gaming"].contains(content.field), let next = remaining.first,
            let url = EpisodeReading.link(content.replay, second: next.seconds)
        {
            Link(destination: url) {
                Label(EpisodeFormat.time(next.seconds) + " · " + next.title, systemImage: "play.circle.fill")
            }.buttonStyle(.borderless)
        }
        let photos = content.steps.compactMap(\.photo)
        if photos.count > 1 && ["photo", "art", "beauty"].contains(content.field) {
            EpisodePhotoComparison(photos: photos)
        }
        if content.field == "travel" && indices.count == content.steps.count {
            EpisodeJourney(steps: content.steps)
        }
        Button("Drucken", systemImage: "printer") { printSteps() }.disabled(indices.isEmpty)
    }
    private func printSteps() {
        let recipe = content.field == "cooking"
        let lines = indices.map { i in
            let step = content.steps[i]
            let amount = step.quantity(for: recipe ? portions : 1, base: recipe ? content.servings : 1)
            let heading = [checked.contains(i) ? "☑" : "☐", String(i + 1) + ".", step.title, amount ?? ""].joined(
                separator: " ")
            return [heading, step.note, step.link].filter { !$0.isEmpty }.joined(separator: "\n")
        }
        let info = (NSPrintInfo.shared.copy() as? NSPrintInfo) ?? .shared
        let text = NSTextView(frame: CGRect(x: 0, y: 0, width: info.imageablePageBounds.width, height: 1))
        text.isVerticallyResizable = true
        text.string = ([content.title, content.intro] + lines).joined(separator: "\n\n")
        text.font = .systemFont(ofSize: 12)
        text.textColor = .black
        text.drawsBackground = false
        text.sizeToFit()
        let operation = NSPrintOperation(view: text, printInfo: info)
        operation.jobTitle = content.title
        operation.run()
    }
}

private struct EpisodePhotoComparison: View {
    let photos: [Photo]
    @State private var first = 0
    @State private var second: Int
    @State private var position = 0.5
    init(photos: [Photo]) {
        self.photos = photos
        _second = State(initialValue: photos.count - 1)
    }
    var body: some View {
        DisclosureGroup("Bilder vergleichen") {
            HStack {
                Picker("Links", selection: $first) {
                    ForEach(photos.indices, id: \.self) { i in Text(photos[i].alt ?? "").tag(i).disabled(i == second) }
                }
                Picker("Rechts", selection: $second) {
                    ForEach(photos.indices, id: \.self) { i in Text(photos[i].alt ?? "").tag(i).disabled(i == first) }
                }
            }
            if photos.indices.contains(first), photos.indices.contains(second) {
                GeometryReader { proxy in
                    let width = proxy.size.width
                    Picture(photo: photos[second])
                        .overlay {
                            Picture(photo: photos[first]).mask(alignment: .leading) {
                                Rectangle().frame(width: width * position)
                            }
                        }
                        .overlay(alignment: .leading) {
                            Rectangle().fill(.white).frame(width: 2).offset(x: width * position)
                        }
                        .clipShape(.rect(cornerRadius: 12))
                        .gesture(
                            DragGesture(minimumDistance: 0).onChanged { value in
                                position = min(1, max(0, value.location.x / max(width, 1)))
                            })
                }.aspectRatio(16 / 9, contentMode: .fit).frame(maxWidth: 680)
                Slider(value: $position, in: 0...1).accessibilityLabel("Bilder vergleichen")
            }
        }
    }
}

private struct EpisodeJourney: View {
    let steps: [EpisodeReading.Step]
    private struct Stop: Identifiable {
        let id: Int
        let title: String
        let url: URL
        let lat, lon: Double
    }
    private var stops: [Stop] {
        steps.enumerated().compactMap { index, step in
            guard let point = step.coordinates, let url = step.map else { return nil }
            return Stop(id: index, title: step.title, url: url, lat: point.lat, lon: point.lon)
        }
    }
    var body: some View {
        let route = stops
        if !route.isEmpty {
            VStack(alignment: .leading) {
                Label("Reiseroute", systemImage: "map").font(.headline)
                GeometryReader { proxy in
                    let points = positions(route, size: proxy.size)
                    Path { path in path.addLines(points) }.stroke(
                        Color.ovateo, style: StrokeStyle(lineWidth: 2, dash: [5, 5]))
                    ForEach(route.indices, id: \.self) { index in
                        let stop = route[index]
                        Link(destination: stop.url) {
                            Text(String(stop.id + 1)).font(.headline).foregroundStyle(.white)
                                .frame(width: 32, height: 32).background(Color.ovateo, in: Circle())
                        }.buttonStyle(.plain).position(points[index]).help(stop.title)
                    }
                }.frame(height: 190).background(Color.ovateo.opacity(0.05), in: .rect(cornerRadius: 12))
                ForEach(route) { stop in
                    Link("\(stop.id+1). \(stop.title)", destination: stop.url).buttonStyle(.borderless)
                }
            }
        }
    }
    private func positions(_ route: [Stop], size: CGSize) -> [CGPoint] {
        let lat = route.map(\.lat)
        let lon = route.map(\.lon)
        let middleX = ((lon.max() ?? 0) + (lon.min() ?? 0)) / 2
        let middleY = ((lat.max() ?? 0) + (lat.min() ?? 0)) / 2
        let dx = cos(middleY * Double.pi / 180)
        let width = max(0.001, ((lon.max() ?? 0) - (lon.min() ?? 0)) * dx)
        let height = max(0.001, (lat.max() ?? 0) - (lat.min() ?? 0))
        let scale = max(0, min((size.width - 48) / width, (size.height - 48) / height))
        return route.map { stop in
            CGPoint(
                x: size.width / 2 + (stop.lon - middleX) * dx * scale, y: size.height / 2 - (stop.lat - middleY) * scale
            )
        }
    }
}

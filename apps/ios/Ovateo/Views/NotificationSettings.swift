import SwiftUI

struct NotificationSettings: View {
    @Environment(Session.self) private var session
    @Environment(Community.self) private var community
    @Environment(\.openURL) private var openURL
    @State private var options: NotificationOptions?
    @State private var issue: String?
    @State private var saving = false
    private let path = "/me/notification-prefs"

    var body: some View {
        let device = session.push
        List {
            Section {
                HStack {
                    Label("Push-Mitteilungen", systemImage: "bell.badge")
                    Spacer()
                    if device.working { ProgressView() }
                    else {
                        Toggle("Push-Mitteilungen", isOn: Binding(get: { device.enabled }, set: { enabled in
                            Task {
                                if enabled { await device.enable() } else { await device.disable() }
                            }
                        })).labelsHidden().disabled(device.denied && !device.enabled)
                    }
                }
                if device.denied {
                    Button("Mitteilungen in iOS erlauben") {
                        if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                    }
                }
                if let problem = device.problem {
                    Text(problem).font(.footnote).foregroundStyle(.red)
                    Button("Erneut versuchen") {
                        Task { if device.enabled { await device.disable() } else { await device.enable() } }
                    }.disabled(device.working)
                }
            } header: { Text("Dieses Gerät") } footer: {
                Text(device.enabled ? "Du erhältst Mitteilungen auch bei geschlossener App. Private Nachrichten erscheinen ohne Vorschau." : "Aktiviere Push, um neue Beiträge, Nachrichten und Erinnerungen auf diesem Gerät zu erhalten.")
            }
            if let issue { Retry(error: issue) { await load() } }
            else if let options {
                if options.creators.allSatisfy({ $0.id == session.member?.creatorId }) {
                    Section { Text("Sobald du Creatorn folgst, kannst du ihre Mitteilungen hier einzeln einstellen.").foregroundStyle(.secondary) }
                }
                ForEach(options.creators) { creator in
                    let entries = options.prefs.filter { $0.creatorId == creator.id && $0.title != nil }
                    if !entries.isEmpty && session.member?.creatorId != creator.id {
                        Section {
                            ForEach(entries) { entry in
                                DisclosureGroup {
                                    Toggle("Push", isOn: Binding(get: { entry.pushEnabled }, set: { save(.init(entry, push: $0)) }))
                                    Toggle("E-Mail", isOn: Binding(get: { entry.emailEnabled }, set: { save(.init(entry, email: $0)) }))
                                } label: {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(entry.title ?? "")
                                        Text([entry.pushEnabled ? "Push" : nil, entry.emailEnabled ? "E-Mail" : nil].compactMap { $0 }.joined(separator: " · ").ifEmpty("Aus"))
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                }
                            }
                        } header: {
                            HStack { Avatar(creator: creator, size: 30); Text(creator.name) }.textCase(nil)
                        }.disabled(saving)
                    }
                }
            } else { ProgressView() }
        }
        .navigationTitle("Benachrichtigungen")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            options = try await session.api.get(path)
            issue = nil
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
    }
    private func save(_ change: PreferenceChange) {
        guard !saving else { return }
        saving = true
        Task {
            defer { saving = false }
            do {
                let data = try await session.api.data("/v1" + path, method: .put, body: try JSONEncoder().encode(change))
                let decoder = JSONDecoder()
                decoder.keyDecodingStrategy = .convertFromSnakeCase
                options = try decoder.decode(NotificationOptions.self, from: data)
                await community.reload()
            } catch { issue = error.localizedDescription }
        }
    }
}
private extension String {
    func ifEmpty(_ fallback: String) -> String { isEmpty ? fallback : self }
}

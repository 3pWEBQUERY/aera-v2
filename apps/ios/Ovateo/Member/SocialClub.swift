#if os(iOS)
import SwiftUI

/// The profile decides whether a tab is present. The current forum grant determines each action.
struct ClubAccess {
    let forum: Record
    let viewer: Record
    var reader: Bool { !forum.id.isEmpty && forum["can_read"].bool }
    var signedIn: Bool { !viewer["user_id"].string.isEmpty }
    var participant: Bool { reader && signedIn && !viewer["ban"].exists }
    var canStart: Bool { participant && forum["kind"].string == "forum" && forum["can_thread"].bool }
    var canComment: Bool { participant && forum["can_comment"].bool }
    var moderator: Bool { participant && ["creator", "moderator"].contains(viewer["role"].string) }
    var needsName: Bool { viewer["needs_name"].bool }
    var base: String { "/forums/" + forum.id.segment }
    var ban: String? {
        guard viewer["ban"].exists else { return nil }
        let ban = viewer["ban"]
        let until = ban["ends_at"].exists ? " bis " + ban["ends_at"].date : ""
        return (ban["kind"].string == "mute" ? "Stummgeschaltet" : "Gesperrt") + until + " · " + ban["reason"].string
    }
    func canAnswer(_ thread: Record) -> Bool {
        canComment && thread["status"].string == "visible" && !thread["closed"].bool && !thread["locked"].bool
    }
    func canVote(_ thread: Record, now: Date) -> Bool {
        guard canAnswer(thread), thread["poll"].exists else { return false }
        let ends = thread["poll"]["closes_at"]
        return !ends.exists || (ends.string.apiDate ?? .distantPast) > now
    }
    func canModerate(_ author: Record) -> Bool {
        moderator && !author["user_id"].string.isEmpty && author["user_id"].string != viewer["user_id"].string
            && (viewer["role"].string == "creator" || author["role"].string == "member")
    }

    static func board(_ id: String, in forums: [Record]) -> Record? {
        let target = id.hasPrefix("board:") ? String(id.dropFirst(6)) : id
        return forums.first {
            !$0.id.isEmpty && $0["kind"].string == "forum" && $0["can_read"].bool &&
            (id.isEmpty || $0.id == target)
        }
    }

    func wall(_ entries: [Record]) -> [Record] {
        guard reader, forum["kind"].string == "forum" else { return [] }
        var ids = Set<String>()
        return entries.filter {
            !$0.id.isEmpty && $0["forum"].id == forum.id && $0["status"].string == "visible"
                && ids.insert($0.id).inserted
        }
    }
}

struct ClubWords {
    private let index: Int
    init(_ locale: String?) {
        let key = (locale ?? Locale.current.language.languageCode?.identifier ?? "de").prefix(2).lowercased()
        index = ["de","en","es","fr","it","nl","pt"].firstIndex(of: key) ?? 0
    }
    private func word(_ values: String...) -> String { values[index] }
    var wall: String { word("Pinnwand","Club wall","Muro","Mur","Bacheca","Prikbord","Mural") }
    var sort: String { word("Reihenfolge","Sort","Orden","Trier","Ordina","Sorteren","Ordenar") }
    var sorts: [String] {
        [word("Neu","New","Nuevos","Nouveaux","Nuovi","Nieuw","Novos"),
         word("Aktuell","Trending","Tendencia","Tendance","In voga","Populair","Em alta"),
         word("Top","Top","Mejores","Top","Migliori","Beste","Melhores")]
    }
    var write: String { word("Neues Thema","New topic","Nuevo tema","Nouveau sujet","Nuovo argomento","Nieuw onderwerp","Novo tópico") }
    var refresh: String { word("Aktualisieren","Refresh","Actualizar","Actualiser","Aggiorna","Vernieuwen","Atualizar") }
    var poll: String { word("Umfrage","Poll","Encuesta","Sondage","Sondaggio","Peiling","Sondagem") }
    var vote: String { word("Abstimmen","Vote","Votar","Voter","Vota","Stemmen","Votar") }
    var closed: String { word("Umfrage beendet","Poll closed","Encuesta cerrada","Sondage clos","Sondaggio chiuso","Peiling gesloten","Sondagem encerrada") }
    var send: String { word("Senden","Send","Enviar","Envoyer","Invia","Versturen","Enviar") }
    var reply: String { word("Antworten","Replies","Respuestas","Réponses","Risposte","Antwoorden","Respostas") }
    var publish: String { word("Veröffentlichen","Publish","Publicar","Publier","Pubblica","Publiceren","Publicar") }
    var moderation: String { word("Moderation","Moderation","Moderación","Modération","Moderazione","Moderatie","Moderação") }
    var pending: String { word("Wartet auf Freigabe","Awaiting approval","Pendiente de aprobación","En attente de validation","In attesa di approvazione","Wacht op goedkeuring","A aguardar aprovação") }
    var more: String { word("Mehr laden","Load more","Cargar más","Charger plus","Carica altro","Meer laden","Carregar mais") }
    var empty: String { word("Noch keine Themen","No topics yet","Aún no hay temas","Aucun sujet","Nessun argomento","Nog geen onderwerpen","Ainda sem tópicos") }
    var report: String { word("Melden","Report","Denunciar","Signaler","Segnala","Melden","Denunciar") }
    var cancel: String { word("Abbrechen","Cancel","Cancelar","Annuler","Annulla","Annuleren","Cancelar") }
}

struct SocialClubView: View {
    let handle: String
    let boardID: String
    @Environment(Session.self) private var session
    @State private var boards = MemberResource()
    private var path: String { "/creators/" + handle.segment + "/forums" }
    var body: some View {
        Group {
            if let problem = boards.problem {
                Retry(error: problem) { await load() }
            } else if let value = boards.value {
                if let forum = ClubAccess.board(boardID, in: boards.rows) {
                    ClubWall(handle: handle, access: ClubAccess(forum: forum, viewer: value["viewer"]), resolve: load)
                        .id([forum.id, session.member?.id ?? ""])
                } else {
                    ContentUnavailableView("Club nicht verfügbar", systemImage: "lock")
                }
            } else { ProgressView() }
        }
        .task(id: [handle, boardID, session.member?.id ?? ""]) { await load() }
    }
    private func load() async { await boards.fetch(path, session.api) }
}

struct ClubWall: View {
    let handle: String
    let access: ClubAccess
    let resolve: () async -> Void
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var wall = MemberResource()
    @State private var sort = "new"
    @State private var compose = false
    @State private var notice = ""
    private var words: ClubWords { ClubWords(session.member?.locale) }
    private var route: String { access.base + "/threads?view=wall&limit=10&sort=" + sort }
    private var threads: [Record] { access.wall(wall.rows) }

    var body: some View {
        LazyVStack(alignment: .leading, spacing: 16) {
            header
            Picker(words.sort, selection: $sort) {
                ForEach(Array(["new", "hot", "top"].enumerated()), id: \.offset) { index, key in
                    Text(words.sorts[index]).tag(key)
                }
            }.pickerStyle(.segmented)
            if !notice.isEmpty { Label(notice, systemImage: "checkmark.circle").font(.subheadline) }
            if let problem = wall.problem {
                Retry(error: problem) { await refresh() }
            } else {
                ForEach(threads, id: \.id) { thread in
                    ClubThread(handle: handle, access: access, thread: thread, changed: refresh)
                        .padding(16).background(.background, in: RoundedRectangle(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(.quaternary))
                }
                if wall.loading { ProgressView().frame(maxWidth: .infinity) }
                else if wall.value != nil && threads.isEmpty {
                    ContentUnavailableView(words.empty, systemImage: "bubble.left.and.bubble.right")
                }
                if wall.cursor != nil {
                    ActionButton(words.more) { await wall.fetch(route, session.api, more: true) }
                        .disabled(wall.loading)
                }
            }
        }
        .foregroundStyle(.primary)
        .task(id: route) { await wall.fetch(route, session.api) }
        .onChange(of: phase) { _, current in if current == .active { Task { await refresh() } } }
        .sheet(isPresented: $compose) {
            ClubComposer(access: access) { entry in
                notice = entry["status"].string == "visible" ? "" : words.pending
                await refresh()
            }
        }
    }

    @ViewBuilder private var header: some View {
        HStack {
            VStack(alignment: .leading) {
                Text(words.wall).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Text(access.forum.name).font(.title2.bold()).accessibilityAddTraits(.isHeader)
            }
            Spacer()
            ActionButton(words.refresh, system: "arrow.clockwise") { await refresh() }
                .labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44)
        }
        if let value = access.forum["description"].string.nonempty { Text(value).font(.callout) }
        if let rules = access.forum["rules"].string.nonempty {
            DisclosureGroup("Regeln") { Text(rules).frame(maxWidth: .infinity, alignment: .leading) }
        }
        if access.forum["has_wiki"].bool {
            NavigationLink("Wiki") {
                ForumView(handle: handle, path: ["forum", access.forum["slug"].string, "wiki"])
            }
        }
        if let ban = access.ban { Label(ban, systemImage: "lock") }
        if access.canStart {
            Button { compose = true } label: {
                Label(words.write, systemImage: "square.and.pencil").frame(maxWidth: .infinity, minHeight: 28)
            }.buttonStyle(.borderedProminent)
        }
        if access.moderator {
            NavigationLink { ClubModeration(handle: handle, viewer: access.viewer) } label: {
                Label(words.moderation, systemImage: "checkmark.shield")
            }
        }
        if access.signedIn {
            DisclosureGroup("Mitteilungen") {
                ForEach(["personal", "announcements", "topics", "all"], id: \.self) { value in
                    let labels = ["personal": "Nur für mich", "announcements": "Ankündigungen", "topics": "Neue Themen", "all": "Alle"]
                    ActionButton(labels[value] ?? value, system: access.forum["notifications"].string == value ? "checkmark.circle.fill" : "circle") {
                        _ = try await session.api.record(access.base + "/notifications", .put, ["notifications": value])
                        await resolve()
                    }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                }
            }
        }
    }

    private func refresh() async {
        await resolve()
        await wall.fetch(route, session.api)
    }
}
#endif

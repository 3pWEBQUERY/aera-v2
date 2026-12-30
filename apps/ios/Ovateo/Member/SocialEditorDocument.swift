import Foundation

/// Edit only fields that this screen owns. Preserve the complete Web document, including optional blocks and their IDs.
struct SocialEditorDocument {
  typealias Fields = [String: Any]
  static let keys = [
    "gallery", "feed", "club", "events", "chat", "shop", "courses", "membership", "live",
  ]
  static let titles = [
    "gallery": "Galerie", "feed": "Feed", "club": "Club", "events": "Termine", "chat": "Chat",
    "shop": "Shop", "courses": "Kurse", "membership": "Mitgliedschaft", "live": "Live",
  ]
  static let symbols = [
    "gallery": "square.grid.3x3", "feed": "rectangle.stack", "club": "person.3",
    "events": "calendar", "chat": "bubble.left.and.bubble.right", "shop": "bag",
    "courses": "book", "membership": "person.crop.circle.badge.checkmark",
    "live": "dot.radiowaves.left.and.right",
  ]
  static let variants = ["gallery", "feed", "club"]
  static func palette(_ variant: String) -> Fields {
    switch variant {
    case "club":
      return [
        "bg": "#fcfaf0", "ink": "#162f27", "color": "#185b45", "font": "news", "r": 14, "gap": 28,
      ]
    case "feed":
      return [
        "bg": "#fffcf8", "ink": "#292127", "color": "#96315d", "font": "sans", "r": 18, "gap": 32,
      ]
    default:
      return [
        "bg": "#14131a", "ink": "#faf8ff", "color": "#c6adff", "font": "grotesk", "r": 8, "gap": 28,
      ]
    }
  }
  static func uid() -> String { UUID().uuidString.lowercased() }
  static func title(_ key: String) -> String { titles[key] ?? key }
  static func symbol(_ key: String) -> String { symbols[key] ?? "square" }
  static func luminance(_ hex: String) -> Double {
    let rgb = Int(hex.dropFirst(), radix: 16) ?? 0
    func linear(_ value: Int) -> Double {
      let x = Double(value & 255) / 255
      return x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4)
    }
    return linear(rgb >> 16) * 0.2126 + linear(rgb >> 8) * 0.7152 + linear(rgb) * 0.0722
  }
  static func readable(_ bg: String) -> String {
    luminance(bg) > 0.179 ? "#000000" : "#FFFFFF"
  }
  static func contrast(_ a: String, _ b: String) -> Double {
    let x = luminance(a)
    let y = luminance(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)
  }

  var site: Fields
  var root: Record { Record(site) }
  var pages: [Fields] {
    get { site["pages"] as? [Fields] ?? [] }
    set { site["pages"] = newValue }
  }
  var style: Fields {
    get { root["style"].object }
    set { site["style"] = newValue }
  }
  var position: (page: Int, block: Int)? {
    for (index, page) in root["pages"].array.enumerated() {
      if let block = page["blocks"].array.firstIndex(where: { $0["social"].exists }) {
        return (index, block)
      }
    }
    return nil
  }
  var block: Fields {
    get {
      guard let pos = position else { return [:] }
      return root["pages"].array[pos.page]["blocks"].array[pos.block].object
    }
    set {
      guard let pos = position else { return }
      var blocks = root["pages"].array[pos.page]["blocks"].array.map(\.object)
      blocks[pos.block] = newValue
      pages[pos.page]["blocks"] = blocks
    }
  }
  var profile: Fields {
    get { block["social"] as? Fields ?? [:] }
    set { block["social"] = newValue }
  }
  var social: Record { Record(profile) }
  var tabs: [Fields] {
    get { profile["tabs"] as? [Fields] ?? [] }
    set {
      guard !newValue.isEmpty else { return }
      var updated = profile
      updated["tabs"] = newValue
      if !newValue.contains(where: { Record($0)["key"].string == social["start"].string }) {
        updated["start"] = newValue.first?["key"]
      }
      profile = updated
    }
  }
  var highlights: [String] {
    get { profile["highlights"] as? [String] ?? [] }
    set { profile["highlights"] = Array(newValue.prefix(12)) }
  }
  func crop(_ key: String) -> Record? {
    social["crops"].array.first { $0["post"].string == key }
  }
  mutating func crop(_ key: String, x: Int, y: Int) {
    var crops = social["crops"].array.filter { $0["post"].string != key }.map(\.object)
    if x != 50 || y != 50 {
      guard crops.count < 100 else { return }
      crops.append(["post": key, "x": x, "y": y])
    }
    profile["crops"] = crops
  }

  static func hero(creator: Record, images: [String]) -> Fields {
    var hero: Fields = [
      "id": uid(), "kind": "hero", "title": creator.name, "text": creator["bio"].string,
      "alt": creator["cover"]["alt"].string, "visible": true, "arrange": "banner",
    ]
    for (source, destination) in [("avatar", "avatar"), ("cover", "img")] {
      let id = creator[source]["media_id"].string
      if images.contains(id) { hero[destination] = id }
    }
    return hero
  }

  /// First visit from an uncustomized page. Retain the classic menu and public sections, like the web editor.
  static func classic(creator: Record, theme: Record, home: Record, images: [String]) -> Self {
    let bg =
      theme["background_color"].string.nonempty
      ?? (theme["mode"].string == "dark" ? "#17191d" : "#ffffff")
    let font =
      ["newsreader": "news", "grotesk": "grotesk", "archivo": "archivo"][theme["font"].string]
      ?? "sans"
    let style: Fields = [
      "bg": bg, "ink": theme["text_color"].string.nonempty ?? readable(bg),
      "color": theme["accent_color"].string.nonempty ?? "#365CDA", "font": font, "r": 14, "gap": 28,
    ]
    let names = [
      "header": creator.name, "about": "Über mich", "offers": "Mitgliedschaft", "posts": "Beiträge",
      "faq": "Fragen und Antworten", "events": "Termine", "shop": "Shop", "courses": "Kurse",
    ]
    let rows = home["sections"].array
    var blocks: [Fields] = []
    for row in rows {
      let original = row["kind"].string
      let kind = ["header": "hero", "about": "bio", "offers": "club"][original] ?? original
      let content = row["content"]
      var b: Fields = kind == "hero" ? hero(creator: creator, images: images) : ["kind": kind]
      b["id"] = "old-" + original
      b["visible"] = row["is_visible"].bool
      b["title"] = content["title"].string.nonempty ?? names[original] ?? original
      if content["text"].exists {
        b["text"] = content["text"].string
      } else if kind == "bio" {
        b["text"] = creator["bio"].string
      }
      if ["events", "faq"].contains(kind) {
        let entries = content["items"].array.map {
          ["heading": $0.text("question", "title"), "body": $0.text("answer", "date")]
        }
        b["entries"] = entries
        if entries.isEmpty { b["visible"] = false }
      }
      blocks.append(b)
    }
    if !blocks.contains(where: { $0["kind"] as? String == "hero" }) {
      blocks.insert(hero(creator: creator, images: images), at: 0)
    }
    let menu = rows.first { $0["kind"].string == "header" }?["content"] ?? Record()
    var nav: [Fields] = []
    if !menu["menu_hidden"].bool {
      let links =
        menu["menu"].exists
        ? menu["menu"].array
        : blocks.map { Record($0) }.filter {
          $0["visible"].bool && $0["kind"].string != "hero"
        }.map { Record(["kind": String($0.id.dropFirst(4)), "title": $0["title"].string]) }
      for item in links {
        let kind = item["kind"].string
        let target: String
        if let url = item["url"].string.nonempty {
          target = "url:" + url
        } else if kind == "start" {
          target = "page:home"
        } else if blocks.contains(where: {
          Record($0).id == "old-" + kind && Record($0)["visible"].bool
        }) {
          target = "anchor:home:old-" + kind
        } else {
          continue
        }
        nav.append([
          "id": uid(), "label": item["title"].string.nonempty ?? names[kind] ?? "Start",
          "target": target,
        ])
      }
    }
    let page: Fields = ["id": "home", "slug": "", "name": "Startseite", "blocks": blocks]
    var result: Fields = [
      "format": 1, "type": "classic", "brand": creator.name, "style": style, "pages": [page],
      "nav": nav, "foot": [Fields](),
    ]
    let logo = theme["logo"]["media_id"].string
    if images.contains(logo) {
      result["logo"] = logo
      if theme["logo_is_svg"].bool {
        result["logoIsSvg"] = true
        result["logoColor"] = theme["logo_color"].string.nonempty
      }
    }
    return Self(site: result)
  }

  var nextSlug: String {
    let slugs = Set(root["pages"].array.map { $0["slug"].string })
    var slug = "social"
    var index = 2
    while slugs.contains(slug) {
      slug = "social-\(index)"
      index += 1
    }
    return slug
  }
  var redundant: Set<String> {
    var keys = Set((root["nav"].array + root["foot"].array).map { $0["target"].string })
    for page in root["pages"].array {
      for b in page["blocks"].array {
        keys.insert(b["target"].string)
        keys.insert(b["secondTarget"].string)
        for link in b["items"].array { keys.insert(link["target"].string) }
      }
    }
    return Set(
      (root["pages"].array.first?["blocks"].array ?? []).filter {
        $0["kind"].string == "posts" && $0["visible"].bool && !$0["filter"].exists
          && $0["order"].string != "manual" && !keys.contains("anchor:home:" + $0.id)
      }.map(\.id))
  }
  struct Choice {
    var variant = "gallery"
    var subpage = false
    var name = "Social-Profil"
    var slug = "social"
    var keep = true
    var hide = true
  }
  func applying(_ c: Choice, creator: Record, images: [String]) -> Self {
    var result = self
    if !c.keep { result.style.merge(Self.palette(c.variant)) { _, new in new } }
    if position != nil {
      if social["variant"].string != c.variant {
        if !social["tabs"].array.contains(where: { $0["key"].string == c.variant }) {
          result.tabs.append(["key": c.variant])
        }
        result.profile["start"] = c.variant
        result.profile["variant"] = c.variant
      }
      result.block["visible"] = true
      return result
    }
    guard !pages.isEmpty else { return self }
    let pageID = Self.uid()
    var blocks = c.subpage ? [] : root["pages"].array[0]["blocks"].array.map(\.object)
    var b = Self.hero(creator: creator, images: images)
    if let index = blocks.firstIndex(where: {
      Record($0)["kind"].string == "hero" && Record($0)["visible"].bool
    }) {
      b = blocks.remove(at: index)
    }
    let keys =
      [c.variant] + Self.keys.filter { $0 != c.variant && ($0 != "club" || c.variant == "club") }
    var profile: Fields = [
      "variant": c.variant, "start": c.variant, "tabs": keys.map { ["key": $0] },
      "highlights": [String](), "ratio": "square", "columns": 3, "phoneColumns": 2,
    ]
    if !c.subpage && c.hide {
      let hide = redundant
      if !hide.isEmpty { profile["hiddenPosts"] = hide.sorted() }
      for i in blocks.indices where hide.contains(Record(blocks[i]).id) {
        blocks[i]["visible"] = false
      }
    }
    b["social"] = profile
    blocks.insert(b, at: 0)
    if c.subpage {
      let title = c.name.trimmingCharacters(in: .whitespacesAndNewlines)
      result.pages.append(["id": pageID, "name": title, "slug": c.slug, "blocks": blocks])
      var nav = root["nav"].array.map(\.object)
      nav.append(["id": Self.uid(), "label": title, "target": "page:" + pageID])
      result.site["nav"] = nav
    } else {
      result.pages[0]["blocks"] = blocks
    }
    return result
  }
  mutating func restoreHero() {
    guard let pos = position else { return }
    let hidden = Set(social["hiddenPosts"].array.map(\.string))
    var blocks = root["pages"].array[pos.page]["blocks"].array.map(\.object)
    blocks[pos.block].removeValue(forKey: "social")
    for i in blocks.indices
    where hidden.contains(Record(blocks[i]).id) && Record(blocks[i])["kind"].string == "posts" {
      blocks[i]["visible"] = true
    }
    pages[pos.page]["blocks"] = blocks
  }
  var validation: String? {
    guard root["format"].number == 1, root["pages"].array.first?.id == "home" else {
      return "Dieses Website-Format wird noch nicht unterstützt."
    }
    let pages = root["pages"].array
    let blocks = pages.flatMap { $0["blocks"].array }
    guard pages.count <= 32, root["nav"].array.count <= 32, blocks.count <= 250,
      pages.allSatisfy({ $0["blocks"].array.count <= 64 })
    else { return "Kein freier Platz für diese Seite oder diesen Abschnitt." }
    guard Set(pages.map { $0["slug"].string }).count == pages.count,
      pages.dropFirst().allSatisfy({
        !$0.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
          && $0["slug"].string.range(of: #"^[a-z0-9]+(-[a-z0-9]+)*$"#, options: .regularExpression)
            != nil
          && $0["slug"].string.count <= 60
      })
    else {
      return
        "Prüfe Seitennamen und Adresse. Verwende eine freie Adresse mit Kleinbuchstaben, Ziffern und Bindestrichen."
    }
    if let data = try? root.data(), data.count > 220000 {
      return "Die Website ist zu gross. Entferne einige Inhalte."
    }
    return nil
  }

  func publishingIssue(targets: [Record]) -> String? {
    if let error = validation { return error }
    let bg = root["style"]["bg"].string
    if Self.contrast(bg, root["style"]["ink"].string) < 4.5 {
      return "Text und Hintergrund brauchen mehr Kontrast."
    }
    if position == nil { return nil }
    let b = Record(block)
    if b["img"].exists && b["alt"].string.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      return "Ergänze eine Bildbeschreibung für das Titelbild."
    }
    if tabs.isEmpty
      || !social["tabs"].array.contains(where: { $0["key"].string == social["start"].string })
    {
      return "Wähle einen sichtbaren Startreiter."
    }
    let keys = Set(targets.map { $0["key"].string })
    if !highlights.allSatisfy(keys.contains) { return "Entferne nicht mehr verfügbare Highlights." }
    if let board = social["board"].string.nonempty, !keys.contains(board) {
      return "Wähle eine verfügbare Pinnwand."
    }
    if b["visible"].bool == false { return "Der Titelbereich ist ausgeblendet." }
    return nil
  }
}


#if os(iOS)
/// The editor and public profile follow the account language. Creator-authored strings remain verbatim.
struct SocialEditorWords {
  private let index: Int
  let social: SocialStrings
  init(_ language: String?) {
    let code = language ?? Locale.current.language.languageCode?.identifier ?? "de"
    index = ["de","en","es","fr","it","nl","pt"].firstIndex(of: String(code.prefix(2))) ?? 0
    social = SocialStrings(language)
  }
  subscript(_ source: String) -> String {
    guard index > 0, let labels = Self.labels[source], labels.count >= index else { return source }
    return labels[index - 1]
  }
  private static let labels: [String:[String]] = [
    "Lesbare Textfarbe übernehmen": ["Use a readable colour", "Usar un color legible", "Appliquer une couleur lisible", "Usa un colore leggibile", "Leesbare kleur kiezen", "Usar uma cor legível"],
    "Bildbeschreibung": ["Alt text", "Texto alternativo", "Texte alternatif", "Testo alternativo", "Alternatieve tekst", "Texto alternativo"],
    "Links": ["Links", "Enlaces", "Liens", "Link", "Links", "Ligações"],
    "Social-Profil": ["Social profile", "Perfil social", "Profil social", "Profilo social", "Sociaal profiel", "Perfil social"],
    "Vorlage wechseln": ["Social templates", "Plantillas sociales", "Modèles sociaux", "Modelli social", "Sociale sjablonen", "Modelos sociais"],
    "Fotos und Videos im Raster": ["Photos and videos in a grid", "Fotos y vídeos en cuadrícula", "Photos et vidéos en grille", "Foto e video in griglia", "Foto’s en video’s in een raster", "Fotos e vídeos em grelha"],
    "Beiträge zum Lesen und Anhören": ["Posts to read and listen to", "Publicaciones para leer y escuchar", "Publications à lire et à écouter", "Post da leggere e ascoltare", "Berichten om te lezen en te beluisteren", "Publicações para ler e ouvir"],
    "Austausch auf der Pinnwand": ["Start with community discussions", "Empieza con debates en el foro", "Les discussions au premier plan", "Inizia con le discussioni del forum", "Discussies in de spotlight", "Começa com debates no fórum"],
    "Startseite": ["Home page", "Página de inicio", "Accueil", "Pagina iniziale", "Startpagina", "Página inicial"],
    "Neue Unterseite": ["New subpage", "Nueva subpágina", "Nouvelle sous-page", "Nuova sottopagina", "Nieuwe subpagina", "Nova subpágina"],
    "Platzierung": ["Placement", "Ubicación", "Emplacement", "Posizione", "Plaatsing", "Localização"],
    "Seitenname": ["Page name", "Nombre de página", "Nom de la page", "Nome della pagina", "Paginanaam", "Nome da página"],
    "Webadresse": ["Web address", "Dirección web", "Adresse web", "Indirizzo web", "Webadres", "Endereço web"],
    "Bisheriges Design behalten": ["Keep current design", "Conservar diseño actual", "Conserver le design actuel", "Mantieni il design attuale", "Huidig ontwerp behouden", "Manter o design atual"],
    "Die neuen Farben und Schriften gelten für alle Seiten deiner Website.": ["The template colours and font apply to every page.", "Los colores y la fuente se aplican a todo el sitio.", "Les couleurs et la police s’appliquent à toutes les pages.", "Colori e carattere si applicano a tutte le pagine.", "Kleuren en lettertype gelden voor alle pagina’s.", "As cores e o tipo de letra aplicam-se a todas as páginas."],
    "Doppelte Beitragslisten ausblenden": ["Hide previous post lists", "Ocultar listas de publicaciones anteriores", "Masquer les anciennes listes de publications", "Nascondi gli elenchi dei post precedenti", "Eerdere berichtenlijsten verbergen", "Ocultar listas de publicações anteriores"],
    "Die Startseite bleibt erhalten. Die neue Unterseite erscheint im Menü.": ["The home page stays in place. The new page is added to the menu.", "La página de inicio se mantiene y la nueva se añade al menú.", "L’accueil reste en place. La nouvelle page rejoint le menu.", "La pagina iniziale resta e la nuova pagina viene aggiunta al menu.", "De startpagina blijft staan. De nieuwe pagina komt in het menu.", "A página inicial mantém-se e a nova página aparece no menu."],
    "In Entwurf übernehmen": ["Apply to draft", "Aplicar al borrador", "Appliquer au brouillon", "Applica alla bozza", "Toepassen op concept", "Aplicar ao rascunho"],
    "Abbrechen": ["Cancel", "Cancelar", "Annuler", "Annulla", "Annuleren", "Cancelar"],
    "Vorschau": ["Preview", "Vista previa", "Aperçu", "Anteprima", "Voorbeeld", "Pré-visualização"],
    "Klassischen Titelbereich verwenden": ["Use classic header", "Usar cabecera clásica", "Utiliser l’en-tête classique", "Usa intestazione classica", "Klassieke kop gebruiken", "Usar cabeçalho clássico"],
    "Reiter und Sichtbarkeit": ["Tabs and order", "Pestañas y orden", "Onglets et ordre", "Schede e ordine", "Tabbladen en volgorde", "Separadores e ordem"],
    "Startreiter": ["Default tab", "Pestaña inicial", "Onglet par défaut", "Scheda iniziale", "Starttabblad", "Separador inicial"],
    "Eigener Name": ["Custom name", "Nombre personalizado", "Nom personnalisé", "Nome personalizzato", "Eigen naam", "Nome personalizado"],
    "Sichtbarkeit": ["Visible to", "Visible para", "Visible par", "Visibile a", "Zichtbaar voor", "Visível para"],
    "Alle": ["Everyone", "Todos", "Tout le monde", "Tutti", "Iedereen", "Todos"],
    "Follower und Mitglieder": ["Followers and members", "Seguidores y miembros", "Abonnés et membres", "Follower e membri", "Volgers en leden", "Seguidores e membros"],
    "Mitglieder": ["Members only", "Solo miembros", "Membres uniquement", "Solo membri", "Alleen leden", "Só membros"],
    "Für leere oder gesperrte Bereiche entfällt der Reiter. Die bisherigen Zugangsregeln gelten weiterhin.": ["Empty tabs disappear automatically. Content access rules still apply.", "Las pestañas vacías se ocultan. Se mantienen los permisos de los contenidos.", "Les onglets vides sont masqués. Les droits des contenus restent en vigueur.", "Le schede vuote si nascondono. I permessi dei contenuti restano validi.", "Lege tabbladen verdwijnen vanzelf. Toegangsregels voor de inhoud blijven gelden.", "Os separadores vazios ficam ocultos. As regras de acesso mantêm-se."],
    "Weitere Bereiche": ["Add tab", "Añadir pestaña", "Ajouter un onglet", "Aggiungi scheda", "Tabblad toevoegen", "Adicionar separador"],
    "Ausblenden": ["Hide", "Ocultar", "Masquer", "Nascondi", "Verbergen", "Ocultar"],
    "Profil anzeigen": ["Show", "Mostrar", "Afficher", "Mostra", "Tonen", "Mostrar"],
    "Sammlungen": ["Featured collections", "Colecciones destacadas", "Collections en vedette", "Raccolte in evidenza", "Uitgelichte collecties", "Coleções em destaque"],
    "Sammlung nicht mehr verfügbar": ["No longer available", "Ya no disponible", "Indisponible", "Non più disponibile", "Niet meer beschikbaar", "Indisponível"],
    "Pinnwand": ["Club forum", "Foro del club", "Forum du club", "Forum del club", "Clubforum", "Fórum do clube"],
    "Erstes zugängliches Forum": ["First available forum", "Primer foro disponible", "Premier forum disponible", "Primo forum disponibile", "Eerste beschikbare forum", "Primeiro fórum disponível"],
    "Lege zuerst im Studio ein Forum an.": ["Set up a forum for your club.", "Configura un foro para tu club.", "Créez un forum pour le club.", "Crea un forum per il club.", "Maak een forum voor je club.", "Cria um fórum para o clube."],
    "Teilen": ["Show share button", "Mostrar Compartir", "Afficher le bouton Partager", "Mostra il pulsante Condividi", "Deelknop tonen", "Mostrar botão de partilha"],
    "Mitgliedschaft": ["Show join button", "Mostrar botón para unirse", "Afficher le bouton d’adhésion", "Mostra il pulsante di iscrizione", "Lidmaatschapsknop tonen", "Mostrar botão de adesão"],
    "Galerie": ["Image grid", "Cuadrícula de imágenes", "Grille d’images", "Griglia immagini", "Afbeeldingsraster", "Grelha de imagens"],
    "Format": ["Aspect ratio", "Relación de aspecto", "Format d’image", "Formato immagine", "Beeldverhouding", "Formato de imagem"],
    "Bildausschnitte": ["Crop by post", "Recorte por publicación", "Cadrage par publication", "Ritaglio per post", "Uitsnede per bericht", "Recorte por publicação"],
    "Horizontal": ["Horizontal", "Horizontal", "Horizontal", "Orizzontale", "Horizontaal", "Horizontal"],
    "Vertikal": ["Vertical", "Vertical", "Vertical", "Verticale", "Verticaal", "Vertical"],
    "Zurücksetzen": ["Reset crop", "Restablecer recorte", "Réinitialiser le cadrage", "Reimposta ritaglio", "Uitsnede herstellen", "Repor recorte"],
    "100 Ausschnitte gespeichert. Setze einen zurück, bevor du einen neuen anlegst.": ["100 crops saved. Reset one to add another.", "Hay 100 recortes. Restablece uno para añadir otro.", "100 cadrages enregistrés. Réinitialisez-en un pour en ajouter un autre.", "100 ritagli salvati. Reimpostane uno per aggiungerne un altro.", "100 uitsneden opgeslagen. Herstel er één om een nieuwe toe te voegen.", "100 recortes guardados. Repõe um para adicionar outro."],
    "Keine Bilder": ["No posts have a preview image yet.", "Aún no hay publicaciones con imagen.", "Aucune publication avec aperçu pour le moment.", "Nessun post ha un’anteprima.", "Er zijn nog geen berichten met een afbeelding.", "Ainda não há publicações com imagem de pré-visualização."],
    "Dieses Profil ist für die Auswahl ausgeblendet": ["This page is unavailable for the selected role. The preview shows the home page.", "Esta página no está disponible para este rol. Se muestra el inicio.", "Cette page est inaccessible à ce rôle. L’aperçu affiche l’accueil.", "Pagina non disponibile per questo ruolo. L’anteprima mostra la pagina iniziale.", "Deze pagina is niet beschikbaar voor de gekozen rol. Je ziet de startpagina.", "Esta página não está disponível para o perfil escolhido. A pré-visualização mostra a página inicial."],
    "Titelbild": ["Cover image", "Imagen de portada", "Image de couverture", "Copertina", "Omslagafbeelding", "Imagem de capa"],
    "Profilbild": ["Profile picture", "Foto de perfil", "Photo de profil", "Foto del profilo", "Profielfoto", "Foto de perfil"],
    "Folgen": ["Show follow button", "Mostrar botón de seguir", "Afficher le bouton Suivre", "Mostra pulsante Segui", "Volgknop tonen", "Mostrar botão Seguir"],
    "Nachricht": ["Show message button", "Mostrar botón de mensaje", "Afficher le bouton Message", "Mostra pulsante Messaggio", "Berichtknop tonen", "Mostrar botão de mensagem"],
    "Aktionen": ["Contact buttons", "Botones de contacto", "Boutons de contact", "Pulsanti di contatto", "Contactknoppen", "Botões de contacto"],
    "Titelbereich": ["Name and bio", "Nombre y biografía", "Nom et bio", "Nome e biografia", "Naam en bio", "Nome e biografia"],
    "Name": ["Profile name", "Nombre del perfil", "Nom du profil", "Nome del profilo", "Profielnaam", "Nome do perfil"],
    "Kurzbeschreibung": ["Short bio", "Biografía breve", "Courte bio", "Breve biografia", "Korte bio", "Biografia curta"],
    "Zusatzzeile": ["Tagline", "Antetítulo", "Surtitre", "Occhiello", "Boventitel", "Antetítulo"],
    "Beiträge suchen": ["Search", "Buscar", "Rechercher", "Cerca", "Zoeken", "Pesquisar"],
    "Zurück": ["Previous", "Anterior", "Précédent", "Indietro", "Vorige", "Anterior"],
    "Profil gestalten": ["Customize profile", "Personalizar perfil", "Personnaliser le profil", "Personalizza profilo", "Profiel aanpassen", "Personalizar perfil"],
    "Vorschau nach Zielgruppe": ["Preview as a visitor or member", "Vista previa por audiencia", "Aperçu selon le public", "Anteprima per pubblico", "Voorbeeld per doelgroep", "Pré-visualizar por público"],
    "Vorschau im Entwurf": ["Draft preview", "Vista previa del borrador", "Aperçu du brouillon", "Anteprima della bozza", "Conceptvoorbeeld", "Pré-visualização do rascunho"],
    "Bilder, Name und Links": ["Images, name and links", "Imágenes, nombre y enlaces", "Images, nom et liens", "Immagini, nome e link", "Afbeeldingen, naam en links", "Imagens, nome e ligações"],
    "Farben und Layout": ["Colors and layout", "Colores y diseño", "Couleurs et disposition", "Colori e layout", "Kleuren en indeling", "Cores e disposição"],
    "Highlights und Club": ["Highlights and club", "Destacados y club", "À la une et club", "In evidenza e club", "Hoogtepunten en club", "Destaques e clube"],
    "Veröffentlichen": ["Publish", "Publicar", "Publier", "Pubblica", "Publiceren", "Publicar"],
    "Website veröffentlichen": ["Publish website", "Publicar sitio web", "Publier le site", "Pubblica sito", "Website publiceren", "Publicar site"],
    "Entwurf sichern": ["Save draft", "Guardar borrador", "Enregistrer le brouillon", "Salva bozza", "Concept opslaan", "Guardar rascunho"],
    "Sichern": ["Save", "Guardar", "Enregistrer", "Salva", "Opslaan", "Guardar"],
    "Fertig": ["Done", "Listo", "Terminé", "Fine", "Gereed", "Concluído"],
    "Vorlagen und Verlauf": ["Templates and history", "Plantillas e historial", "Modèles et historique", "Modelli e cronologia", "Sjablonen en geschiedenis", "Modelos e histórico"],
    "Eigene Vorlage sichern": ["Save as a template", "Guardar como plantilla", "Enregistrer comme modèle", "Salva come modello", "Opslaan als sjabloon", "Guardar como modelo"],
    "Meine Vorlagen": ["My templates", "Mis plantillas", "Mes modèles", "I miei modelli", "Mijn sjablonen", "Os meus modelos"],
    "Frühere Versionen": ["Previous versions", "Versiones anteriores", "Versions précédentes", "Versioni precedenti", "Eerdere versies", "Versões anteriores"],
    "Klassische Seite aktivieren": ["Activate classic page", "Activar página clásica", "Activer la page classique", "Attiva pagina classica", "Klassieke pagina activeren", "Ativar página clássica"],
    "Löschen": ["Delete", "Eliminar", "Supprimer", "Elimina", "Verwijderen", "Eliminar"],
    "Vorschau als": ["Preview as", "Ver como", "Voir en tant que", "Vedi come", "Bekijken als", "Ver como"],
    "Gast": ["Guest", "Invitado", "Visiteur", "Ospite", "Gast", "Visitante"],
    "Follower": ["Follower", "Seguidor", "Abonné", "Follower", "Volger", "Seguidor"],
    "Handy": ["Phone", "Móvil", "Mobile", "Telefono", "Telefoon", "Telemóvel"],
    "Desktop": ["Desktop", "Escritorio", "Ordinateur", "Computer", "Desktop", "Computador"],
    "Aus Fotos wählen": ["Choose from Photos", "Elegir en Fotos", "Choisir dans Photos", "Scegli da Foto", "Kiezen uit Foto’s", "Escolher em Fotografias"],
    "Beschriftung": ["Label", "Etiqueta", "Libellé", "Etichetta", "Label", "Rótulo"],
    "Link hinzufügen": ["Add link", "Añadir enlace", "Ajouter un lien", "Aggiungi link", "Link toevoegen", "Adicionar ligação"],
    "Hintergrund": ["Background", "Fondo", "Arrière-plan", "Sfondo", "Achtergrond", "Fundo"],
    "Akzent": ["Accent", "Acento", "Accent", "Accento", "Accent", "Destaque"],
    "Schrift": ["Font", "Fuente", "Police", "Carattere", "Lettertype", "Tipo de letra"],
    "Eckenradius": ["Corner radius", "Radio de esquinas", "Rayon des coins", "Raggio angoli", "Hoekradius", "Raio dos cantos"],
    "Abstand": ["Spacing", "Espaciado", "Espacement", "Spaziatura", "Afstand", "Espaçamento"],
    "Quadratisch": ["Square", "Cuadrado", "Carré", "Quadrato", "Vierkant", "Quadrado"],
    "Hochformat": ["Portrait", "Vertical", "Portrait", "Verticale", "Staand", "Vertical"],
    "Reihenfolge": ["Order", "Orden", "Ordre", "Ordine", "Volgorde", "Ordem"],
    "Reiter": ["Tabs", "Pestañas", "Onglets", "Schede", "Tabbladen", "Separadores"],
    "Club-Reiter hinzufügen": ["Add Club tab", "Añadir pestaña Club", "Ajouter l’onglet Club", "Aggiungi scheda Club", "Tabblad Club toevoegen", "Adicionar separador Clube"],
    "Noch keine Sammlungen.": ["No collections yet.", "Aún no hay colecciones.", "Pas encore de collections.", "Nessuna raccolta.", "Nog geen collecties.", "Ainda não há coleções."],
    "Die gesamte Website einschliesslich aller Änderungen aus dem Entwurf wird sichtbar. Die bisherige Version bleibt wiederherstellbar.": ["The whole website including all draft changes becomes visible. You can restore the previous version.", "Se publicará toda la web con los cambios del borrador. Puedes restaurar la versión anterior.", "L’ensemble du site et les changements du brouillon seront publiés. Vous pourrez restaurer la version précédente.", "L’intero sito con le modifiche della bozza sarà pubblico. La versione precedente resta disponibile.", "De hele website met de conceptwijzigingen wordt zichtbaar. Je kunt de vorige versie herstellen.", "Todo o site, incluindo as alterações do rascunho, ficará visível. Podes restaurar a versão anterior."],
    "Die klassische Seite ersetzt die öffentliche Website sofort. Ein gespeicherter Entwurf bleibt erhalten.": ["The classic page immediately replaces the public site. Saved drafts are kept.", "La página clásica reemplaza la web pública de inmediato. Se conserva el borrador guardado.", "La page classique remplace immédiatement le site public. Le brouillon enregistré est conservé.", "La pagina classica sostituisce subito il sito pubblico. La bozza salvata resta disponibile.", "De klassieke pagina vervangt direct de openbare website. Je opgeslagen concept blijft behouden.", "A página clássica substitui o site público de imediato. O rascunho guardado é mantido."],
    "Vorschau mit sichtbaren Inhalten. Aktionen, Käufe und Nachrichten sind deaktiviert.": ["Preview only. Actions, purchases and messaging are disabled.", "Solo vista previa. Acciones, compras y mensajes desactivados.", "Aperçu uniquement. Les actions, achats et messages sont désactivés.", "Solo anteprima. Azioni, acquisti e messaggi sono disattivati.", "Alleen voorbeeld. Acties, aankopen en berichten zijn uitgeschakeld.", "Pré-visualização. Ações, compras e mensagens desativadas."],
    "2 Spalten": ["2 columns", "2 columnas", "2 colonnes", "2 colonne", "2 kolommen", "2 colunas"],
    "3 Spalten": ["3 columns", "3 columnas", "3 colonnes", "3 colonne", "3 kolommen", "3 colunas"],
    "4 Spalten": ["4 columns", "4 columnas", "4 colonnes", "4 colonne", "4 kolommen", "4 colunas"],
  ]
}
#endif

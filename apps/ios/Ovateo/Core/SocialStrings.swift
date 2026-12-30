import Foundation

struct SocialStrings {
    private static let languages = ["de", "en", "es", "fr", "it", "nl", "pt"]
    private static let labels: [String: [String]] = [
        "gallery": ["Galerie", "Gallery", "Galería", "Galerie", "Galleria", "Galerij", "Galeria"],
        "feed": ["Feed", "Feed", "Publicaciones", "Fil", "Feed", "Feed", "Feed"],
        "club": ["Club", "Club", "Club", "Club", "Club", "Club", "Clube"],
        "events": ["Termine", "Events", "Eventos", "Événements", "Eventi", "Agenda", "Eventos"],
        "chat": ["Chat", "Chat", "Chat", "Chat", "Chat", "Chat", "Chat"],
        "shop": ["Shop", "Shop", "Tienda", "Boutique", "Negozio", "Winkel", "Loja"],
        "courses": ["Kurse", "Courses", "Cursos", "Cours", "Corsi", "Cursussen", "Cursos"],
        "membership": ["Mitgliedschaft", "Membership", "Suscripción", "Abonnement", "Abbonamento", "Lidmaatschap", "Subscrição"],
        "live": ["Live", "Live", "En directo", "En direct", "In diretta", "Live", "Em direto"],
        "share": ["Profil teilen", "Share profile", "Compartir perfil", "Partager le profil", "Condividi profilo", "Profiel delen", "Partilhar perfil"],
        "edit": ["Seite bearbeiten", "Edit page", "Editar página", "Modifier la page", "Modifica pagina", "Pagina bewerken", "Editar página"],
        "retry": ["Erneut versuchen", "Retry", "Reintentar", "Réessayer", "Riprova", "Opnieuw proberen", "Tentar novamente"],
        "sections": ["Profilbereiche", "Profile sections", "Secciones del perfil", "Rubriques du profil", "Sezioni del profilo", "Profielonderdelen", "Secções do perfil"],
        "highlights": ["Highlights", "Highlights", "Destacados", "À la une", "In evidenza", "Uitgelicht", "Destaques"],
        "failed": ["Weitere Beiträge konnten nicht geladen werden.", "Could not load more posts.", "No se pudieron cargar más publicaciones.", "Impossible de charger plus de publications.", "Impossibile caricare altri post.", "Meer berichten laden is mislukt.", "Não foi possível carregar mais publicações."],
        "setup": ["Veröffentliche deinen ersten Beitrag oder verbinde ein Forum.", "Publish your first post or connect a forum.", "Publica tu primera entrada o conecta un foro.", "Publiez votre premier message ou associez un forum.", "Pubblica il tuo primo post o collega un forum.", "Publiceer je eerste bericht of koppel een forum.", "Publica a tua primeira publicação ou associa um fórum."],
        "follow": ["Kostenlos folgen", "Follow for free", "Seguir gratis", "Suivre gratuitement", "Segui gratis", "Gratis volgen", "Seguir grátis"],
        "following": ["Folge ich", "Following", "Siguiendo", "Abonné·e", "Segui già", "Volgend", "A seguir"],
        "join": ["Mitglied werden", "Join", "Hazte miembro", "Devenir membre", "Abbonati", "Lid worden", "Aderir"],
        "manage": ["Mitgliedschaft verwalten", "Manage membership", "Gestionar suscripción", "Gérer mon abonnement", "Gestisci abbonamento", "Lidmaatschap beheren", "Gerir subscrição"],
        "message": ["Nachricht", "Message", "Mensaje", "Message", "Messaggio", "Bericht", "Mensagem"],
        "post": ["Beitrag erstellen", "Create post", "Crear publicación", "Créer une publication", "Crea post", "Bericht maken", "Criar publicação"],
        "more": ["Mehr", "More", "Más", "Plus", "Altro", "Meer", "Mais"],
        "empty": ["Noch keine Beiträge", "No posts yet", "Sin publicaciones", "Aucune publication", "Nessun post", "Nog geen berichten", "Sem publicações"],
        "login": ["Anmelden", "Sign in", "Iniciar sesión", "Connexion", "Accedi", "Inloggen", "Iniciar sessão"],
        "advert": ["Anzeige", "Ad", "Publicidad", "Publicité", "Pubblicità", "Advertentie", "Publicidade"],
        "pin": ["Angeheftet", "Pinned", "Fijado", "Épinglé", "In evidenza", "Vastgezet", "Fixado"],
        "open": ["Öffnen", "Open", "Abrir", "Ouvrir", "Apri", "Openen", "Abrir"],
    ]
    private let index: Int
    init(_ language: String?) {
        let code = language ?? Locale.current.language.languageCode?.identifier ?? "de"
        index = Self.languages.firstIndex(of: String(code.prefix(2))) ?? 0
    }
    subscript(key: String) -> String { Self.labels[key]?[index] ?? key }
}

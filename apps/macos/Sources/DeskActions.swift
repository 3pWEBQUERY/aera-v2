import Foundation

extension DeskArea {
    var base: String { String(path.prefix { $0 != "?" }) }
    var dated: Bool { ["/analytics", "/analytics/forums", "/link-page/stats", "/admin/metrics"].contains(base) }
    var recordPath: String {
        switch base {
        case "/team": "/team/members"
        case "/comments": "/comments"
        default: base
        }
    }
    var newTitle: String? {
        switch base {
        case "/team": "Teammitglied einladen"
        case "/admin/users": "Konto erstellen"
        case "/admin/system-messages": "Systemmeldung verfassen"
        case "/admin/moderation-actions": "Massnahme ergreifen"
        case "/admin/fee-rules": "Gebührenregel erstellen"
        case "/broadcasts": "Rundnachricht verfassen"
        case "/creators/me/highlights": "Highlights erstellen"
        case "/posts": "Beitrag erstellen"
        case "/exports": "Export starten"
        case "/domains": "Domain verbinden"
        case "/imports": "Import starten"
        case "/splits": "Umsatz teilen"
        case "/recommendations": "Empfehlung erstellen"
        case "/collections", "/pricing-templates", "/promo-codes", "/tiers", "/guest-posts", "/bundles", "/courses",
            "/products", "/retention/loyalty", "/automations", "/inbox/templates", "/request-types", "/booking-types",
            "/group-sessions", "/alert-widgets", "/overlay-widgets", "/creators/me/avatar-packs", "/funding-goals",
            "/campaigns",
            "/tracking-links", "/segments", "/forums", "/link-pages":
            "Neu erstellen"
        default: nil
        }
    }
    func topActions(_ data: Record) -> [StudioAction] {
        var actions: [StudioAction] = []
        func add(
            _ title: String, _ method: String, _ route: String? = nil, _ seed: Record = Record(), _ warning: String? = nil
        ) {
            let target = route ?? path
            let template = String(target.prefix { $0 != "?" })
            actions.append(
                StudioAction(
                    title: title, operation: method + " " + template, path: target,
                    seed: seed, message: warning, destructive: method == "delete"))
        }
        if let newTitle, base != "/team" || !data["limit"].exists || data.items.count < data["limit"].number {
            let warn = [
                "/broadcasts": "Nachricht an den gewählten Empfängerkreis senden oder einplanen?",
                "/team": "Einladung an diese E-Mail-Adresse senden?", "/admin/users": "Konto mit diesen Angaben erstellen?",
                "/admin/system-messages": "Meldung für die ausgewählte Zielgruppe veröffentlichen?",
                "/admin/fee-rules": "Neue Gebühren verbindlich festlegen?",
                "/splits": "Vereinbarung zur Umsatzteilung anbieten?",
                "/admin/moderation-actions": "Diese Massnahme jetzt durchsetzen?",
            ][base]
            let seed = base == "/forums" ? Record(["kind": path.contains("chat") ? "chat" : "forum"]) : Record()
            add(newTitle, "post", recordPath, seed, warn)
        }
        switch base {
        case "/creators/me", "/creators/me/theme", "/pages/home", "/pages/links":
            add("Bearbeiten", "patch", nil, data)
        case "/shop/settings": add("Versand einrichten", "put", nil, data["config"])
        case "/creators/me/translation", "/retention/win-back", "/retention/offers", "/retention/welcome",
            "/inbox/settings", "/fan-referral-program", "/booking-settings":
            add("Bearbeiten", "put", nil, data)
            if base == "/booking-settings" {
                add("Kalender anbinden", "put", "/booking-settings/calendar")
                add(
                    "Kalenderlink erzeugen", "post", "/booking-settings/feed", Record(), "Bestehenden Kalenderlink ersetzen?"
                )
                if data["feed_active"].bool { add("Link deaktivieren", "delete", "/booking-settings/feed") }
            }
        case "/wishlist":
            add("Wunsch hinzufügen", "post", "/wishlist/items")
            add("Importieren", "post", "/wishlist/import")
            add("Einstellungen", "put", "/wishlist/settings", data)
        case "/link-page/requests": add("Alle als gelesen markieren", "post", "/link-page/requests/read")
        case "/payout-account":
            if !data["country"].exists {
                add("Auszahlung einrichten", "post")
            } else {
                add("Auszahlungsrhythmus", "patch", nil, data, "Rhythmus der Auszahlungen ändern?")
                add("Bei Stripe verifizieren", "post", "/payout-account/link")
            }
        case "/stream-messages":
            add("Einstellungen", "put", "/stream-messages/settings", data["settings"])
            add("Moderationslink", "post", "/stream-messages/moderator-link", Record(), "Bisherigen Link ersetzen?")
            add("Moderationslink sperren", "delete", "/stream-messages/moderator-link")
        case "/episodes/studio":
            add("Folge erstellen", "post", "/episodes/save", Record(["publish": false]))
            add("Vorlage auswählen", "post", "/episodes/template")
        case "/ecosystem/studio":
            add("Mediakit bearbeiten", "put", "/ecosystem/setup", data["setup"])
            add("Werbung kennzeichnen", "put", "/ecosystem/disclosure")
            add(
                "Zugang erstellen", "post", "/extensions/create", Record(),
                "Der neue Zugang darf die ausgewählten Daten lesen.")
        case "/discord":
            if data["server"].exists {
                add("Rollen zuordnen", "put", "/discord/roles", data["server"])
                add("Verbindung trennen", "delete")
            }
        case "/admin/users":
            add(
                "Supportzugriff starten", "post", "/admin/support-sessions", Record(),
                "Dieser zeitlich begrenzte Lesezugriff wird protokolliert.")
        case "/posts":
            add("Mehrere Beiträge ändern", "patch", nil, Record(), "Änderungen auf alle ausgewählten Beiträge anwenden?")
        case "/forums": add("Reihenfolge", "put", "/forums/order", Record(["forum_ids": data.items.map(\.id)]))
        default: break
        }
        return actions
    }

    func rowID(_ row: Record) -> String {
        switch base {
        case "/members": row["user_id"].string
        case "/admin/payments": row["payment"].id
        case "/passes": String(row["hours"].number)
        case "/link-pages": row["slug"].string
        case "/admin/feature-flags", "/creators/me/features": row["key"].string
        case "/comments": row["comment"].id
        default: row.id
        }
    }

    func details(_ row: Record) -> String? {
        let id = rowID(row).segment
        guard !id.isEmpty else { return nil }
        switch base {
        case "/posts": return base + "/" + id + "/draft"
        case "/courses", "/products", "/members", "/requests", "/bookings", "/group-sessions", "/broadcasts",
            "/imports", "/creators/me/highlights", "/admin/creators", "/admin/users", "/admin/reports", "/domains":
            return base + "/" + id
        default: return nil
        }
    }

    func rowActions(_ row: Record, detail: Record) -> [StudioAction] {
        let id = rowID(row).segment
        guard !id.isEmpty else { return [] }
        let endpoint = recordPath + "/" + id
        let template = recordPath + "/:id"
        let status = row["status"].string.nonempty ?? detail["status"].string
        var actions = [StudioAction]()
        func add(
            _ name: String, _ method: String = "post", _ suffix: String = "", _ seed: Record = Record(),
            _ message: String? = nil, risky: Bool = false
        ) {
            actions.append(
                StudioAction(
                    title: name, operation: method + " " + template + suffix, path: endpoint + suffix,
                    seed: seed, message: message, destructive: risky || method == "delete"))
        }
        func standalone(_ name: String, _ route: String, _ seed: Record, _ warning: String) {
            actions.append(StudioAction(title: name, operation: "post " + route, path: route, seed: seed, message: warning))
        }
        var source = detail
        if base == "/comments" { source = row["comment"] }
        if base == "/admin/users" { source = Record(detail.object.merging(detail["user"].object) { _, v in v }) }
        if base == "/admin/reports" {
            source = detail["report"]
            guard ["open", "in_review"].contains(source["status"].string) else { return [] }
        }
        let mutable =
            !["/posts", "/broadcasts"].contains(base) || ["draft", "scheduled", "queued", "published"].contains(status)
        if mutable && StudioAction.catalog["patch " + template].exists {
            let prompt = [
                "/shop/orders": "Versandstatus und Sendungsverfolgung aktualisieren?",
                "/admin/users": "Kontodaten dieser Person ändern?",
                "/creators/me/features": "Sichtbarkeit dieser Funktion ändern?",
                "/team": "Zugriffsrechte für dieses Teammitglied ändern?",
            ][base]
            add(base == "/shop/orders" ? "Versand aktualisieren" : "Bearbeiten", "patch", "", source, prompt)
        }
        if mutable && StudioAction.catalog["put " + template].exists {
            let prompt =
                base == "/broadcasts"
                ? "Nachricht an den gewählten Empfängerkreis senden oder einplanen?"
                : base == "/admin/feature-flags" ? "Diesen Schalter für die Plattform ändern?" : nil
            add("Bearbeiten", "put", "", source, prompt)
        }
        switch base {
        case "/posts":
            if ["draft", "scheduled"].contains(status) {
                add(
                    "Veröffentlichen", "post", "/publish", Record(),
                    "Ohne Termin erscheint der Beitrag sofort. Jetzt bestätigen?")
            }
            if status == "scheduled" { add("Planung aufheben", "post", "/unschedule") }
            if status == "published" {
                add("Archivieren", "post", "/archive")
                add(row["pinned"].bool ? "Lösen" : "Anheften", row["pinned"].bool ? "delete" : "put", "/pin")
            }
            if status == "archived" { add("Wiederherstellen", "post", "/restore") }
        case "/members":
            add("Notiz hinzufügen", "post", "/notes")
            add("Zugang gewähren", "post", "/access", Record(), "Zugang kostenlos freischalten?")
        case "/courses":
            add("Modul erstellen", "post", "/modules")
            add("Lektion erstellen", "post", "/lessons")
            let modules = detail["modules"].array.map {
                ["id": $0.id, "lesson_ids": $0["lessons"].array.map(\.id)] as [String: Any]
            }
            add("Reihenfolge", "put", "/order", Record(["modules": modules]))
        case "/bundles": add("Partner einladen", "post", "/partners", Record(), "Diese Umsatzbeteiligung anbieten?")
        case "/products" where row["kind"].string == "license_key":
            add("Schlüssel hinzufügen", "post", "/license-keys")
            add("Ungenutzte Schlüssel löschen", "delete", "/license-keys")
        case "/requests":
            if status == "open" { add("Annehmen", "post", "/accept") }
            if ["open", "accepted"].contains(status) {
                add("Ablehnen", "post", "/decline", Record(), "Anfrage ablehnen und Rückzahlung auslösen?", risky: true)
            }
            if status == "accepted" { add("Liefern", "post", "/deliver", Record(), "Antwort verbindlich zustellen?") }
        case "/bookings", "/group-sessions":
            if base == "/bookings" { add("Verschiebung anfragen", "post", "/ask-to-move") }
            if !["completed", "canceled"].contains(status) {
                add(
                    "Absagen", "post", "/cancel", Record(), "Termin absagen und betroffene Teilnehmer informieren?",
                    risky: true)
            }
        case "/team" where ["invited", "expired"].contains(status):
            add("Erneut einladen", "post", "/invite", Record(), "Einladung erneut senden?")
        case "/payments", "/admin/payments":
            let payment = base == "/admin/payments" ? row["payment"] : row
            if ["succeeded", "partially_refunded"].contains(payment["status"].string),
               AdminDecision.remaining(payment) > 0 {
                add("Erstattung", "post", "/refund", payment, "Erstattung verbindlich auslösen?", risky: true)
            }
        case "/domains", "/integrations": add("Verbindung prüfen", "post", "/check")
        case "/recommendations": add("Annehmen", "post", "/accept")
        case "/guest-posts": add("Zur Überarbeitung", "post", "/return")
        case "/link-page/bookings": add("Stornieren", "post", "/cancel", Record(), "Buchung stornieren?", risky: true)
        case "/imports":
            add(
                "Einladungen versenden", "post", "/invite", Record(), "Einladungen an die ausgewählten Mitglieder versenden?"
            )
        case "/alert-events": add("Wiederholen", "post", "/repeat")
        case "/alert-widgets", "/overlay-widgets":
            if base == "/alert-widgets" { add("Test auslösen", "post", "/test") }
            add("Quelladresse erneuern", "post", "/rotate-token", Record(), "Die bisherige Adresse wird ungültig.")
        case "/stream-messages": add("Moderieren", "post", "/decision")
        case "/episodes/studio":
            let prior: [String: Any] = ["id": row.id, "version": row["version"].number]
            standalone(
                "Folge bearbeiten", "/episodes/save",
                Record(["content": row["content"].raw, "prior": prior, "publish": row["published"].bool]),
                "Geänderte Folge sichern?")
            standalone("Live steuern", "/episodes/control", Record(prior), "Gewählte Aktion für diese Folge ausführen?")
        case "/wishlist":
            if row["raised_minor"].number + row["reserved_minor"].number == 0 {
                standalone("Wunsch bearbeiten", "/wishlist/items", row, "Wunsch aktualisieren?")
            }
            standalone("Organisieren", "/wishlist/organize", row, "Gewählte Änderung an diesem Wunsch durchführen?")
        case "/admin/users":
            let own = detail["own"].bool
            let staff = source["role"].exists
            let suspended = source["status"].string == "suspended"
            if !own && (staff || AdminDecision.canGrant(source)) {
                add("Rolle ändern", "put", "/role", source, "Plattformberechtigungen ändern?")
            }
            if !suspended {
                add(own ? "Andere Sitzungen beenden" : "Sitzungen beenden", "post", "/sign-out", Record(),
                    own ? "Auf allen anderen Geräten abmelden?" : "Diese Person auf allen Geräten abmelden?", risky: true)
            }
            guard !own && !staff else { break }
            if suspended {
                add("Entsperren", "post", "/unsuspend")
            } else {
                add("Sperren", "post", "/suspend", Record(), "Dieses Konto sperren?", risky: true)
            }
            if source["deletion"].exists {
                if source["deletion"]["status"].string == "scheduled" {
                    add("Löschung aufheben", "delete", "/deletion")
                }
            } else {
                add(
                    "Konto löschen", "post", "/deletion", Record(), "Löschung dieses Kontos verbindlich beauftragen?",
                    risky: true)
            }
        case "/admin/creators" where !detail["own"].bool && detail["published_at"].exists:
            add("Prüfung abschliessen", "post", "/review", detail["creator"], "Prüfentscheidung speichern?")
        case "/admin/scans" where row["result"].string == "pending": add("Prüfergebnis", "post", "/decision")
        case "/admin/moderation-actions" where !row["lifted"].bool && row["action"].string != "lift":
            add("Aufheben", "post", "/lift", Record(["action": row["action"].string]), "Massnahme aufheben?")
        default: break
        }
        if StudioAction.catalog["delete " + template].exists {
            let name = row.name.nonempty ?? row.text("email", "label").nonempty ?? self.name
            add("Entfernen", "delete", "", Record(), "„" + name + "“ wirklich entfernen?")
        }
        return actions
    }
}

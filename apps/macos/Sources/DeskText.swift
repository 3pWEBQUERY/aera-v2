import SwiftUI

enum DeskText {
    static func label(_ key: String) -> String {
        let extra = [
            "min_months": "Mindestens so viele Monate", "at_risk": "Seltener aktiv", "query": "Name oder E-Mail",
            "purchase": "Einzelkauf", "none": "Keine", "any": "Mindestens einer", "applies_to": "Gültig für",
            "months": "Monate", "filter": "Filter", "rotate": "Adresse erneuern", "resume": "Fortsetzen",
            "skip": "Überspringen", "configure": "Gestalten", "test": "Test senden", "pause": "Pausieren",
        ]
        if let value = extra[key] { return value }
        if let title = labels[key] { return title }
        let words = key.replacingOccurrences(of: "_", with: " ")
        return words.prefix(1).uppercased() + words.dropFirst()
    }
    static let labels: [String: String] = {
        let pairs = """
            archived_at=Archiviert am|alt_text=Alternativtext|chapters=Kapitel|preview_seconds=Vorschau in Sekunden|starts_at_ms=Start in Millisekunden|ends_at_ms=Ende in Millisekunden|confirm=Angaben bestätigen|stand=Spielstand|input=Angaben|episode=Folge|career=Karriere|simulation=Simulation|guest_lineup=Gastaufstellung|founders=Gründungsmitglieder|founder_limit=Maximale Gründerzahl|featured=Hervorheben|cover=Titelbild|duration=Dauer|terms=Bedingungen|season=Saison|outcome=Ergebnis|owner=Inhaber|created=Erstellt|member=Mitglied|pending_plan=Vorgemerkter Tarif|source_url=Quelladresse|rules_of_use=Nutzungsregeln|scopes=Berechtigungen|account_status=Kontostatus|challenge_goal=Ziel|show_stats=Statistik anzeigen|show_channels=Kanäle anzeigen|listed=Im Verzeichnis anzeigen|prior=Vorheriger Stand|templates=Vorlagen|to=An|reply=Antwort|other=Sonstiges|everyone=Alle|nobody=Niemand|paid_only=Nur bezahlt|drafts=Entwürfe|member_started=Mitgliedschaft beginnt|member_canceling=Mitgliedschaft gekündigt|member_ended=Mitgliedschaft endet|followed=Neuer Follower|purchased=Kauf|tipped=Trinkgeld|requested=Auf Wunsch|duplicate=Doppelbelastung|fraud=Betrug|withdrawal=Widerruf|approved=Genehmigt|rejected=Abgelehnt|dismissed=Zurückgewiesen|in_review=In Prüfung|archive=Archivieren|restore=Wiederherstellen|delete=Löschen|first=An den Anfang|up=Nach oben|down=Nach unten|image=Bild|video=Video|audio=Audio|details=Einzelheiten|description=Beschreibung
            name=Name|description=Beschreibung|created_at=Erstellt|updated_at=Aktualisiert|is_visible=Sichtbar|kind=Art|status=Status|members=Mitglieder|currency=Währung|user=Konto|enabled=Aktiv|home=Startseite|header=Kopfbereich|about=Über mich|settings=Einstellungen|sections=Abschnitte|slug=Kurzadresse|url=Link|hostname=Domain|locale=Sprache|is_published=Veröffentlicht|source=Quelle|texts=Texte|text=Text|author=Autor|note=Notiz|notes=Notizen|message=Nachricht|messages=Nachrichten|answers=Antworten|phone=Telefon|email=E-Mail|display_name=Anzeigename|avatar_media_id=Profilbild|cover_media_id=Titelbild|image_media_id=Bild|logo_media_id=Logo|og_image_media_id=Vorschaubild|content=Inhalt|font=Schriftart|accent_color=Akzentfarbe|text_color=Textfarbe|background_color=Hintergrundfarbe|logo_color=Logofarbe|mode=Modus|social_links=Soziale Netzwerke|hide_platform_badge=Ovateo-Hinweis ausblenden|post_display=Beitragsansicht|preview_defaults=Vorschau-Vorgaben|post_defaults=Verkaufsvorgaben|podcast_enabled=Podcast anbieten|watermark_downloads=Downloads kennzeichnen|avatar_pack=Avatar-Paket|own_avatar_pack_id=Eigenes Avatar-Paket|retention_discount=Treuerabatt|bio=Biografie|title=Titel|label=Bezeichnung|seo_title=Suchmaschinentitel|seo_description=Suchmaschinenbeschreibung
            access=Zugang|access_hours=Zugang in Stunden|available_from=Verfügbar ab|trial_text=Text zur Probezeit|trial_days=Probetage|member_limit=Maximale Mitglieder|giftable=Als Geschenk anbieten|benefits=Vorteile|prices=Preise|price=Preis|image_placement=Bildposition|image_crop=Bildausschnitt|billing_interval=Zahlungsrhythmus|amount_minor=Betrag|suggested_minor=Vorschlag|model=Preismodell|fixed=Festpreis|pay_what_you_want=Freier Betrag|month=Monat|year=Jahr|once=Einmalig|draft=Entwurf|published=Veröffentlicht|archived=Archiviert|public=Öffentlich|follower=Follower|tier=Mitgliedsstufe|purchase=Einzelkauf|tier_id=Stufe|tier_ids=Stufen|course_id=Kurs|course_ids=Kurse|post_id=Beitrag|post_ids=Beiträge|product_id=Produkt|product_ids=Produkte|bundle_id=Paket|pass_id=Zeitpass|module_id=Modul|modules=Module|lessons=Lektionen|lesson_ids=Lektionen|quiz=Quiz|pass_percent=Bestehensgrenze in Prozent|question=Frage|questions=Fragen|correct=Richtig|release_days=Freigabe nach Tagen|release_at=Freigabe am|certificate=Zertifikat|file=Datei|file_bundle=Dateipaket|license_key=Lizenzschlüssel|physical=Versandprodukt|custom=Einzelanfertigung|keys=Lizenzschlüssel|media=Medien|media_id=Medium|media_ids=Medien|file_media_id=Datei|file_media_ids=Dateien|show_file_details=Dateidetails zeigen|collection_ids=Sammlungen|series=Serie|collection=Sammlung|tags=Schlagwörter|blocks=Inhaltsblöcke|paragraph=Absatz|heading=Überschrift|quote=Zitat|list=Liste|level=Ebene|ordered=Nummeriert|styles=Formatierung|paywall_start=Bezahlschranke öffnen|paywall_end=Bezahlschranke schliessen|is_locked=Geschützt|locked_visibility=Gesperrte Ansicht|blurred=Unscharf|title_only=Nur Titel|hidden=Ausgeblendet|pinned=Angeheftet|lock_message=Hinweis für gesperrte Inhalte|poll=Umfrage|options=Optionen|multiple_choice=Mehrfachauswahl|comments_enabled=Kommentare erlauben|send_as_email=Auch per E-Mail versenden|publish_at=Veröffentlichen am|send_at=Senden am|pricing_template_id=Preisvorlage|sales_rules=Verkaufsregeln|preview_settings=Vorschau|member_prices=Mitgliederpreise|percent_off=Rabatt in Prozent|free_after_days=Kostenlos nach Tagen|comments_buyers_only=Nur Käufer dürfen kommentieren
            rules=Regeln|roles=Rollen|role=Rolle|editorial=Redaktion|moderation=Moderation|inbox=Postfach|finance=Finanzen|invited=Eingeladen|title_public=Titel öffentlich|titles_public=Titel öffentlich|show_ranking=Rangliste anzeigen|auto=Automatische Moderation|approval=Freigabe erforderlich|read_aloud=Vorlesen|approve=Freigeben|scope=Geltungsbereich|share_bps=Umsatzanteil|fee_bps=Gebühr|item_kind=Angebotsart|item_ids=Angebote|payment=Zahlung|gross_minor=Brutto|creator_net_minor=Netto|refunded_minor=Erstattet|processing_fee_minor=Zahlungsgebühr|platform_fee_minor=Plattformgebühr|platform_fee_bps=Gebühr in Basispunkten|payout_currency=Auszahlungswährung|payout_interval=Auszahlung alle|daily=Täglich|weekly=Wöchentlich|monthly=Monatlich|country=Land|paid_at=Bezahlt am|balance=Guthaben|available=Verfügbar|pending=Ausstehend|held=Zurückbehalten|next_release_at=Nächste Freigabe|payment_status=Zahlungsstatus|payments=Zahlungen|totals=Summen|total=Gesamt|period_start=Zeitraum ab|period_end=Zeitraum bis|period=Zeitraum|views=Aufrufe|clicks=Klicks|revenue=Umsatz|active_members=Aktive Mitglieder|new_members=Neue Mitglieder|canceled_members=Kündigungen|amount=Betrag|event=Ereignis|events=Ereignisse|target_minor=Zielbetrag|counts=Zählt|target_path=Zielseite|target_id=Zielkennung|target_type=Zielart|credit_minor=Guthaben|percent=Prozent|max_redemptions=Maximale Einlösungen|applies_to=Gültig für|from=Von|to=An|months=Monate|days=Tage|hours=Zeiten|starts_at=Beginn|ends_at=Ende|minutes=Minuten|weekday=Wochentag|seats=Plätze|ask_phone=Telefonnummer erfragen|gap_minutes=Pause in Minuten|notice_hours=Vorlauf in Stunden|ahead_days=Buchbar für Tage|cancel_hours=Stornofrist in Stunden|away_from=Abwesend ab|away_until=Abwesend bis|topic=Thema|delivery_days=Lieferfrist in Tagen|fields=Eingabefelder|required=Pflichtfeld|short=Kurztext|long=Langtext|body=Inhalt|body_de=Deutscher Text|body_en=Englischer Text|type=Typ|trigger=Auslöser|steps=Schritte|delay_hours=Verzögerung in Stunden|who_can_write=Wer darf schreiben|paid_messages_enabled=Bezahlte Nachrichten|reply_deadline_days=Antwortfrist in Tagen|unlock_price=Preis zum Freischalten|annual=Jahresangebot|reward=Prämie|reward_kind=Art der Prämie|position=Position|birthday=Geburtstag|collective=Gemeinsam finanzieren|thanks=Danksagung|suggestions=Vorschläge
            goods=Warenangaben|materials=Material|care=Pflege|dimensions=Abmessungen|grams=Gewicht in Gramm|gallery=Galerie|stock=Lagerware|unique=Einzelstück|preorder=Vorbestellung|made=Auf Bestellung|variants=Varianten|warehouse=Lager|capacity=Bestand|choices=Auswahl|members_only=Nur für Mitglieder|discount=Rabatt|sale=Aktionspreis|release=Veröffentlichung|early_hours=Vorabzugang in Stunden|posts=Beiträge|rates=Versandarten|countries=Ländercodes|free_from=Kostenlos ab|per_kg=Pro Kilogramm|pickup=Abholung|pickup_info=Abholhinweise|origin=Absender|street=Strasse|zip=Postleitzahl|city=Ort|returns=Rückgabe|member_free=Versandkostenfrei für Mitglieder|tracking=Sendungsnummer|tracking_url=Sendungsverfolgung|new=Neu|making=In Arbeit|ready=Bereit|sent=Versendet|done=Abgeschlossen|return_requested=Rückgabe beantragt|return_approved=Rückgabe genehmigt|returned=Zurückgegeben|review=In Prüfung|details=Details|lines=Positionen|qty=Menge|address=Adresse|billing=Rechnung|postage=Versandkosten
            reason=Begründung|decision=Entscheidung|result=Ergebnis|action=Aktion|user_id=Benutzerkennung|assigned_to=Zugewiesen an|audience=Zielgruppe|severity=Dringlichkeit|notify=Benachrichtigen|birth_date=Geburtsdatum|include_page=Seite einschliessen|when=Zeitpunkt|now=Sofort|later=Später|account=Konto|publish=Veröffentlichen|revision=Version|resource_type=Inhaltsart|resource_id=Inhalt|warning=Warnung|critical=Kritisch|all=Alle|reason_code=Grund|status_reason=Statusgrund|authored_at=Verfasst am|at=Zeitpunkt|creator_name=Creator|fan_name=Fan|subscription=Mitgliedschaft|product=Produkt|course=Kurs|tip=Trinkgeld|booking=Termin|request=Anfrage|group_session=Gruppentermin|gift=Geschenk|bundle=Paket|pass=Zeitpass|paid_message=Bezahlte Nachricht|message_unlock=Freischaltung|post=Beitrag|consent_confirmed=Einwilligung liegt vor
            """
        return Dictionary(
            pairs.split(whereSeparator: { $0 == "|" || $0 == "\n" }).compactMap { part in
                let p = part.split(separator: "=", maxSplits: 1)
                return p.count == 2 ? (String(p[0]), String(p[1])) : nil
            }, uniquingKeysWith: { a, _ in a })
    }()
    static func title(_ row: Record, fallback: String) -> String {
        for value in [
            row.name, row["content"].name, row["member"].name, row["fan"].name, row["user"].name,
            row["author"].name, row["comment"]["author"].name, row["post"].name, row["creator"].name,
            row.text(
                "email", "fan_name", "subject", "creator_name", "hostname", "form_title", "body", "body_de", "note",
                "message", "code"),
            row["amount"].money, row["period_start"].string, row.text("key", "category", "action", "event", "kind", "type"),
        ] {
            if !value.isEmpty { return labels[value] ?? String(value.prefix(90)) }
        }
        if row["hours"].exists { return "\(row["hours"].number) Stunden" }
        if row["months"].exists { return "\(row["months"].number) Monate" }
        return row.status.nonempty ?? fallback
    }
    static func subtitle(_ row: Record, except: String) -> String {
        let fields = [
            row.text("description", "body", "excerpt", "reason", "message", "text", "email", "handle", "fan_name"),
            row["comment"]["body"].string, row["prices"].array.first?.money ?? "", row["amount"].money, row["price"].money,
            row["starts_at"].date, row["at"].date, row["created_at"].date, row["paid_at"].date, row["due_at"].date,
        ]
        return fields.filter { !$0.isEmpty && $0 != except }.prefix(2).joined(separator: " · ")
    }
    static func search(_ row: Record) -> String {
        title(row, fallback: "") + " " + subtitle(row, except: "") + " " + row.status
    }
    static func value(_ row: Record) -> String {
        if let number = row.raw as? NSNumber {
            if CFGetTypeID(number) == CFBooleanGetTypeID() { return number.boolValue ? "Ja" : "Nein" }
            return number.stringValue
        }
        if !row.money.isEmpty { return row.money }
        return labels[row.string] ?? row.date
    }
    static func visible(_ row: Record) -> [String] {
        let top = [
            "name", "title", "status", "email", "description", "body", "text", "question", "amount", "price", "created_at",
        ]
        return row.object.keys.filter { key in
            guard row[key].exists, !key.hasSuffix("_id"), key != "id", key != "next_cursor" else { return false }
            if [
                "token", "secret", "key_hash", "password", "source_url", "authorization", "cookie", "private_key",
                "storage_key", "playback_url", "nonce",
            ].contains(where: key.contains) {
                return false
            }
            return !(row[key].raw is String && row[key].string.isEmpty)
        }.sorted { (top.firstIndex(of: $0) ?? 30, label($0)) < (top.firstIndex(of: $1) ?? 30, label($1)) }
    }
}

import XCTest

/// Explicit navigation checks on an already signed-in development device.
/// Keep this scheme separate from the ordinary simulator suite.
@MainActor final class MemberNavigationTests: XCTestCase {
  /// The signed-in member may receive a pairing request. Never approve it in a device test.
  func testInboxConnection() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    let tab = app.tabBars.buttons["Postfach"].firstMatch
    guard tab.waitForExistence(timeout: 20) else { throw XCTSkip("Keine aktive Mitgliedersitzung.") }
    tab.tap()
    let compose = app.buttons["inbox-compose-ready"].firstMatch
    XCTAssertTrue(compose.waitForExistence(timeout: 20))
    XCTAssertTrue(compose.isHittable)
    XCTAssertFalse(app.buttons["Schlüssel importieren"].exists)
    XCTAssertFalse(app.secureTextFields["Passwort der Sicherung"].exists)
    XCTAssertFalse(app.buttons["Erneut verbinden"].exists)
    XCTAssertFalse(app.staticTexts["Postfach wird synchronisiert …"].exists)
    XCTAssertFalse(app.buttons["Postfach hier einrichten"].exists)
    XCTAssertFalse(app.staticTexts["Postfach verbinden"].exists)
    XCTAssertTrue(app.navigationBars["Postfach"].exists)
    print("OVCHECK Postfach automatisch bereit, ohne Einrichtungsdialog")
  }

  /// Use a public creator with messages enabled and no prior conversation.
  /// This test never types a message, confirms a contact or initiates a purchase.
  func testFirstContactWithoutSetup() throws {
    guard let name = ProcessInfo.processInfo.environment["OVATEO_CONTACT_CREATOR"], !name.isEmpty else {
      throw XCTSkip("Kein Creator für die Erstkontaktprüfung ausgewählt.")
    }
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    let tab = app.tabBars.buttons["Postfach"].firstMatch
    guard tab.waitForExistence(timeout: 20) else { throw XCTSkip("Keine aktive Mitgliedersitzung.") }
    tab.tap()
    let compose = app.buttons["inbox-compose-ready"].firstMatch
    XCTAssertTrue(compose.waitForExistence(timeout: 20))
    compose.tap()
    let recipient = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", name)).firstMatch
    if !recipient.waitForExistence(timeout: 4) || !recipient.isHittable {
      let search = app.searchFields.firstMatch
      XCTAssertTrue(search.waitForExistence(timeout: 5))
      search.tap()
      search.typeText(name)
    }
    XCTAssertTrue(recipient.waitForExistence(timeout: 10))
    recipient.tap()
    XCTAssertTrue(app.descendants(matching: .any)["message-recipient"].firstMatch.waitForExistence(timeout: 10))
    let encryption = app.descendants(matching: .any)["Ende-zu-Ende verschlüsselt"].firstMatch
    XCTAssertTrue(encryption.waitForExistence(timeout: 12))
    XCTAssertFalse(app.buttons["Postfach hier einrichten"].exists)
    XCTAssertFalse(app.buttons["Schlüssel importieren"].exists)
    XCTAssertFalse(app.buttons["Erneut verbinden"].exists)
    XCTAssertFalse(app.staticTexts["Postfach verbinden"].exists)
    let send = app.buttons.matching(NSPredicate(format: "label IN %@", ["Senden", "Kostenpflichtige Nachricht vorbereiten"])).firstMatch
    XCTAssertTrue(send.waitForExistence(timeout: 5))
    XCTAssertFalse(send.isEnabled)
    print("OVCHECK Verschlüsselter Erstkontakt bereit, kein Versand")
  }

  func testCreatorOffersAndComments() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    let discover = app.tabBars.buttons["Entdecken"].firstMatch
    guard discover.waitForExistence(timeout: 20) else {
      throw XCTSkip("Für diese Prüfung ist ein angemeldetes Mitglied erforderlich.")
    }
    func bringIntoView(_ element: XCUIElement, attempts: Int) -> Bool {
      for _ in 0..<attempts {
        if element.exists && element.isHittable && element.frame.maxY < app.frame.height * 0.84 {
          return true
        }
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.54, dy: 0.78))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.54, dy: 0.38))
        start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.08)
      }
      return element.exists && element.isHittable
    }
    func openCreator() {
      let card = app.buttons["creator-card"].firstMatch
      XCTAssertTrue(card.waitForExistence(timeout: 12))
      card.tap()
      XCTAssertTrue(app.segmentedControls.firstMatch.waitForExistence(timeout: 8))
    }
    discover.tap()
    openCreator()
    let offers = app.segmentedControls.buttons["Angebote"].firstMatch
    if offers.waitForExistence(timeout: 8) {
      offers.tap()
      let tier = app.buttons["offer-tier"].firstMatch
      if tier.waitForExistence(timeout: 3) {
        XCTAssertTrue(bringIntoView(tier, attempts: 5))
        tier.tap()
        XCTAssertTrue(app.staticTexts["offer-details"].firstMatch.waitForExistence(timeout: 8))
        print("OVUI Angebotsdetails")
        app.navigationBars.firstMatch.buttons.firstMatch.tap()
      }
      app.navigationBars.firstMatch.buttons.firstMatch.tap()
      openCreator()
    }
    let comment = app.buttons["post-comments"].firstMatch
    guard bringIntoView(comment, attempts: 10) else {
      throw XCTSkip("Kein offener Kommentarbereich im ersten Creator-Profil.")
    }
    comment.tap()
    let draft = app.descendants(matching: .any)["comment-draft"].firstMatch
    XCTAssertTrue(draft.waitForExistence(timeout: 10))
    XCTAssertFalse(app.buttons["send-comment"].firstMatch.isEnabled)
    draft.tap()
    XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 7))
    XCTAssertTrue(app.buttons["Fotos hinzufügen"].firstMatch.isHittable)
    XCTAssertFalse(app.buttons["send-comment"].firstMatch.isEnabled)
    print("OVUI Kommentare, Tastatur, Fotoauswahl und leere Eingabe")
  }

  func testMemberNavigation() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    let tabs = app.tabBars.firstMatch
    guard tabs.waitForExistence(timeout: 20) else {
      throw XCTSkip("Gerät vor dem Test mit einem Mitgliedskonto anmelden.")
    }
    func tap(_ element: XCUIElement, _ key: String) {
      XCTAssertTrue(element.waitForExistence(timeout: 10), key)
      XCTAssertTrue(element.isHittable, key)
      element.tap()
      print("OVUI", key)
    }
    func checkAvatar() {
      let avatar = app.buttons["profile-avatar"].firstMatch
      XCTAssertTrue(avatar.waitForExistence(timeout: 8))
      XCTAssertTrue(avatar.isHittable)
      XCTAssertGreaterThan(avatar.frame.midX, app.frame.midX)
    }
    func back() {
      tap(app.navigationBars.firstMatch.buttons.firstMatch, "Zurück")
    }
    func setting(_ key: String) {
      let row = app.buttons["settings-" + key].firstMatch
      for _ in 0..<5 {
        if row.exists && row.isHittable { break }
        app.swipeUp(velocity: .slow)
      }
      tap(row, key)
    }
    tap(tabs.buttons["Entdecken"], "Entdecken")
    checkAvatar()
    tap(app.buttons["creator-card"].firstMatch, "Creator")
    let segments = app.segmentedControls.firstMatch
    tap(segments.buttons["Über"], "Profilinfos")
    if segments.buttons["Angebote"].waitForExistence(timeout: 4) {
      tap(segments.buttons["Angebote"], "Angebote")
    }
    tap(segments.buttons["Beiträge"], "Beiträge")
    tap(app.buttons["Beiträge durchsuchen"].firstMatch, "Suche")
    tap(app.buttons["Suche schliessen"].firstMatch, "Suche beenden")
    back()
    tap(tabs.buttons["Bibliothek"], "Bibliothek")
    checkAvatar()
    tap(tabs.buttons["Postfach"], "Postfach")
    checkAvatar()
    tap(tabs.buttons["Mitteilungen"], "Mitteilungen")
    checkAvatar()
    XCTAssertTrue(app.navigationBars["Mitteilungen"].waitForExistence(timeout: 5))
    XCTAssertFalse(tabs.buttons["Profil"].exists)
    tap(app.buttons["profile-avatar"].firstMatch, "Profil aus Mitteilungen")
    XCTAssertTrue(app.navigationBars["Profil"].waitForExistence(timeout: 5))
    back()
    tap(tabs.buttons["Übersicht"], "Übersicht")
    checkAvatar()
    tap(app.buttons["profile-avatar"].firstMatch, "Profil")
    setting("profil")
    XCTAssertTrue(app.buttons["save-profile"].waitForExistence(timeout: 10))
    XCTAssertFalse(app.buttons["save-profile"].isEnabled)
    let crop = app.buttons["Bildausschnitt anpassen"]
    if crop.exists && crop.isHittable {
      tap(crop, "Profilbild bearbeiten")
      XCTAssertTrue(app.sliders.firstMatch.waitForExistence(timeout: 10))
      tap(app.buttons["Auswahl zurücksetzen"], "Bildausschnitt verwerfen")
      XCTAssertFalse(app.buttons["save-profile"].isEnabled)
    }
    let addDate = app.buttons["Geburtsdatum hinzufügen"]
    if addDate.exists && addDate.isHittable {
      tap(addDate, "Geburtsdatum")
      XCTAssertTrue(app.datePickers.firstMatch.waitForExistence(timeout: 5))
      tap(app.buttons["Abbrechen"].firstMatch, "Datum verwerfen")
    }
    for name in ["Land", "Zeitzone"] {
      let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
      if !row.isHittable { app.swipeUp(velocity: .slow) }
      tap(row, name)
      XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 5))
      back()
    }
    back()
    setting("darstellung")
    tap(app.buttons["Dunkel"].firstMatch, "Vorschau Dunkel")
    tap(app.buttons["Hell"].firstMatch, "Vorschau Hell")
    tap(app.buttons["System"].firstMatch, "Vorschau System")
    tap(
      app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Sprache'")).firstMatch,
      "Inhaltssprache")
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 5))
    back()
    back()
    for key in ["benachrichtigungen", "sicherheit", "geraete", "zahlungsarten", "datenschutz"] {
      setting(key)
      XCTAssertTrue(app.navigationBars.firstMatch.waitForExistence(timeout: 6))
      XCTAssertFalse(app.buttons["Erneut versuchen"].waitForExistence(timeout: 1.25), key)
      switch key {
      case "geraete":
        XCTAssertTrue(app.staticTexts["Dieses Gerät"].firstMatch.waitForExistence(timeout: 5))
        tap(app.buttons["Details"].firstMatch, "Sitzungsdetails")
      case "benachrichtigungen":
        XCTAssertTrue(app.switches.firstMatch.waitForExistence(timeout: 5))
        print("OVUI Schalter", app.switches.count)
      case "zahlungsarten":
        tap(app.segmentedControls.buttons["EUR"].firstMatch, "EUR")
        tap(app.segmentedControls.buttons["CHF"].firstMatch, "CHF")
      case "sicherheit":
        XCTAssertTrue(app.buttons["Passkey hinzufügen"].firstMatch.waitForExistence(timeout: 5))
      case "datenschutz":
        XCTAssertTrue(app.switches.firstMatch.waitForExistence(timeout: 5))
      default: break
      }
      back()
    }
    back()
    XCTAssertTrue(app.buttons["profile-avatar"].firstMatch.waitForExistence(timeout: 5))
  }
}

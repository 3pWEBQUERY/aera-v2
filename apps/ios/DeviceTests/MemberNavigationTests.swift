import XCTest

/// Explicit, read-only run on an already signed-in development device.
/// Keep this scheme separate from the ordinary simulator suite.
@MainActor final class MemberNavigationTests: XCTestCase {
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

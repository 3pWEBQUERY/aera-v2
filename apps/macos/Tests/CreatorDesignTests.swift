import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class CreatorDesignTests: XCTestCase {
    func testProfilesCanonicalizeAndRejectOtherHosts() throws {
        XCTAssertEqual(
            CreatorNetworks.address("@liv.design", network: "instagram"), "https://www.instagram.com/liv.design")
        XCTAssertEqual(CreatorNetworks.address("twitter.com/liv?ref=unneeded", network: "x"), "https://x.com/liv")
        XCTAssertEqual(
            CreatorNetworks.address("https://m.facebook.com/profile.php?id=12345", network: "facebook"),
            "https://www.facebook.com/profile.php?id=12345")
        XCTAssertEqual(
            CreatorNetworks.address("https://www.tiktok.com/@liv/", network: "tiktok"), "https://www.tiktok.com/@liv")
        XCTAssertNil(CreatorNetworks.address("https://instagram.com.other.test/liv", network: "instagram"))
        XCTAssertNil(CreatorNetworks.address("https://instagram.com/p/123/", network: "instagram"))
        XCTAssertNil(CreatorNetworks.address("@liv.design", network: "x"))
        XCTAssertNil(CreatorNetworks.address("https://x.com@attacker.test/liv", network: "x"))
    }
    func testPaletteContrastAndSelectiveChanges() throws {
        var draft = CreatorDesignDraft(
            Record(
                [
                    "accent_color": "#000000", "font": "nunito",
                    "social_links": [["network": "x", "url": "https://x.com/liv"]],
                ] as [String: Any]))
        XCTAssertTrue(try draft.data().isEmpty)
        draft.links["x"] = ""
        draft.background = "#000000"
        draft.text = "#111111"
        XCTAssertThrowsError(try draft.data())
        draft.text = "#ffffff"
        XCTAssertEqual(draft.contrast, 21, accuracy: 0.01)
        let data = Record(try draft.data())
        XCTAssertTrue(data["social_links"].array.isEmpty)
        XCTAssertTrue(data["social_links"].exists)
        XCTAssertNil(data.object["accent_color"])
        XCTAssertNil(data.object["font"])
        XCTAssertNil(data.object["post_display"])
        XCTAssertNil(data.object["hide_platform_badge"])
    }
    func testBundledVariableFontsAndLogoRasterization() throws {
        XCTAssertEqual(Set(CreatorTypeface.available.keys), Set(CreatorTypeface.fonts.dropFirst()).union(["sans"]))
        for key in CreatorTypeface.fonts { _ = CreatorTypeface.font(key, title: true) }
        let input = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".svg")
        defer { try? FileManager.default.removeItem(at: input) }
        let drawing =
            #"<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90" viewBox="0 0 180 90"><rect width="45" height="45" fill="blue"/></svg>"#
        try Data(drawing.utf8).write(to: input)
        let output = try DesignLogo.png(input)
        defer { try? FileManager.default.removeItem(at: output) }
        let rep = try XCTUnwrap(NSBitmapImageRep(data: Data(contentsOf: output)))
        XCTAssertEqual(rep.pixelsWide, 1600)
        XCTAssertEqual(rep.pixelsHigh, 800)
        let unsafe = #"<svg xmlns="http://www.w3.org/2000/svg"><image href="https://invalid.test/remote.png"/></svg>"#
        try Data(unsafe.utf8).write(to: input)
        XCTAssertThrowsError(try DesignLogo.png(input))
    }
    func testDesignPreviewUsesOnlyReadRequests() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let json =
            ##"{"accent_color":"#064d58","font":"fraunces","layout":"banner","social_links":[{"network":"x","url":"https://x.com/liv"}]}"##
        transport.responses["/v1/creators/me/theme"] = json
        transport.responses["/v1/social-profiles"] = #"{"networks":[]}"#
        let row = try Record(data: Data(json.utf8))
        let start = transport.calls.count
        try await exerciseStudioWindows(
            [AnyView(DesignStudio()), AnyView(DesignEditor(row: row) {})], session: session)
        XCTAssertTrue(transport.calls.dropFirst(start).allSatisfy { $0.method == .get })
    }
}

import XCTest

@testable import Ovateo

@MainActor final class HighlightCutsTests: XCTestCase {
    func testClockPreservesMilliseconds() {
        for ms in [0, 1, 999, 1001, 65300, 3_599_999, 3_725_345] {
            XCTAssertEqual(HighlightCut.milliseconds(HighlightCut.clock(ms)), ms)
        }
        XCTAssertEqual(HighlightCut.milliseconds("1:05.32"), 65320)
        XCTAssertEqual(HighlightCut.milliseconds("65,3"), 65300)
        XCTAssertNil(HighlightCut.milliseconds("0:60"))
        XCTAssertNil(HighlightCut.milliseconds("1:30.0051"))
        XCTAssertNil(HighlightCut.milliseconds("-12"))
    }
    func testCreateClipWithinBoundsWithoutSendingCaptions() throws {
        var cut = HighlightCut(source: Record(["duration_ms": 95000]))
        XCTAssertThrowsError(try cut.payload())
        cut.title = "Zusammenfassung"
        XCTAssertEqual(cut.path(for: "abc"), "/creators/me/highlights/abc/clips")
        XCTAssertEqual(try cut.payload()["ends_at_ms"] as? Int, 30000)
        XCTAssertNil(try cut.payload()["captions"])
        cut.end = "4.999"
        XCTAssertThrowsError(try cut.payload())
        cut.end = "90"
        XCTAssertNoThrow(try cut.payload())
        cut.end = "90.001"
        XCTAssertThrowsError(try cut.payload())
        cut.start = "10"
        cut.end = "95.001"
        XCTAssertThrowsError(try cut.payload())
    }
    func testClipEditRetainsCaptionOrderAndEmptyLines() throws {
        let row = Record([
            "id": "clip", "title": "Schnitt", "starts_at_ms": 5555, "ends_at_ms": 20560,
            "framing": "fill", "focus": 34, "show_captions": true, "show_link": false,
            "captions": [["text": "Hallo"], ["text": "Freunde"]],
        ])
        var cut = HighlightCut(row, source: Record(["duration_ms": 65000]))
        XCTAssertEqual(cut.path(for: "abc"), "/creators/me/highlight-clips/clip")
        cut.lines[0] = ""
        let body = try cut.payload()
        XCTAssertEqual(body["focus"] as? Int, 34)
        XCTAssertEqual(body["starts_at_ms"] as? Int, 5555)
        XCTAssertEqual(body["ends_at_ms"] as? Int, 20560)
        XCTAssertEqual(body["captions"] as? [String], ["", "Freunde"])
        XCTAssertEqual(body["show_link"] as? Bool, false)
        cut.lines[0] = String(repeating: "a", count: 81)
        XCTAssertThrowsError(try cut.payload())
    }
}

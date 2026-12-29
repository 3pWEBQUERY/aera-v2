import XCTest

@testable import Ovateo

final class PlaybackTests: XCTestCase {
    func testTrackSelectionOverlapsAndSeek() throws {
        let source =
            "\u{feff}WEBVTT\r\n\r\nNOTE skip this\r\n\r\nreview\r\n00:00:01.100 --> 00:00:03.500 align:start\r\n<v Anna>Hallo &amp; willkommen</v>\r\n\r\n00:02.500 --> 00:05.100\r\nNächste\r\nZeile"
        let track = try SubtitleTrack(Data(source.utf8))
        XCTAssertEqual(track.text(at: 0), "")
        XCTAssertEqual(track.text(at: 1.1), "Hallo & willkommen")
        XCTAssertEqual(track.text(at: 2.6), "Hallo & willkommen\nNächste\nZeile")
        XCTAssertEqual(track.text(at: 3.5), "Nächste\nZeile")
        XCTAssertEqual(track.text(at: 6), "")
        XCTAssertEqual(track.text(at: 2), "Hallo & willkommen")
        XCTAssertEqual(track.text(at: .nan), "")
        XCTAssertNil(SubtitleTrack.seconds("00:60.000"))
        XCTAssertEqual(SubtitleTrack.seconds("01:05:23.000"), 3923)
    }
    func testRejectOtherFormatsAndOverlargeTracks() {
        XCTAssertThrowsError(try SubtitleTrack(Data("HTML".utf8)))
        XCTAssertThrowsError(try SubtitleTrack(Data("WEBVTT\n\n00:04.000 --> 00:03.000\nInvalid".utf8)))
        XCTAssertThrowsError(try SubtitleTrack(Data(repeating: 0, count: 1_048_577)))
    }
    func testCaptionURLOnlyOnMediaService() throws {
        let first = UUID().uuidString
        let second = UUID().uuidString
        let url = try XCTUnwrap(SubtitleTrack.address(media: first, caption: second, token: "a&b+c"))
        XCTAssertTrue(Routes.primary(url))
        XCTAssertEqual(url.path, "/v1/media/" + first + "/captions/" + second)
        let query = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
        XCTAssertEqual(query, [URLQueryItem(name: "token", value: "a&b+c")])
        XCTAssertNil(SubtitleTrack.address(media: "wrong", caption: second, token: "token"))
        XCTAssertNil(SubtitleTrack.address(media: first, caption: "../", token: "token"))
        XCTAssertNil(SubtitleTrack.address(media: first, caption: second, token: ""))
    }
}

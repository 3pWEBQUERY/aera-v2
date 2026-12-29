import XCTest
@testable import Ovateo

final class WebsiteAreaTests: XCTestCase {
    func testChannelsOnlyOnFirstVisibleHomeHeroUnlessExplicitlyPlaced() {
        let first = Record(["kind":"hero","id":"first","visible":true])
        let second = first.setting("id", "next")
        let hidden = first.setting("id","unused").setting("visible",false)
        let site = Record(["pages":[["id":"home","blocks":[hidden.object,first.object,second.object]] as [String: Any]]])
        XCTAssertEqual(WebsiteSchema.contactPosition(site:site, block:first), "actions")
        XCTAssertNil(WebsiteSchema.contactPosition(site:site,block:second))
        XCTAssertNil(WebsiteSchema.contactPosition(site:site,block:first.setting("showFollow", false).setting("showMessage", false)))
        XCTAssertEqual(WebsiteSchema.contactPosition(site:site,block:first.setting("contactPosition","text")), "text")
        XCTAssertEqual(WebsiteSchema.channelPosition(site:site,block:first), "actions")
        XCTAssertEqual(WebsiteSchema.channelPosition(site:site,block:second), "hidden")
        XCTAssertEqual(WebsiteSchema.channelPosition(site:site,block:second.setting("channels","title")), "title")
        XCTAssertEqual(WebsiteSchema.channelPosition(site:site,block:first.setting("channels","hidden")), "hidden")
    }

    func testAreaKeepsSectionPreferencesAndFitsWindow() {
        let source = Record(["hubs": ["episodes": ["view":"grid","cols":4] as [String:Any]],
                             "extraStyles": ["episodes":["titleSize":38,"cardBorder":true] as [String:Any]]])
        let wide = WebsiteExtraLayout(site:source,kind:"episodes",width:1180)
        XCTAssertEqual(wide.columns,4)
        XCTAssertEqual(wide.appearance["titleSize"].number,38)
        XCTAssertTrue(wide.appearance["cardBorder"].bool)
        XCTAssertEqual(WebsiteExtraLayout(site:source,kind:"episodes",width:400).columns,1)
        XCTAssertEqual(WebsiteExtraLayout(site:source,kind:"recommendations",width:1180).columns,1)
    }

    func testLiveLinksAreDeduplicatedBeforeOpening() {
        let entries = ["https://example.test/channel","javascript:alert(1)","file:///tmp/channel","https://user@example.test/channel",
                       "http://example.test","https://example.test/channel","https://example.test/second"].map { ["url":$0] }
        let links = WebsiteExtraLayout.live(Record(["live":entries]))
        XCTAssertEqual(links.map { $0["url"].string },["https://example.test/channel","https://example.test/second"])
    }
}

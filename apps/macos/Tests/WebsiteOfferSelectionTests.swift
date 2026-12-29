import XCTest
@testable import Ovateo

final class WebsiteOfferSelectionTests: XCTestCase {
  private let page = Record([
    "tiers": [["id":"a"], ["id":"b"], ["id":"c"]],
    "passes": [["id":"day"]],
    "call_offers": [["id":"meeting"]],
    "tips_enabled": true,
  ] as [String:Any])

  func testManualTiersUseCreatorOrderAndRoleScope() {
    let block = Record(["order":"manual","chosen":["tier:c","tier:a","tier:removed","tier:c","tier:b"]])
    let selected = WebsiteOfferSelection(page:page, area:"club", options:block)
    XCTAssertEqual(selected.entries[.tiers]?.map { $0.item.id }, ["c","a","b"])
    XCTAssertFalse(selected.showTip)
    XCTAssertEqual(selected.sections, [.tiers])
    let targets = [Record(["key":"tier:a"]), Record(["key":"tier:c","locked":true])]
    let preview = WebsiteOfferSelection(page:page, area:"club", options:block, previewTargets:targets)
    XCTAssertEqual(preview.entries[.tiers]?.map { $0.item.id }, ["a"])
  }

  func testSliderLimitAppliesOnceAcrossGroupsAndTip() {
    let block = Record(["view":"slider","limit":4])
    let selected = WebsiteOfferSelection(page:page, area:"club", options:block)
    XCTAssertEqual(selected.entries[.tiers]?.count, 3)
    XCTAssertEqual(selected.entries[.extras]?.map { $0.item.id }, ["day"])
    XCTAssertFalse(selected.showTip)
    let extra = WebsiteOfferSelection(page:page, area:"club", options:block.setting("offers","other"))
    XCTAssertEqual(extra.sections,[.extras])
    XCTAssertTrue(extra.showTip)
    XCTAssertTrue(WebsiteOfferSelection(page:page,area:"club",options:block.setting("view","grid")).showTip)
    XCTAssertTrue(WebsiteOfferSelection(page:page,area:"chat",options:block).sections.isEmpty)
  }
}

import SwiftUI
import XCTest
@testable import Ovateo

extension ProfilePresentationTests {
    func testLinkDirectoryAndBookingWindows() async throws {
        let api = TestTransport()
        let session = api.makeSession()
        await session.verify()
        let blocks: [[String: Any]] = [
            ["kind":"header","content":[String:String]()],
            ["kind":"link","content":["title":"Die neue Edition","note":"Sechs Siebdrucke auf Papier","url":"https://example.test/edition"]],
            ["kind":"link","content":["title":"Die Werkstatt","url":"https://example.test/studio","layout":"half"]],
            ["kind":"link","content":["title":"Ausstellungen","url":"https://example.test/show","layout":"half"]],
            ["kind":"booking","content":["title":"Atelierbesuch","minutes":30]],
            ["kind":"form","content":["title":"Auftragsarbeit","items":[["question":"Welches Format?"]]]],
            ["kind":"posts","content":["title":"Neues aus dem Atelier"]],
            ["kind":"offers","content":["title":"Editionen"]]
        ]
        let sections = blocks.map { block in
            block.merging(["is_visible":true, "id":UUID().uuidString]) { old,_ in old }
        }
        let publisher = try Record(data:Data(TestTransport.creator.utf8))
        let page: [String:Any] = ["id":TestTransport.id, "sections":sections,
            "settings":["style":"outline","accent_color":"#3559b2","background":["kind":"gradient","from":"#fcf6ee","to":"#e2eaff"]] as [String:Any]]
        let response = try Record(["creator":publisher.raw,"page":page,
            "products":[["id":"p","title":"Farbenlehre","slug":"farbe"]]] as [String:Any]).data()
        api.respond = { request in
            if request.path.hasPrefix("/v1/creators/lina?"), request.path.contains("page=links") { return response }
            if request.path.hasPrefix("/v1/creators/lina/posts?") { return Data("{\"items\":[\(TestTransport.post)]}".utf8) }
            if request.path.hasSuffix("/slots") {
                return Data(#"{"slots":["2027-01-05T12:00:00Z","2027-01-05T15:30:00Z","2027-01-06T11:15:00Z"]}"#.utf8)
            }
            return nil
        }
        let save = ProcessInfo.processInfo.environment["OVATEO_CREATOR_PREVIEWS"] == "1"
        try await show(AnyView(CreatorLinks(handle:"lina",slug:"atelier")), session:session,
                       name:"links-live",width:920,save:save,height:840)
        XCTAssertTrue(api.calls.contains { $0.path.hasPrefix("/v1/creators/lina?page=links&slug=atelier") })
        XCTAssertTrue(api.calls.contains { $0.path.hasPrefix("/v1/creators/lina/posts?limit=3") })
        let draft = LinkStudioDraft(slug:"atelier",data:Record(page),scope:DeskScope(session.member))
        try await show(AnyView(LinkStudioPreview(draft:draft,creator:publisher,slug:"atelier",desktop:false,expanded:true)),
                       session:session,name:"links-preview",width:690,save:save,height:780)
        XCTAssertTrue(api.calls.contains { $0.path.hasPrefix("/v1/creators/lina/posts?preview_as=visitor&") })
        try await show(AnyView(LinkGuestForm(block:Record(sections[4]))),session:session,
                       name:"links-date",width:510,save:save,height:510)
        XCTAssertTrue(api.calls.contains { $0.path.hasSuffix("/slots") })
        XCTAssertTrue(api.calls.allSatisfy { $0.method == .get })
        XCTAssertFalse(draft.dirty)
    }
}

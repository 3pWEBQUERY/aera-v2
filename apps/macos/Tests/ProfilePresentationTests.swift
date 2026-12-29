import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class ProfilePresentationTests: XCTestCase {
    func testSameHeightAcrossCarouselAndMissingImage() throws {
        let heights: [CGFloat] = [300, 410, 483.7, 260, 679.25, 370, 252]
        for (width, columns) in [(1120, 3), (650, 2), (442, 1)] {
            let grid = OfferGrid.Metrics(width: CGFloat(width), count: heights.count) { measured in
                XCTAssertGreaterThan(measured, 240)
                return heights.max()!
            }
            XCTAssertEqual(grid.columns, columns)
            let frames = heights.indices.map(grid.frame)
            XCTAssertEqual(Set(frames.map(\.height)), [680])
            XCTAssertEqual(frames[columns - 1].maxX, CGFloat(width), accuracy: 0.001)
            XCTAssertEqual(frames.last!.maxX, grid.size.width, accuracy: 0.001)
            XCTAssertEqual(frames[grid.last].minX + CGFloat(width), grid.size.width, accuracy: 0.001)
            XCTAssertTrue(frames.allSatisfy { $0.minY == 0 })
            XCTAssertEqual(frames[columns].minX, CGFloat(width) + OfferGrid.gap, accuracy: 0.001)
        }
        XCTAssertGreaterThan(try XCTUnwrap(OfferArtwork.passes).size.width, 300)
        XCTAssertNotNil(OfferArtwork.shop)
        XCTAssertNil(Record(["name": "Redaktion"]).offerPhoto)
    }

    func testSwiftUIUsesTallestOffscreenCard() {
        let heights = [90, 120, 130, 260, 165]
        for width in [1024, 598, 420] {
            let view = NSHostingView(
                rootView: OfferGrid(viewport: CGFloat(width)) {
                    ForEach(heights, id: \.self) { height in
                        VStack(spacing: 0) {
                            Color.clear.frame(height: CGFloat(height))
                            Spacer(minLength: 0)
                            Color.clear.frame(height: 48)
                        }
                    }
                }.frame(width: CGFloat(width)))
            let expected = CGFloat(260 + 48)
            XCTAssertEqual(view.fittingSize.height, expected, accuracy: 1)
        }
    }

    func testOfferCategoriesAndProfileWidth() throws {
        let kinds = OfferGroup.allCases.flatMap(\.kinds)
        XCTAssertEqual(Set(kinds), Set(OfferKind.allCases))
        XCTAssertEqual(kinds.count, OfferKind.allCases.count)
        let page = Record(["passes": [["id": "one"]], "call_offers": [["id": "one"]]])
        let extras = OfferGroup.extras.entries(in: page)
        XCTAssertEqual(Set(extras.map(\.id)).count, 2)
        for path in ["/c/demo-kobalt", "/folgen/demo-kobalt"] {
            XCTAssertTrue(LinkedContent.contentWidth(for: try XCTUnwrap(Routes.url(path))).isInfinite)
        }
        for path in ["/konto", "/c/demo-kobalt/beitrag/druck"] {
            XCTAssertEqual(LinkedContent.contentWidth(for: try XCTUnwrap(Routes.url(path))), 980)
        }
    }

    func testOfferCarouselButtons() async throws {
        let session = TestTransport().makeSession()
        let items = (0..<5).map {
            OfferEntry(kind: .products, item: Record(["id": String($0), "name": "Artikel \($0)"]))
        }
        let row = OfferCarousel(group: .products, entries: items, creator: Record(), accent: .blue, open: { _ in })
        try await show(AnyView(row), session: session, name: "carousel", width: 950, save: false) { view in
            let host = try XCTUnwrap(view.window)
            host.alphaValue = 0
            host.orderBack(nil)
            try await Task.sleep(for: .milliseconds(250))
            @MainActor func hierarchy(_ root: NSView) -> [NSView] { [root] + root.subviews.flatMap { hierarchy($0) } }
            let scroll = try XCTUnwrap(hierarchy(view).compactMap { $0 as? NSScrollView }.first)
            let frame = scroll.convert(scroll.bounds, to: view)
            let end = try XCTUnwrap(scroll.documentView).bounds.width - scroll.contentView.bounds.width
            XCTAssertGreaterThan(end, 0)
            let step = end / 2
            // Send only local events to the two 30pt buttons above this test window's own scroll view.
            @MainActor func click(_ next: Bool) async throws {
                let point = view.convert(NSPoint(x: frame.maxX - (next ? 15 : 54), y: frame.minY - 27), to: nil)
                for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                    let event = try XCTUnwrap(
                        NSEvent.mouseEvent(
                            with: type, location: point, modifierFlags: [],
                            timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: host.windowNumber,
                            context: nil,
                            eventNumber: 0, clickCount: 1, pressure: 1))
                    host.sendEvent(event)
                }
                try await Task.sleep(for: .milliseconds(420))
            }
            XCTAssertEqual(scroll.contentView.bounds.minX, 0, accuracy: 1)
            try await click(true)
            XCTAssertEqual(scroll.contentView.bounds.minX, step, accuracy: 1)
            try await click(true)
            XCTAssertEqual(scroll.contentView.bounds.minX, end, accuracy: 1)
            try await click(false)
            XCTAssertEqual(scroll.contentView.bounds.minX, step, accuracy: 1)
        }
    }

    func testProductTypesPricesAndShareURL() {
        let seller = Record(["id": "s", "handle": "demo-zimmer", "default_currency": "CHF"])
        let prices: [[String: Any]] = [
            ["id": "e", "currency": "EUR", "amount_minor": 800],
            ["id": "c", "currency": "CHF", "amount_minor": 700],
        ]
        func page(_ values: [String: Any]) -> ProductPresentation {
            ProductPresentation(item: Record(values), creator: seller)
        }
        let pair = page([
            "slug": "bildpaar", "kind": "file_bundle", "prices": prices,
            "file_count": 2, "file_types": ["JPG"], "total_bytes": 479132,
        ])
        XCTAssertEqual(pair.price("")?.id, "c")
        XCTAssertEqual(pair.price("e")?.id, "e")
        XCTAssertEqual(pair.shareURL?.path, "/c/demo-zimmer/produkt/bildpaar")
        XCTAssertTrue(pair.files.contains("JPG"))
        XCTAssertEqual(pair.purchase, .checkout)
        XCTAssertEqual(page(["owned": true, "sold_out": true]).purchase, .files)
        XCTAssertEqual(page(["sold_out": true]).purchase, .soldOut)
        XCTAssertEqual(page(["goods": ["variants": []], "sold_out": true]).purchase, .cart)
        XCTAssertEqual(page([:]).purchase, .unavailable)
    }

    func testForumSelectionSearchAndAccess() async throws {
        let locked = Record(["id": "private", "can_read": false, "slug": "intern", "name": "Intern"])
        let open = Record(["id": "open", "can_read": true, "slug": "ideas", "name": "Ideen"])
        let board = ForumSelection(forums: [locked, open])
        XCTAssertEqual(board.resolve("")?.id, "open")
        XCTAssertEqual(board.resolve("intern")?.id, "private")
        XCTAssertNil(board.resolve("missing"))
        let path = ForumSelection.search(
            base: "/creators/demo/forums", query: "  ab & cd  ", saved: true, section: "open")
        let url = try XCTUnwrap(Routes.url(path))
        XCTAssertEqual(url.path, "/creators/demo/threads")
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        XCTAssertEqual(query.first { $0.name == "forum_id" }?.value, "open")
        XCTAssertEqual(query.first { $0.name == "query" }?.value, "ab & cd")
        XCTAssertEqual(query.first { $0.name == "saved" }?.value, "true")
        let transport = TestTransport()
        let session = transport.makeSession()
        transport.responses["/v1/forums/open/threads"] = #"{"items":[]}"#
        for initial in ["intern", ""] {
            let page = ForumBoard(
                handle: "demo", initial: initial, profile: nil, forums: [locked, open], viewer: Record(), refresh: {})
            try await show(AnyView(page), session: session, name: "sections", width: 612, save: false)
        }
        XCTAssertFalse(transport.calls.contains { $0.path.contains("/private/threads") })
        XCTAssertTrue(transport.calls.contains { $0.path == "/v1/forums/open/threads" })
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func show(
        _ page: AnyView, session: Session, name: String, width: CGFloat, save: Bool, dark: Bool = false, height: CGFloat = 640,
        inspect: ((NSView) async throws -> Void)? = nil
    )
        async throws
    {
        let rect = NSRect(x: 0, y: 0, width: width, height: height)
        let window = NSWindow(contentRect: rect, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        let view = NSHostingView(
            rootView: NavigationStack { page }
                .background(Color(nsColor: .textBackgroundColor))
                .environment(session).environment(MacNavigation())
                .environment(Community(api: session.api, shelf: session.shelf))
                .environment(\.locale, Locale(identifier: "de"))
                .environment(\.colorScheme, dark ? .dark : .light)
                .frame(width: width, height: height))
        window.contentView = view
        view.layoutSubtreeIfNeeded()
        try await Task.sleep(for: .milliseconds(save ? (name.hasPrefix("editor") ? 1350 : 540) : 220))
        view.layoutSubtreeIfNeeded()
        XCTAssertEqual(view.bounds.width, width, accuracy: 1)
        try await inspect?(view)
        guard save else { return }
        let rep = try XCTUnwrap(
            NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(width), pixelsHigh: Int(height),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0))
        rep.size = view.bounds.size
        view.cacheDisplay(in: view.bounds, to: rep)
        let destination = FileManager.default.temporaryDirectory.appendingPathComponent("ovateo-preview-\(name).png")
        try XCTUnwrap(rep.representation(using: .png, properties: [:])).write(to: destination)
        print("PROFILE_PREVIEW", destination.path)
    }

    func testKobaltProfile() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["OVATEO_LIVE"] == "1")
        let save = ProcessInfo.processInfo.environment["OVATEO_CREATOR_PREVIEWS"] == "1"
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let client = URLSession(configuration: .ephemeral, delegate: DirectOnly(), delegateQueue: nil)
        defer { client.invalidateAndCancel() }
        let base = "/v1/creators/demo-kobalt"
        func record(_ path: String) async throws -> Record {
            let (data, _) = try await client.data(from: XCTUnwrap(Routes.url(path)))
            transport.responses[path] = String(decoding: data, as: UTF8.self)
            return try Record(data: data)
        }
        let page = try await record(base)
        let profile = try CreatorProfile.read(page, fallback: nil)
        let appearance = PostAppearance(page["theme"]["post_display"])
        let posts = try await record(base + "/posts?sort=" + appearance.sort + "&limit=" + String(appearance.count))
        _ = try await record(base + "/collections")
        let parsed = try posts.items.map { try $0.decode(Post.self) }
        if save {
            let covers = OfferGroup.allCases.flatMap { $0.entries(in: page).map { $0.item.offerPhoto } }
            let photos =
                [profile.creator.cover, profile.creator.avatar] + covers
                + parsed.map { $0.hasAccess ? $0.cover : $0.locked?.preview }
            for path in Set(photos.compactMap { $0?.path }) {
                let (data, _) = try await client.data(from: XCTUnwrap(Routes.url(path)))
                transport.imageData[path] = data
            }
        }
        let theme = CreatorSurface(theme: page["theme"])
        for reading in [false, true] {
            let content = AnyView(
                ScrollView {
                    PublishedPosts(profile: profile, display: appearance, reading: reading).padding(.vertical, 16)
                }.modifier(theme))
            let name = reading ? "reading" : "list"
            try await show(content, session: session, name: name, width: 1360, save: save)
            try await show(content, session: session, name: name + "-compact", width: 560, save: save, dark: true)
        }
        XCTAssertTrue(transport.calls.contains { $0.path.hasPrefix(base + "/posts?") })
        for post in parsed where !post.hasAccess {
            if let path = post.locked?.preview?.path {
                let original = path.replacingOccurrences(of: "/blur", with: "/display")
                XCTAssertFalse(transport.calls.contains { $0.path == original })
            }
        }
        if save {
            let shop = AnyView(
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        ForEach([OfferGroup.products, .bundles, .courses, .extras]) { group in
                            OfferCarousel(
                                group: group, entries: group.entries(in: page), creator: page["creator"],
                                accent: profile.accent, open: { _ in })
                        }
                    }.padding(.vertical, 16)
                }.modifier(theme))
            try await show(shop, session: session, name: "shop", width: 1360, save: true)
            try await show(shop, session: session, name: "shop-compact", width: 620, save: true)
            let single = AnyView(
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        ForEach([OfferGroup.bundles, .courses]) { group in
                            OfferCarousel(
                                group: group, entries: group.entries(in: page), creator: page["creator"],
                                accent: profile.accent, open: { _ in })
                        }
                    }.padding(.vertical, 12)
                }.modifier(theme))
            try await show(single, session: session, name: "bundles", width: 1360, save: true)
            transport.respond = { call in
                if call.path.hasPrefix(base + "?") { return try page.data() }
                return nil
            }
            try await show(
                AnyView(CreatorView(original: profile.creator)), session: session, name: "profile", width: 1360,
                save: true)
        }
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }

    func testDemoCreatorViews() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["OVATEO_LIVE"] == "1")
        let save = ProcessInfo.processInfo.environment["OVATEO_CREATOR_PREVIEWS"] == "1"
        let transport = TestTransport()
        let session = transport.makeSession()
        await session.verify()
        let client = URLSession(configuration: .ephemeral, delegate: DirectOnly(), delegateQueue: nil)
        defer { client.invalidateAndCancel() }
        func record(_ path: String) async throws -> Record {
            let (data, _) = try await client.data(from: XCTUnwrap(Routes.url(path)))
            transport.responses[path] = String(decoding: data, as: UTF8.self)
            return try Record(data: data)
        }
        let base = "/v1/creators/demo-zimmer"
        let page = try await record(base)
        let profile = try CreatorProfile.read(page, fallback: nil)
        let item = try XCTUnwrap(page["products"].array.first { $0["slug"].string == "bildpaar" })
        let forums = try await record(base + "/forums")
        let forum = try XCTUnwrap(forums.items.first { $0["can_read"].bool })
        let topics = try await record("/v1/forums/" + forum.id.segment + "/threads")
        let sample = try XCTUnwrap(topics.items.first)
        let slug = forum["slug"].string
        let topicSlug = sample["slug"].string
        _ = try await record(base + "/forums/" + slug.segment + "/threads/" + topicSlug.segment)
        _ = try await record("/v1/threads/" + sample.id.segment + "/comments")
        if save {
            let photos =
                [profile.creator.cover, profile.creator.avatar, item.offerPhoto] + page["tiers"].array.map(\.offerPhoto)
            for path in Set(photos.compactMap { $0?.path }) {
                let (data, _) = try await client.data(from: XCTUnwrap(Routes.url(path)))
                transport.imageData[path] = data
            }
        }
        let cards = AnyView(
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    ProfileOffers(profile: profile) { _ in }
                }.padding(.vertical, 18)
            }.modifier(CreatorSurface(theme: page["theme"])))
        let product = AnyView(OfferRoute(kind: .products, id: item.id).destination(in: profile))
        let board = AnyView(ForumView(handle: profile.creator.handle, path: ["forum"], profile: profile))
        let article = AnyView(ForumView(handle: profile.creator.handle, path: ["forum", slug, topicSlug]))
        for (view, name) in [(cards, "tiers"), (product, "product"), (board, "forum"), (article, "thread")] {
            try await show(view, session: session, name: name, width: 1080, save: save)
            try await show(view, session: session, name: name + "-compact", width: 598, save: save, dark: true)
        }
        XCTAssertTrue(transport.calls.allSatisfy { $0.method == .get })
    }
}

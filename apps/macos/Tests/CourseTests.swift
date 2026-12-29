import SwiftUI
import XCTest

@testable import Ovateo

@MainActor final class CourseTests: XCTestCase {
    private let path = "/v1/library/courses/c"
    private let course =
        #"{"id":"c","name":"Hochdruck","lesson_count":2,"completed_count":0,"certificate_enabled":true,"next_lesson_id":"q","modules":[{"id":"a","title":"Teil 1","is_open":true,"lessons":[{"id":"q","kind":"quiz","title":"Grundlagen"},{"id":"v","kind":"video","title":"Werkzeuge"}]},{"id":"b","is_open":false,"title":"Teil 2","lessons":[{"id":"x","kind":"file","title":"Material"}]}]}"#
    private let quiz =
        #"{"id":"q","module_id":"a","kind":"quiz","title":"Grundlagen","quiz_attempts":1,"quiz_score":75,"quiz":{"pass_percent":90,"questions":[{"question":"Womit?","multiple":false,"answers":["Farbe","Wasser"]},{"question":"Wo?","multiple":true,"answers":["Links","Rechts","Oben"]}]}}"#
    func testDeepLinksAndBlockedLesson() async throws {
        let url = try XCTUnwrap(CourseStudy.share(TestTransport.id, TestTransport.id))
        XCTAssertEqual(CourseStudy.lessonID(url), TestTransport.id)
        XCTAssertNil(CourseStudy.lessonID(URL(string: url.absoluteString + "&lektion=" + TestTransport.id)!))
        XCTAssertNil(CourseStudy.share(TestTransport.id, "xyz"))
        let transport = TestTransport()
        let session = transport.makeSession()
        transport.responses[path] = course
        let study = CourseStudy("c")
        try await study.refresh(session.api)
        XCTAssertEqual(study.next?.id, "q")
        let count = transport.calls.count
        do {
            try await study.read("x", api: session.api)
            XCTFail("Opened locked module")
        } catch {}
        XCTAssertEqual(transport.calls.count, count)
        XCTAssertNil(study.current)
    }
    func testQuizChoiceGradingAndRetake() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let lesson = path + "/lessons/q"
        transport.responses[path] = course
        transport.responses[lesson] = quiz
        transport.responses[lesson + "/progress"] = course
        transport.responses[lesson + "/quiz"] = #"{"passed":false,"score":50,"correct":[true,false]}"#
        let study = CourseStudy("c")
        try await study.refresh(session.api)
        try await study.read("q", api: session.api)
        XCTAssertEqual(transport.calls.last?.method, .put)
        XCTAssertTrue(try Record(data: XCTUnwrap(transport.calls.last?.body)).object.isEmpty)
        do {
            try await study.complete(api: session.api)
            XCTFail("Bypassed quiz")
        } catch {}
        study.select(1, question: 0)
        study.select(0, question: 0)
        do {
            try await study.submit(session.api)
            XCTFail("Incomplete quiz")
        } catch {}
        study.select(2, question: 1)
        study.select(1, question: 1)
        try await study.submit(session.api)
        XCTAssertEqual(study.lesson["quiz_attempts"].number, 2)
        XCTAssertEqual(study.lesson["quiz_score"].number, 75)
        let submit = try XCTUnwrap(transport.calls.last { $0.method == .post })
        let body = try Record(data: XCTUnwrap(submit.body))
        XCTAssertEqual(body["answers"].raw as? [[Int]], [[0], [1, 2]])
        XCTAssertFalse(study.grade["passed"].bool)
        study.select(2, question: 1)
        XCTAssertEqual(study.answers, [[0], [1, 2]])
        do {
            try await study.submit(session.api)
            XCTFail("Duplicate attempt")
        } catch {}
        study.grade = Record()
        study.choice = [:]
        study.select(1, question: 0)
        study.select(1, question: 1)
        transport.responses[lesson + "/quiz"] = #"{"passed":true,"score":100,"correct":[true,true]}"#
        try await study.submit(session.api)
        XCTAssertTrue(study.lesson["completed"].bool)
        XCTAssertEqual(study.lesson["quiz_score"].number, 100)
        study.close()
        XCTAssertTrue(study.choice.isEmpty)
        XCTAssertFalse(study.grade.exists)
    }
    func testVideoAndCertificate() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        let lesson = path + "/lessons/v"
        transport.responses[path] = course
        transport.responses[lesson] =
            #"{"id":"v","kind":"video","position_ms":12000,"media":{"id":"m","kind":"video","status":"ready"}}"#
        transport.responses[lesson + "/progress"] = course
        let study = CourseStudy("c")
        try await study.refresh(session.api)
        try await study.read("v", api: session.api)
        XCTAssertEqual(study.media["progress_ms"].number, 12000)
        do {
            try await study.issueCertificate("Liv", api: session.api)
            XCTFail("Premature certificate")
        } catch {}
        transport.responses[lesson + "/progress"] =
            #"{"id":"c","lesson_count":1,"completed_count":1,"certificate_enabled":true,"modules":[{"id":"a","is_open":true,"lessons":[{"id":"v","completed":true}]}]}"#
        try await study.complete(api: session.api)
        XCTAssertTrue(study.lesson["completed"].bool)
        XCTAssertTrue(try Record(data: XCTUnwrap(transport.calls.last?.body))["completed"].bool)
        transport.responses[path + "/certificate"] = #"{"holder_name":"Liv","number":"N1"}"#
        try await study.issueCertificate(" Liv ", api: session.api)
        XCTAssertEqual(study.course["certificate"]["number"].string, "N1")
        XCTAssertEqual(try Record(data: XCTUnwrap(transport.calls.last?.body))["holder_name"].string, "Liv")
        do {
            try await study.issueCertificate("Liv", api: session.api)
            XCTFail("Duplicate certificate")
        } catch {}
    }
    func testOrderMovesConflictAndLostLesson() throws {
        let initial = CourseOutline(try Record(data: Data(course.utf8)))
        var draft = initial
        draft.move("q", to: "b")
        draft.modules.swapAt(0, 1)
        let saved = Record(try draft.data(original: initial, latest: initial))
        XCTAssertEqual(saved["modules"].array[0]["lesson_ids"].array.map(\.string), ["x", "q"])
        XCTAssertThrowsError(try draft.data(original: initial, latest: draft))
        draft.modules[0].lessons.removeLast()
        XCTAssertThrowsError(try draft.data(original: initial, latest: initial))
        draft.modules[0].lessons.append("x")
        XCTAssertThrowsError(try draft.data(original: initial, latest: initial))
    }
    func testScheduleAndTierAccess() throws {
        var draft = TimedModule(Record(["title": "Drucken", "release_days": 3]))
        XCTAssertFalse(try Record(draft.data())["release_at"].exists)
        draft.schedule = .fixed
        XCTAssertFalse(try Record(draft.data())["release_days"].exists)
        XCTAssertNotNil(try Record(draft.data())["release_at"].string.apiDate)
        draft.schedule = .relative
        draft.days = 366
        XCTAssertThrowsError(try draft.data())
        var access = OfferAccess(Record(["tier_ids": ["archived", "current"]]))
        XCTAssertTrue(try access.changes().isEmpty)
        access.tiers.remove("current")
        XCTAssertEqual(try access.changes()["tier_ids"] as? [String], ["archived"])
    }
    func testAuthorQuizAndTextPayloads() throws {
        var draft = LessonDraft()
        draft.title = "Fragen"
        XCTAssertThrowsError(try draft.data(module: "a"))
        draft.blocks = [WritingBlock(kind: "heading", content: Record(["text": "Hallo", "level": 2]), locked: false)]
        let text = Record(try draft.data(module: "a"))
        XCTAssertEqual(text["blocks"].array.map { $0["kind"].string }, ["heading"])
        XCTAssertEqual(text["module_id"].string, "a")
        draft.kind = "quiz"
        draft.id = "saved"
        draft.quiz.questions[0].text = "Womit?"
        draft.quiz.questions[0].answers = [.init(text: "Öl"), .init(text: "Wasser")]
        XCTAssertThrowsError(try draft.data(module: "a"))
        draft.quiz.questions[0].answers[1].correct = true
        let update = Record(try draft.data(module: "a"))
        XCTAssertNil(update.object["module_id"])
        XCTAssertNil(update.object["kind"])
        XCTAssertTrue(update["quiz"]["questions"].array[0]["answers"].array[1]["correct"].bool)
        draft.quiz.percent = 101
        XCTAssertThrowsError(try draft.data(module: "a"))
        draft.kind = "file"
        XCTAssertThrowsError(try draft.data(module: "a"))
        draft.mediaID = "file1"
        XCTAssertNil(try draft.data(module: "a")["quiz"])
    }
    func testCourseWindows() async throws {
        let transport = TestTransport()
        let session = transport.makeSession()
        transport.responses[path] = course
        transport.responses["/v1/courses/c"] = course
        transport.responses["/v1/courses"] = "{\"items\":[" + course + "]}"
        transport.responses[path + "/lessons/q"] = quiz
        transport.responses[path + "/lessons/q/progress"] = course
        transport.responses["/v1/courses/c/lessons/q"] =
            #"{"id":"q","title":"Übung","kind":"quiz","module_id":"a","quiz":{"pass_percent":50,"questions":[{"question":"Frage","answers":[{"text":"a","correct":true},{"text":"b","correct":false}]}]}}"#
        await session.verify()
        let row = try Record(data: Data(course.utf8))
        try await exerciseStudioWindows(
            [
                AnyView(CourseReader(id: "c")), AnyView(CourseReader(id: "c", initial: "q")), AnyView(CourseCatalog()),
                AnyView(CourseWorkshop(id: "c")), AnyView(CourseOrderEditor(course: row) { _ in }),
                AnyView(LessonEditor(route: "/courses/c", module: "a", summary: Record(["id": "q"])) {}),
            ], session: session)
        XCTAssertFalse(transport.calls.contains { $0.method == .post || $0.method == .delete || $0.method == .patch })
    }
}

@MainActor func exerciseStudioWindows(_ screens: [AnyView], session: Session) async throws {
    let window = NSWindow(
        contentRect: NSRect(x: 0, y: 0, width: 815, height: 680), styleMask: [.titled, .resizable], backing: .buffered,
        defer: false)
    window.isReleasedWhenClosed = false
    defer { window.close() }
    for screen in screens {
        let view = NSHostingView(
            rootView: NavigationStack { screen }.environment(session).environment(MacNavigation()).environment(
                Community(api: session.api, shelf: session.shelf)))
        window.contentView = view
        view.layoutSubtreeIfNeeded()
        try await Task.sleep(for: .milliseconds(110))
        XCTAssertGreaterThan(view.bounds.height, 450)
        XCTAssertLessThanOrEqual(view.bounds.width, 815)
    }
}

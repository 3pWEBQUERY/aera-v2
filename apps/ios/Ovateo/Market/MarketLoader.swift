import Foundation
import Observation

@MainActor @Observable final class MarketLoader<Value: Decodable> {
    private(set) var value: Value?
    private(set) var loading = false
    private(set) var errorText: String?
    private var route = ""
    private var revision = 0

    func fetch(_ path: String, api: API, debounce: Bool = false) async {
        revision += 1
        let current = revision
        if path != route { value = nil; route = path }
        loading = true
        errorText = nil
        defer { if revision == current { loading = false } }
        do {
            if debounce { try await Task.sleep(for: .milliseconds(300)) }
            guard !Task.isCancelled, current == revision else { return }
            let next: Value = try await api.get(path)
            guard !Task.isCancelled, current == revision else { return }
            value = next
        } catch {
            guard !Task.isCancelled, current == revision else { return }
            if case APIError.service(let code, _) = error, [403, 404].contains(code) { value = nil }
            errorText = error.localizedDescription
        }
    }
}

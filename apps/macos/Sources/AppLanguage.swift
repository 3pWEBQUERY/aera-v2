import SwiftUI

enum MacLanguage {
    static let preference = "mac.language"
    static let options = [
        ("de", "Deutsch"), ("en", "English"), ("fr", "Français"), ("it", "Italiano"),
        ("es", "Español"), ("pt", "Português"), ("nl", "Nederlands"),
    ]
    static func supported(_ code: String?) -> String? {
        options.first { $0.0 == code }?.0
    }
    static func resolve(_ choice: String, account: String?) -> String {
        supported(choice) ?? supported(account) ?? "de"
    }
    // App commands live outside the view hierarchy and don't inherit the window's locale.
    static func text(_ key: String, _ code: String) -> String {
        guard let valid = supported(code),
            let path = Bundle.main.path(forResource: valid, ofType: "lproj"),
            let bundle = Bundle(path: path)
        else { return key }
        return bundle.localizedString(forKey: key, value: key, table: nil)
    }
}

struct LanguageMenu: View {
    @AppStorage(MacLanguage.preference) private var choice = ""
    var body: some View {
        Menu {
            Picker("Sprache der App", selection: $choice) {
                Text("Kontosprache verwenden").tag("")
                Divider()
                ForEach(MacLanguage.options, id: \.0) { code, name in
                    Text(verbatim: name).tag(code)
                }
            }.pickerStyle(.inline).labelsHidden()
        } label: {
            Label("Sprache der App", systemImage: "globe")
        }
        .labelStyle(.iconOnly).menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
        .help("Sprache der App")
    }
}

extension MacLanguage {
    // Runtime values are never used as a format string, including server errors.
    static func label(_ key: String, _ locale: Locale) -> String {
        guard !key.contains("%@"), !key.contains("%lld"),
            let code = locale.language.languageCode?.identifier, supported(code) != nil,
            let path = Bundle.main.path(forResource: code, ofType: "lproj"),
            let bundle = Bundle(path: path)
        else { return key }
        let missing = "\u{1F}"
        let translated = bundle.localizedString(forKey: key, value: missing, table: nil)
        return translated == missing ? key : translated.replacingOccurrences(of: "%%", with: "%")
    }
}

struct MacMessage: View {
    let message: String
    @Environment(\.locale) private var locale
    init(_ message: String) { self.message = message }
    var body: some View { Text(verbatim: MacLanguage.label(message, locale)) }
}

extension StudioField {
    func localizedTitle(_ locale: Locale) -> String {
        MacLanguage.label(DeskText.label(key), locale) + (key.hasSuffix("_bps") ? " (%)" : "")
    }

    func heading(for locale: Locale) -> String {
        if type == "variant", let title = child("content")?.child("title")?.text.nonempty {
            return title
        }
        for key in ["name", "title", "label", "question", "text"] {
            if let value = child(key)?.text.nonempty { return value }
        }
        return MacLanguage.label(childLabel, locale)
    }
}

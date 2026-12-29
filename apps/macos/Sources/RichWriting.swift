import AppKit
import SwiftUI

/// TextKit and the HTTP API both use UTF-16 offsets. Do not count grapheme clusters here.
enum MacTextFormat {
    static let spoiler = NSAttributedString.Key("com.ovateo.spoiler")
    static let code = NSAttributedString.Key("com.ovateo.code")
    static let mention = NSAttributedString.Key("com.ovateo.mention")
    static func address(_ value: String) -> URL? {
        let raw = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.utf16.count <= 2000, let url = URL(string: raw),
            ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.host?.isEmpty == false,
            url.user == nil, url.password == nil
        else { return nil }
        return url
    }
    static func attributed(_ source: Record) -> NSAttributedString {
        let text = source["text"].string
        let value = NSMutableAttributedString(
            string: text, attributes: [.font: NSFont.systemFont(ofSize: 16), .foregroundColor: NSColor.labelColor])
        for style in source["styles"].array {
            let start = style["from"].number
            let end = style["to"].number
            guard start >= 0, end > start, end <= value.length else { continue }
            let range = NSRange(location: start, length: end - start)
            switch style["type"].string {
            case "bold", "italic":
                font(
                    value, range, trait: style["type"].string == "bold" ? .boldFontMask : .italicFontMask, active: true)
            case "strike":
                value.addAttribute(.strikethroughStyle, value: NSUnderlineStyle.single.rawValue, range: range)
            case "link":
                if let url = address(style["href"].string) { value.addAttribute(.link, value: url, range: range) }
            case "code":
                value.addAttribute(code, value: true, range: range)
                value.addAttribute(.backgroundColor, value: NSColor.quaternaryLabelColor, range: range)
            case "spoiler":
                value.addAttribute(spoiler, value: true, range: range)
                value.addAttribute(
                    .underlineStyle, value: NSUnderlineStyle.patternDot.rawValue | NSUnderlineStyle.single.rawValue,
                    range: range)
            case "mention":
                if UUID(uuidString: style["user_id"].string) != nil {
                    value.addAttribute(mention, value: style["user_id"].string, range: range)
                    value.addAttribute(.foregroundColor, value: NSColor.controlAccentColor, range: range)
                }
            default: break
            }
        }
        return value
    }
    static func font(_ value: NSMutableAttributedString, _ range: NSRange, trait: NSFontTraitMask, active: Bool) {
        let copy = NSAttributedString(attributedString: value)
        copy.enumerateAttribute(.font, in: range) { raw, part, _ in
            let current = raw as? NSFont ?? .systemFont(ofSize: 16)
            let manager = NSFontManager.shared
            let next =
                active ? manager.convert(current, toHaveTrait: trait) : manager.convert(current, toNotHaveTrait: trait)
            value.addAttribute(.font, value: next, range: part)
        }
    }
    static func styles(_ value: NSAttributedString, forum: Bool = false) -> [[String: Any]] {
        var result = [[String: Any]]()
        let range = NSRange(location: 0, length: value.length)
        for kind in ["bold", "italic", "strike", "link"] + (forum ? ["code", "spoiler", "mention"] : []) {
            value.enumerateAttributes(in: range) { attributes, part, _ in
                var match = false
                var href: String?
                var user: String?
                switch kind {
                case "bold", "italic":
                    if let font = attributes[.font] as? NSFont {
                        match = NSFontManager.shared.traits(of: font).contains(
                            kind == "bold" ? .boldFontMask : .italicFontMask)
                    }
                case "code": match = attributes[code] != nil
                case "spoiler": match = attributes[spoiler] != nil
                case "mention":
                    user = attributes[mention] as? String
                    match = user != nil
                case "strike": match = (attributes[.strikethroughStyle] as? NSNumber)?.intValue ?? 0 != 0
                default:
                    let raw = (attributes[.link] as? URL)?.absoluteString ?? (attributes[.link] as? String) ?? ""
                    href = address(raw)?.absoluteString
                    match = href != nil
                }
                guard match else { return }
                if let last = result.last, last["type"] as? String == kind, last["to"] as? Int == part.location,
                    last["href"] as? String == href, last["user_id"] as? String == user
                {
                    result[result.count - 1]["to"] = NSMaxRange(part)
                } else {
                    var style: [String: Any] = ["type": kind, "from": part.location, "to": NSMaxRange(part)]
                    style["href"] = href
                    style["user_id"] = user
                    result.append(style)
                }
            }
        }
        return result
    }
    static func display(_ content: Record, kind: String) -> AttributedString {
        let value = NSMutableAttributedString(attributedString: attributed(content))
        if kind == "list" {
            let lines = value.string.components(separatedBy: "\n")
            var position = value.length
            for i in lines.indices.reversed() {
                position -= lines[i].utf16.count
                value.insert(NSAttributedString(string: content["ordered"].bool ? "\(i+1). " : "• "), at: position)
                position -= 1
            }
        } else if kind == "heading" || kind == "quote" {
            let range = NSRange(location: 0, length: value.length)
            font(value, range, trait: kind == "heading" ? .boldFontMask : .italicFontMask, active: true)
            if kind == "heading" {
                let copy = NSAttributedString(attributedString: value)
                copy.enumerateAttribute(.font, in: range) { raw, part, _ in
                    guard let font = raw as? NSFont else { return }
                    value.addAttribute(
                        .font,
                        value: NSFontManager.shared.convert(font, toSize: content["level"].number == 3 ? 18 : 22),
                        range: part)
                }
            }
        }
        return (try? AttributedString(value, including: \.appKit)) ?? AttributedString(value.string)
    }
}

struct StyledBlock: View {
    let kind: String
    let content: Record
    private var formatted: some View {
        Text(MacTextFormat.display(content, kind: kind))
            .lineSpacing(4).textSelection(.enabled)
            .padding(.leading, kind == "quote" ? 14 : 0)
            .overlay(alignment: .leading) { if kind == "quote" { Color.ovateo.frame(width: 3) } }
    }
    var body: some View {
        if content["styles"].array.contains(where: { $0["type"].string == "spoiler" }) {
            DisclosureGroup("Spoiler anzeigen") { formatted }
        } else {
            formatted
        }
    }
}

struct WritingBlock: Identifiable {
    let id = UUID()
    var kind: String
    var content: Record
    var locked: Bool
    init(kind: String = "paragraph", content: Record = Record(), locked: Bool = true) {
        self.kind = kind
        self.content = content
        self.locked = locked
    }
    var text: String { content["text"].string }
    static func read(_ rows: [Record], open: Bool) -> [Self] {
        let marked = rows.contains { $0["kind"].string.hasPrefix("paywall_") }
        var locked = !marked
        return rows.compactMap { row in
            let kind = row["kind"].string
            if kind == "paywall_start" || kind == "paywall_end" {
                locked = kind == "paywall_start"
                return nil
            }
            return Self(kind: kind, content: row["content"], locked: open ? locked : row["is_locked"].bool)
        }
    }
    static func encode(_ blocks: [Self]) throws -> [[String: Any]] {
        var output = [[String: Any]]()
        var locked = false
        let allLocked = blocks.allSatisfy(\.locked)
        var count = 0
        for block in blocks {
            guard !block.text.trimmedMarketText.isEmpty,
                ["paragraph", "heading", "quote", "list"].contains(block.kind),
                block.content["styles"].array.count <= 2000
            else { throw EditFailure("Überprüfe die Textabschnitte und ihre Formatierung.") }
            if !allLocked && locked != block.locked {
                locked = block.locked
                output.append(["kind": locked ? "paywall_start" : "paywall_end", "content": [String: String]()])
            }
            count += block.text.utf16.count
            output.append(["kind": block.kind, "content": block.content.raw])
        }
        // Without a marker the server treats all text as protected on a restricted post.
        if !blocks.isEmpty && blocks.allSatisfy({ !$0.locked }) {
            output.append(["kind": "paywall_start", "content": [String: String]()])
        }
        guard output.count <= 500, count <= 50000 else {
            throw EditFailure("Maximal 500 Abschnitte mit insgesamt 50 000 Zeichen.")
        }
        return output
    }
}

@MainActor private final class WritingSelection {
    weak var view: NSTextView?
    func insert(_ member: Record) {
        guard let view, let content = ForumWriting.mention(member) else { return }
        let name = NSMutableAttributedString(attributedString: MacTextFormat.attributed(content))
        name.append(
            NSAttributedString(
                string: " ", attributes: [.font: NSFont.systemFont(ofSize: 16), .foregroundColor: NSColor.labelColor]))
        view.insertText(name, replacementRange: view.selectedRange())
        view.window?.makeFirstResponder(view)
    }
    func format(_ kind: String, url: URL? = nil) {
        guard let view, let storage = view.textStorage else { return }
        let selected = view.selectedRange()
        guard selected.length > 0, NSMaxRange(selected) <= storage.length else {
            NSSound.beep()
            return
        }
        let before = storage.attributes(at: selected.location, effectiveRange: nil)
        guard view.shouldChangeText(in: selected, replacementString: nil) else { return }
        storage.beginEditing()
        switch kind {
        case "bold", "italic":
            let trait: NSFontTraitMask = kind == "bold" ? .boldFontMask : .italicFontMask
            let current = (before[.font] as? NSFont) ?? .systemFont(ofSize: 16)
            MacTextFormat.font(
                storage, selected, trait: trait, active: !NSFontManager.shared.traits(of: current).contains(trait))
        case "spoiler", "code":
            let flag = kind == "spoiler" ? MacTextFormat.spoiler : MacTextFormat.code
            let visual: NSAttributedString.Key = kind == "spoiler" ? .underlineStyle : .backgroundColor
            if before[flag] != nil {
                storage.removeAttribute(flag, range: selected)
                storage.removeAttribute(visual, range: selected)
            } else {
                storage.addAttribute(flag, value: true, range: selected)
                if kind == "spoiler" {
                    storage.addAttribute(
                        visual, value: NSUnderlineStyle.patternDot.rawValue | NSUnderlineStyle.single.rawValue,
                        range: selected)
                } else {
                    storage.addAttribute(visual, value: NSColor.quaternaryLabelColor, range: selected)
                }
            }
        case "strike":
            if before[.strikethroughStyle] != nil {
                storage.removeAttribute(.strikethroughStyle, range: selected)
            } else {
                storage.addAttribute(.strikethroughStyle, value: 1, range: selected)
            }
        case "link":
            if let url {
                storage.addAttribute(.link, value: url, range: selected)
            } else {
                storage.removeAttribute(.link, range: selected)
            }
        default: break
        }
        storage.endEditing()
        view.didChangeText()
        view.setSelectedRange(selected)
        view.window?.makeFirstResponder(view)
    }
}

private final class WritingTextView: NSTextView {
    override func paste(_ sender: Any?) { pasteAsPlainText(sender) }
}

private struct WritingArea: NSViewRepresentable {
    let selection: WritingSelection
    @Binding var value: NSAttributedString
    func makeCoordinator() -> Coordinator { Coordinator($value) }
    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSScrollView()
        let view = WritingTextView(frame: .zero)
        view.delegate = context.coordinator
        view.isRichText = true
        view.allowsUndo = true
        view.importsGraphics = false
        view.allowsImageEditing = false
        view.isAutomaticLinkDetectionEnabled = false
        view.isAutomaticTextReplacementEnabled = false
        view.isHorizontallyResizable = false
        view.isVerticallyResizable = true
        view.minSize = .zero
        view.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        view.autoresizingMask = [.width]
        view.textContainer?.containerSize = NSSize(
            width: scroll.contentSize.width, height: CGFloat.greatestFiniteMagnitude)
        view.textContainer?.widthTracksTextView = true
        view.textContainerInset = NSSize(width: 12, height: 12)
        view.textStorage?.setAttributedString(value)
        view.typingAttributes = [.font: NSFont.systemFont(ofSize: 16), .foregroundColor: NSColor.labelColor]
        view.setAccessibilityLabel("Abschnitt bearbeiten")
        scroll.documentView = view
        scroll.hasVerticalScroller = true
        scroll.borderType = .bezelBorder
        selection.view = view
        DispatchQueue.main.async { [weak view] in if let view { view.window?.makeFirstResponder(view) } }
        return scroll
    }
    func updateNSView(_ nsView: NSScrollView, context: Context) { context.coordinator.text = $value }
    final class Coordinator: NSObject, NSTextViewDelegate {
        var text: Binding<NSAttributedString>
        init(_ text: Binding<NSAttributedString>) { self.text = text }
        func textDidChange(_ notification: Notification) {
            guard let view = notification.object as? NSTextView else { return }
            text.wrappedValue = NSAttributedString(attributedString: view.attributedString())
        }
    }
}

struct BlockWriter: View {
    @Environment(\.dismiss) private var dismiss
    @State private var selection = WritingSelection()
    @State private var block: WritingBlock
    @State private var value: NSAttributedString
    @State private var format: String
    @State private var link = ""
    @State private var linking = false
    @State private var naming = false
    let forum: String?
    let restricted: Bool
    let save: (WritingBlock) -> Void
    init(_ block: WritingBlock, restricted: Bool, forum: String? = nil, save: @escaping (WritingBlock) -> Void) {
        self.restricted = restricted
        self.save = save
        self.forum = forum
        _block = State(initialValue: block)
        _value = State(initialValue: MacTextFormat.attributed(block.content))
        let variant =
            block.kind == "list" && block.content["ordered"].bool
            ? "numbered" : block.kind == "heading" && block.content["level"].number == 3 ? "subheading" : block.kind
        _format = State(initialValue: variant)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Picker("Abschnitt", selection: $format) {
                    Text("Absatz").tag("paragraph")
                    Text("Überschrift").tag("heading")
                    Text("Zwischenüberschrift").tag("subheading")
                    Text("Aufzählung").tag("list")
                    Text("Nummerierte Liste").tag("numbered")
                    Text("Zitat").tag("quote")
                    if forum != nil { Text("Codeblock").tag("code") }
                }.labelsHidden().fixedSize()
                Divider().frame(height: 20)
                if format != "code" {
                    Button("Fett", systemImage: "bold") { selection.format("bold") }.keyboardShortcut("b").help("Fett")
                    Button("Kursiv", systemImage: "italic") { selection.format("italic") }.keyboardShortcut("i").help(
                        "Kursiv")
                    Button("Durchgestrichen", systemImage: "strikethrough") { selection.format("strike") }.help(
                        "Durchgestrichen")
                    Button("Link", systemImage: "link") { linking = true }.keyboardShortcut("k").help("Link")
                        .popover(isPresented: $linking) {
                            VStack(alignment: .leading) {
                                TextField("https://…", text: $link)
                                HStack {
                                    Button("Link entfernen") {
                                        selection.format("link")
                                        linking = false
                                    }
                                    Spacer()
                                    Button("Einfügen") {
                                        if let url = MacTextFormat.address(link) {
                                            selection.format("link", url: url)
                                            linking = false
                                        }
                                    }.disabled(MacTextFormat.address(link) == nil)
                                }
                            }.padding().frame(width: 360).labelStyle(.titleOnly)
                        }
                    if let forum {
                        Button("Code", systemImage: "chevron.left.forwardslash.chevron.right") {
                            selection.format("code")
                        }.help("Code")
                        Button("Spoiler", systemImage: "eye.slash") { selection.format("spoiler") }.help("Spoiler")
                        Button("Person erwähnen", systemImage: "at") { naming = true }.help("Person erwähnen")
                            .popover(isPresented: $naming) {
                                ForumPeople(forum: forum) { member in
                                    naming = false
                                    selection.insert(member)
                                }.labelStyle(.titleAndIcon)
                            }
                    }
                }
                Spacer()
                if restricted { Toggle("Geschützt", isOn: $block.locked) }
            }.labelStyle(.iconOnly)
            WritingArea(selection: selection, value: $value).frame(minHeight: 200)
            HStack {
                Text("Markiere Text, um ihn zu formatieren.").foregroundStyle(.secondary)
                Spacer()
                Button("Abbrechen") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Übernehmen") {
                    var content: [String: Any] = ["text": value.string]
                    if format != "code" { content["styles"] = MacTextFormat.styles(value, forum: forum != nil) }
                    block.kind = format
                    if format == "heading" || format == "subheading" {
                        content["level"] = format == "heading" ? 2 : 3
                        block.kind = "heading"
                    }
                    if format == "list" || format == "numbered" {
                        content["ordered"] = format == "numbered"
                        block.kind = "list"
                    }
                    block.content = Record(content)
                    save(block)
                    dismiss()
                }.keyboardShortcut(.return, modifiers: .command).buttonStyle(.borderedProminent)
                    .disabled(value.string.trimmedMarketText.isEmpty || value.length > (forum == nil ? 50000 : 20000))
            }
        }.padding(20).frame(minWidth: 610, idealWidth: 710, minHeight: 360, idealHeight: 450)
            .interactiveDismissDisabled()
    }
}

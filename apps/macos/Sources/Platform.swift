import Security
import SwiftUI
import ImageIO
@preconcurrency import WebRTC

// Platform-specific rendering for the SwiftUI components shared with iOS.
typealias UIImage = NSImage

extension NSImage {
    var cgImage: CGImage? { cgImage(forProposedRect: nil, context: nil, hints: nil) }
    convenience init(cgImage: CGImage) { self.init(cgImage: cgImage, size: .zero) }

    func compressedJPEG(size: CGSize) throws -> Data {
        guard let source = cgImage, let context = CGContext(data: nil,
            width: max(1, Int(size.width)), height: max(1, Int(size.height)), bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { throw APIError.unexpected }
        let rect = CGRect(x: 0, y: 0, width: context.width, height: context.height)
        context.setFillColor(CGColor.white)
        context.fill(rect)
        context.interpolationQuality = .high
        context.draw(source, in: rect)
        guard let output = context.makeImage(), let bytes = NSBitmapImageRep(cgImage: output)
            .representation(using: .jpeg, properties: [.compressionFactor: 0.84]) else { throw APIError.unexpected }
        return bytes
    }
}

extension Image {
    init(uiImage: NSImage) { self.init(nsImage: uiImage) }
}

extension Color {
    static let ovateo = Color(nsColor: NSColor(name: nil) { appearance in
        appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            ? NSColor(srgbRed: 0.55, green: 0.67, blue: 1, alpha: 1)
            : NSColor(srgbRed: 0.16, green: 0.31, blue: 0.90, alpha: 1)
    })
    enum Surface { case systemBackground, systemGroupedBackground, secondarySystemBackground, tertiarySystemFill }
    init(uiColor: Surface) {
        switch uiColor {
        case .systemBackground: self.init(nsColor: .textBackgroundColor)
        case .systemGroupedBackground: self.init(nsColor: .windowBackgroundColor)
        case .secondarySystemBackground: self.init(nsColor: .controlBackgroundColor)
        case .tertiarySystemFill: self = .secondary.opacity(0.1)
        }
    }
}

extension ToolbarItemPlacement {
    static var topBarTrailing: Self { .primaryAction }
}
extension SearchFieldPlacement {
    enum Display { case always }
    static func navigationBarDrawer(displayMode: Display) -> Self { .toolbar }
}
enum MobileTitle { case inline }
enum MobileKeyboard { case URL, asciiCapable, emailAddress, decimalPad, phonePad, numberPad, `default` }
enum MobileCapitalization { case never, characters }
extension View {
    // Mac uses the window title and the hardware keyboard for these fields.
    func navigationBarTitleDisplayMode(_ mode: MobileTitle) -> Self { self }
    func keyboardType(_ type: MobileKeyboard) -> Self { self }
    func textInputAutocapitalization(_ mode: MobileCapitalization) -> Self { self }
    func fullScreenCover<Content: View>(isPresented: Binding<Bool>, @ViewBuilder content: @escaping () -> Content) -> some View {
        sheet(isPresented: isPresented) {
            content().frame(minWidth: 660, idealWidth: 880, minHeight: 450, idealHeight: 610)
        }
    }
}

struct VideoSurface: NSViewRepresentable {
    let track: RTCVideoTrack
    final class Coordinator { var track: RTCVideoTrack? }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeNSView(context: Context) -> RTCMTLNSVideoView { RTCMTLNSVideoView(frame: .zero) }
    func updateNSView(_ view: RTCMTLNSVideoView, context: Context) {
        guard context.coordinator.track !== track else { return }
        context.coordinator.track?.remove(view)
        context.coordinator.track = track
        track.add(view)
    }
    static func dismantleNSView(_ view: RTCMTLNSVideoView, coordinator: Coordinator) { coordinator.track?.remove(view) }
}

struct ZoomImage: NSViewRepresentable {
    let image: NSImage
    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSScrollView()
        scroll.drawsBackground = false
        scroll.allowsMagnification = true
        scroll.minMagnification = 1
        scroll.maxMagnification = 8
        let picture = NSImageView(image: image)
        picture.imageScaling = .scaleProportionallyUpOrDown
        picture.frame = scroll.contentView.bounds
        picture.autoresizingMask = [.width, .height]
        scroll.documentView = picture
        return scroll
    }
    func updateNSView(_ nsView: NSScrollView, context: Context) {}
}

struct FileShare: View {
    let file: SharedFile
    @Environment(\.dismiss) private var dismiss
    @State private var issue: String?
    var body: some View {
        VStack(spacing: 18) {
            Image(nsImage: NSWorkspace.shared.icon(forFile: file.url.path)).resizable().frame(width: 64, height: 64)
            Text(file.url.lastPathComponent).font(.headline).lineLimit(2)
            HStack {
                Button("Schliessen") { dismiss() }.keyboardShortcut(.cancelAction)
                ShareLink(item: file.url)
                Button("Sichern …") {
                    let panel = NSSavePanel()
                    panel.nameFieldStringValue = file.url.lastPathComponent
                    guard panel.runModal() == .OK, let url = panel.url else { return }
                    do {
                        try Data(contentsOf: file.url, options: .mappedIfSafe).write(to: url, options: .atomic)
                        dismiss()
                    } catch { issue = error.localizedDescription }
                }.keyboardShortcut(.defaultAction)
            }
        }.padding(28).frame(width: 440).problem($issue)
            .onDisappear { try? FileManager.default.removeItem(at: file.url.deletingLastPathComponent()) }
    }
}
extension View {
    func problem(_ message: Binding<String?>) -> some View {
        alert("Ovateo", isPresented: Binding(get: { message.wrappedValue != nil },
                                            set: { if !$0 { message.wrappedValue = nil } })) {
            Button("OK", role: .cancel) { message.wrappedValue = nil }
        } message: { MacMessage(message.wrappedValue ?? "") }
    }
}
struct ProfileButton: View {
    var size: CGFloat = 38
    @Environment(Session.self) private var session

    var body: some View {
        if let member = session.member {
            NavigationLink {
                if let current = session.member { ProfileView(user: current) }
            } label: {
                Picture(photo: member.avatar, initials: member.name)
                    .frame(width: size, height: size)
                    .clipShape(Circle())
                    .overlay(Circle().strokeBorder(Color.primary.opacity(0.12), lineWidth: 0.5))
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Profil")
            .accessibilityIdentifier("profile-avatar")
        }
    }
}
struct Wordmark: View {
    var size: CGFloat = 28
    var body: some View {
        HStack(spacing: size * 0.10) {
            Canvas { context, rect in
                let scale = rect.width / 32
                var path = Path()
                for (x, y, a, b) in [(6,12,4,21), (16,4,10,29), (22,7,18,25), (28,13,26,20)] {
                    path.move(to: CGPoint(x: CGFloat(x) * scale, y: CGFloat(y) * scale))
                    path.addLine(to: CGPoint(x: CGFloat(a) * scale, y: CGFloat(b) * scale))
                }
                context.stroke(path, with: .foreground, style: StrokeStyle(lineWidth: 4.5 * scale, lineCap: .round))
            }
            .frame(width: size, height: size)
            Text(verbatim: "Ovateo").font(.system(size: size, weight: .bold)).tracking(-size * 0.066)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("Ovateo")
    }
}

extension NSImage {
    func byPreparingThumbnail(ofSize limit: CGSize) async -> NSImage? {
        guard let source = cgImage else { return nil }
        return await Task.detached(priority: .userInitiated) {
            let ratio = min(1, limit.width / CGFloat(source.width), limit.height / CGFloat(source.height))
            let size = CGSize(width: max(1, CGFloat(source.width) * ratio), height: max(1, CGFloat(source.height) * ratio))
            guard let context = CGContext(data: nil, width: Int(size.width), height: Int(size.height),
                    bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            context.interpolationQuality = .high
            context.draw(source, in: CGRect(origin: .zero, size: size))
            return context.makeImage().map { NSImage(cgImage: $0, size: .zero) }
        }.value
    }
}

enum MacCapabilities {
    static func entitlement(_ name: String) -> Any? {
        guard let task = SecTaskCreateFromSelf(nil) else { return nil }
        return SecTaskCopyValueForEntitlement(task, name as CFString, nil)
    }
    static var passkeys: Bool {
        let domains = entitlement("com.apple.developer.associated-domains") as? [String]
        return domains?.contains("webcredentials:" + Routes.host) == true
    }
    static var pushEnvironment: String? {
        switch entitlement("com.apple.developer.aps-environment") as? String {
        case "development": return "sandbox"
        case "production": return "production"
        default: return nil
        }
    }
}

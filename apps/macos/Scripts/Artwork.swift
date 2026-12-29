import AppKit

// Vektorpfade aus apps/web/app/icon.svg. Für alle Auflösungen direkt in Pixel rendern.
let folder = URL(fileURLWithPath: "dist", isDirectory: true)
let set = folder.appendingPathComponent("Ovateo.iconset", isDirectory: true)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
func paint(_ url: URL, _ width: Int, _ height: Int, _ scale: Int, _ draw: () -> Void) throws {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width * scale, pixelsHigh: height * scale,
                                  bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                  colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    bitmap.size = NSSize(width: width, height: height)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    draw()
    NSGraphicsContext.restoreGraphicsState()
    try bitmap.representation(using: .png, properties: [:])!.write(to: url)
}
func color(_ rgb: Int) -> NSColor {
    NSColor(srgbRed: CGFloat(rgb >> 16) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
            blue: CGFloat(rgb & 255) / 255, alpha: 1)
}
func logo(in rect: NSRect) {
    let u = rect.width / 32
    func point(_ x: CGFloat, _ y: CGFloat) -> NSPoint { NSPoint(x: rect.minX + u*x, y: rect.maxY - u*y) }
    let bars = NSBezierPath()
    bars.lineCapStyle = .round
    bars.lineWidth = u * 4.5
    bars.move(to: point(6, 12))
    bars.line(to: point(4, 21))
    bars.move(to: point(16, 4))
    bars.line(to: point(10, 29))
    bars.move(to: point(22, 7))
    bars.line(to: point(18, 25))
    bars.move(to: point(28, 13))
    bars.line(to: point(26, 20))
    bars.stroke()
}
let sizes = CommandLine.arguments.contains("--installer") ? [] : [16, 32, 128, 256, 512]
if !sizes.isEmpty {
    try FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
}
for size in sizes {
    for scale in [1, 2] {
        let suffix = scale == 2 ? "@2x" : ""
        try paint(set.appendingPathComponent("icon_\(size)x\(size)\(suffix).png"), size, size, scale) {
            let d = CGFloat(size)
            let box = NSRect(x: 0.095*d, y: 0.10*d, width: 0.81*d, height: 0.81*d)
            let shape = NSBezierPath(roundedRect: box, xRadius: d*0.189, yRadius: d*0.189)
            NSGraphicsContext.saveGraphicsState()
            let shadow = NSShadow()
            shadow.shadowBlurRadius = d*0.034
            shadow.shadowOffset = NSSize(width: 0, height: -d*0.017)
            shadow.shadowColor = NSColor.black.withAlphaComponent(0.34)
            shadow.set()
            color(0x14161b).setFill()
            shape.fill()
            NSGraphicsContext.restoreGraphicsState()
            shape.addClip()
            NSGradient(colors: [color(0x273eac), color(0x111627), color(0x292d3d)])!.draw(in: box, angle: 74)
            NSColor.white.withAlphaComponent(0.18).setStroke()
            shape.lineWidth = d*0.009
            shape.stroke()
            NSColor.white.setStroke()
            logo(in: box.insetBy(dx: d*0.105, dy: d*0.105))
        }
    }
}

if CommandLine.arguments.contains("--icon") { exit(0) }

struct InstallerLayout: Decodable {
    let width, height, inset, iconY, iconSize, textSize: Int
}
let layout = try JSONDecoder().decode(InstallerLayout.self, from:
    Data(contentsOf: URL(fileURLWithPath: "Scripts/InstallerLayout.json")))
let width = CGFloat(layout.width), height = CGFloat(layout.height)
let middle = width / 2, row = height - CGFloat(layout.iconY)
// Finder may show tabs, a path bar and the status bar even with the toolbar hidden.
precondition(layout.iconY + layout.iconSize / 2 + layout.textSize * 2 + 24 <= layout.height - 120)
precondition(layout.inset >= layout.iconSize && layout.width - 2 * layout.inset > 2 * layout.iconSize)

for scale in [1, 2] {
    let name = scale == 2 ? "Install@2x.png" : "Install.png"
    try paint(folder.appendingPathComponent(name), layout.width, layout.height, scale) {
        let rect = NSRect(x: 0, y: 0, width: width, height: height)
        NSGradient(colors: [color(0xe4eaff), color(0xf8faff), color(0xf2f5ff)])!.draw(in: rect, angle: 90)
        func glow(_ point: NSPoint, _ radius: CGFloat, _ ink: Int, _ alpha: CGFloat) {
            let tint = color(ink)
            NSGradient(colors: [tint.withAlphaComponent(alpha), tint.withAlphaComponent(0)])!.draw(
                fromCenter: point, radius: 0, toCenter: point, radius: radius, options: [])
        }
        glow(NSPoint(x: 0, y: height - 36), 315, 0x9fb6ff, 0.43)
        glow(NSPoint(x: width, y: height - 128), 312, 0xbab0ff, 0.31)
        glow(NSPoint(x: middle, y: height - 100), 288, 0xffffff, 0.9)
        glow(NSPoint(x: middle, y: 40), 335, 0xb5ceff, 0.42)

        // Long, fine sound waves echo the mark. Keep the central copy and both captions clear.
        for index in 0...26 {
            let t = CGFloat(index) / 26
            let curve = NSBezierPath()
            curve.move(to: NSPoint(x: -10, y: row + 128 - t * 124))
            curve.curve(to: NSPoint(x: middle, y: row - 159 + t * 30),
                        controlPoint1: NSPoint(x: 90 + t * 56, y: row + 120 - t * 140),
                        controlPoint2: NSPoint(x: 58 + t * 60, y: row - 232 + t * 118))
            curve.curve(to: NSPoint(x: width + 10, y: row + 18 + t * 120),
                        controlPoint1: NSPoint(x: width - 15 - t * 54, y: row - 143 - t * 34),
                        controlPoint2: NSPoint(x: width - 46 + t * 29, y: row + 40 + t * 82))
            curve.lineWidth = 0.72
            color(0x5a76f4).withAlphaComponent(0.085 + 0.10 * (1 - t)).setStroke()
            curve.stroke()
        }
        for x in [CGFloat(layout.inset), width - CGFloat(layout.inset)] {
            glow(NSPoint(x: x, y: row - 26), 146, 0xffffff, 0.88)
        }

        func label(_ text: String, top: CGFloat, size: CGFloat, weight: NSFont.Weight, ink: Int) {
            let style: [NSAttributedString.Key: Any] = [
                .font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color(ink),
                .kern: size > 20 ? -0.85 : -0.12,
            ]
            let s = text as NSString
            let bounds = s.size(withAttributes: style)
            s.draw(at: NSPoint(x: round(middle - bounds.width / 2), y: height - top - ceil(bounds.height)),
                   withAttributes: style)
        }
        color(0x3c52d9).setStroke()
        logo(in: NSRect(x: middle - 17, y: height - 69, width: 34, height: 34))
        label("Ovateo installieren", top: 83, size: 30, weight: .bold, ink: 0x151d39)
        label("Ziehe Ovateo in den Programme-Ordner.", top: 129, size: 16, weight: .regular, ink: 0x465171)
        let arrow = NSBezierPath()
        arrow.move(to: NSPoint(x: middle - 27, y: row))
        arrow.line(to: NSPoint(x: middle + 31, y: row))
        arrow.move(to: NSPoint(x: middle + 18, y: row + 13))
        arrow.line(to: NSPoint(x: middle + 31, y: row))
        arrow.line(to: NSPoint(x: middle + 18, y: row - 13))
        arrow.lineCapStyle = .round
        arrow.lineJoinStyle = .round
        arrow.lineWidth = 4
        color(0x4159dc).setStroke()
        arrow.stroke()
    }
}

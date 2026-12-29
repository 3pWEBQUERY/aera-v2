import AppKit

// Let Foundation encode the file identifier and volume identity on the mounted HFS+ disk.
let url = URL(fileURLWithPath: CommandLine.arguments[1])
let checking = CommandLine.arguments.contains("--verify")
let bookmark = checking ? FileHandle.standardInput.readDataToEndOfFile()
    : try url.bookmarkData(options: [.suitableForBookmarkFile], includingResourceValuesForKeys: nil, relativeTo: nil)
var stale = false
let resolved = try URL(resolvingBookmarkData: bookmark, options: [.withoutUI, .withoutMounting],
                       relativeTo: nil, bookmarkDataIsStale: &stale)
guard resolved.resolvingSymlinksInPath() == url.resolvingSymlinksInPath(), !stale else {
    fatalError("Finder background does not resolve to the mounted image")
}
if checking {
    let layout = try JSONDecoder().decode([String: Int].self, from:
        Data(contentsOf: URL(fileURLWithPath: "Scripts/InstallerLayout.json")))
    guard let image = NSImage(contentsOf: resolved), let width = layout["width"], let height = layout["height"],
          image.size == NSSize(width: width, height: height),
          [1, 2].allSatisfy({ scale in
              image.representations.contains { $0.pixelsWide == width * scale && $0.pixelsHigh == height * scale }
          }) else { fatalError("Finder background is missing or incorrectly scaled") }
} else {
    FileHandle.standardOutput.write(bookmark)
}

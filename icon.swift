import Foundation

// Generate the Dock and sidebar sizes from the shared artwork.
func run(_ executable: String, _ args: [String]) throws {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/" + executable)
    process.arguments = args
    try process.run()
    process.waitUntilExit()
    if process.terminationStatus != 0 { exit(process.terminationStatus) }
}
let icons = "src-tauri/icons"
let set = "src-tauri/target/Workbench.iconset"
try FileManager.default.createDirectory(atPath: set, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "")
        let pixels = String(size * scale)
        try run("sips", ["-z", pixels, pixels, "\(icons)/icon.png", "--out", "\(set)/\(name).png"])
    }
}
try run("iconutil", ["-c", "icns", set, "-o", "\(icons)/Workbench.icns"])
try run("sips", ["-z", "80", "80", "\(icons)/icon.png", "--out", "\(icons)/brand.png"])

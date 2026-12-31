set -eu
version=$(node scripts/version.mjs)
cargo build --manifest-path src-tauri/Cargo.toml --locked --release -j 4
bundle="${BUNDLE:-Workbench.app}"
app="$bundle/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cp src-tauri/target/release/workbench "$app/MacOS/Workbench"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Workbench</string>
<key>CFBundleIdentifier</key><string>local.workbench.tasks</string>
<key>CFBundleName</key><string>Workbench</string>
<key>CFBundleIconFile</key><string>Workbench</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
cp src-tauri/icons/Workbench.icns "$app/Resources/Workbench.icns"
bash scripts/bundle-ripgrep.sh "$app"
codesign --force --sign - "$bundle"

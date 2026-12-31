#!/bin/bash
set -euo pipefail

contents=$1
version=15.1.0
case "$(uname -m)" in
  arm64)
    arch=aarch64
    sha=378e973289176ca0c6054054ee7f631a065874a352bf43f0fa60ef079b6ba715 ;;
  x86_64)
    arch=x86_64
    sha=64811cb24e77cac3057d6c40b63ac9becf9082eedd54ca411b475b755d334882 ;;
  *) echo "Unsupported ripgrep architecture" >&2; exit 1 ;;
esac
name="ripgrep-$version-$arch-apple-darwin"
archive="src-tauri/target/$name.tar.gz"
tmp=$(mktemp -d src-tauri/target/rg.XXXXXXXX)
trap 'rm -rf "$tmp"' EXIT

verify() {
  printf '%s  %s\n' "$sha" "$1" | shasum -a 256 -c -
}
if ! [[ -f "$archive" ]] || ! verify "$archive"; then
  curl -fsSL --retry 3 "https://github.com/BurntSushi/ripgrep/releases/download/$version/$name.tar.gz" -o "$tmp/download"
  verify "$tmp/download"
  mv "$tmp/download" "$archive"
fi
tar -xzf "$archive" -C "$tmp" "$name"/{rg,COPYING,LICENSE-MIT,UNLICENSE}
licenses="$contents/Resources/licenses/ripgrep"
mkdir -p "$licenses"
cp "$tmp/$name"/{COPYING,LICENSE-MIT,UNLICENSE} "$licenses/"
helper="$contents/MacOS/rg"
install -m 755 "$tmp/$name/rg" "$helper"
codesign --force --sign - "$helper"
env -i PATH=/usr/bin:/bin "$helper" --version

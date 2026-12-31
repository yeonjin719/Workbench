#!/bin/bash
# Run only after the entire function has been received when piped from curl.
install_workbench() (
  set -euo pipefail
  export PATH=/usr/bin:/bin:/usr/sbin:/sbin
  umask 077
  fail() { echo "Workbench: $*" >&2; exit 1; }
  fetch() { curl -q -fsSL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 15 "$@"; }
  info() { plutil -extract "$2" raw "$1/Contents/Info.plist" 2>/dev/null; }
  valid() {
    [[ ! -L "$1" && -x "$1/Contents/MacOS/Workbench" ]] &&
      [[ $(info "$1" CFBundleIdentifier) == local.workbench.tasks ]] &&
      [[ v$(info "$1" CFBundleShortVersionString) == "$tag" ]] &&
      codesign --verify --deep --strict "$1"
  }

  [[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || fail "Apple Silicon Mac required."
  [[ $UID != 0 ]] || fail "Run without sudo."
  dest="${WORKBENCH_INSTALL_DIR:-$HOME/Applications}"
  if [[ -z ${WORKBENCH_INSTALL_DIR:-} && ! -e "$dest/Workbench.app" && -d /Applications/Workbench.app ]]; then
    dest=/Applications
  fi
  [[ $dest == /* ]] || fail "Use an absolute installation path."
  app="$dest/Workbench.app"
  if [[ -e "$app" || -L "$app" ]]; then
    [[ ! -L "$app" && $(info "$app" CFBundleIdentifier) == local.workbench.tasks ]] ||
      fail "Unexpected app at $app. No changes made."
  fi

  releases=https://github.com/yeonjin719/Workbench/releases
  latest=$(fetch -I -o /dev/null -w '%{url_effective}' "$releases/latest")
  tag=${latest##*/}
  [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Cannot resolve latest release."
  if valid "$app"; then
    echo "Workbench $tag is up to date. $app"
    exit 0
  fi
  running() {
    local processes
    [[ -d "$app" ]] || return 0
    processes=$(ps -ax -o comm=) || fail "Cannot check running apps."
    if grep -Fx "$app/Contents/MacOS/Workbench" >/dev/null <<< "$processes"; then
      fail "Quit Workbench (⌘Q) and run this command again."
    fi
  }
  running
  mkdir -p "$dest"
  [[ -w "$dest" ]] || fail "Cannot write to $dest."
  lock="$dest/.workbench-install.lock"
  mkdir "$lock" 2>/dev/null || fail "Another installation is in progress. Check $lock."
  trap 'rmdir "$lock"' EXIT
  stage=$(mktemp -d "$dest/.workbench-install.XXXXXXXX")
  cleanup() {
    if [[ -d "$stage/previous.app" && ! -e "$app" ]]; then
      mv "$stage/previous.app" "$app" || echo "Backup: $stage/previous.app" >&2
    fi
    if [[ ! -e "$stage/previous.app" ]]; then rm -rf "$stage"; fi
    rmdir "$lock"
  }
  trap cleanup EXIT
  trap 'exit 1' HUP INT TERM
  cd "$stage"
  zip="Workbench-$tag-macOS-arm64.zip"
  url="$releases/download/$tag/$zip"
  echo "Downloading Workbench ${tag}..."
  fetch "$url.sha256" -o checksum
  expected=$(awk 'NR == 1 { print $1 }' checksum)
  [[ $expected =~ ^[0-9a-fA-F]{64}$ ]] || fail "Invalid SHA-256 file."
  fetch "$url" -o "$zip"
  printf '%s  %s\n' "$expected" "$zip" | shasum -a 256 -c - || fail "Checksum mismatch."
  ditto -x -k "$zip" unpacked
  new="$stage/unpacked/Workbench.app"
  valid "$new" || fail "Invalid app, signature, or version."
  running
  if [[ -d "$app" ]]; then mv "$app" "$stage/previous.app"; fi
  mv "$new" "$app"
  echo "Installed Workbench $tag at $app"
  if [[ -d "$stage/previous.app" ]]; then
    rm -f "$zip" checksum
    echo "Previous version: $stage/previous.app"
  fi
)
install_workbench

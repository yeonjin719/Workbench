set -eu
dest=src-tauri/target/check
mkdir -p "$dest"
cp index.html "$dest/"
cp -R node_modules/material-icon-theme/icons "$dest/"
node_modules/.bin/esbuild tests/smoke.js --bundle --outfile="$dest/app.js" \
  --alias:@tauri-apps/api/core=./tests/mock.js \
  --alias:@tauri-apps/api/event=./tests/mock.js \
  --alias:@tauri-apps/api/window=./tests/mock.js
browser=${CHROME:-$(find "$HOME/Library/Caches/ms-playwright" -name chrome-headless-shell -type f | head -1)}
"$browser" --disable-background-networking --disable-gpu --virtual-time-budget=3200 --dump-dom "file://$PWD/$dest/index.html" | grep -o 'PASS myPR[^<]*'

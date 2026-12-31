set -eu
dest=src-tauri/target/check
mkdir -p "$dest"
cp index.html src-tauri/icons/brand.png "$dest/"
cp -R node_modules/material-icon-theme/icons "$dest/"
node_modules/.bin/esbuild tests/smoke.js --bundle --outfile="$dest/app.js" \
  --alias:@tauri-apps/api/core=./tests/mock.js \
  --alias:@tauri-apps/api/event=./tests/mock.js \
  --alias:@tauri-apps/api/window=./tests/mock.js
browser=${CHROME:-$(find "$HOME/Library/Caches/ms-playwright" -name chrome-headless-shell -type f | head -1)}
"$browser" --disable-background-networking --disable-gpu --virtual-time-budget=15000 --dump-dom "file://$PWD/$dest/index.html" | grep -oE '(PASS myPR|FAILED )[^<]*' | awk '{print; if ($1=="FAILED") exit 1; pass=1} END{if (!pass) exit 1}'

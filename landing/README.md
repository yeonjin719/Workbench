# Workbench landing page

Run `npm ci` and `npm run dev` inside `landing/`. This Next.js site builds separately from the Tauri app. Use `npm run build` to export a static site in `out/` for hosting at a domain root.

For the smoke test, serve the build with `python3 -m http.server 4186 --bind 127.0.0.1 --directory out` and run `npm test` in another terminal with Chrome installed. Set URL to use a different preview server.

The preview uses synthetic changes. Download links are pinned to v1.0.0 in `app/page.jsx`. Check the release asset and app languages when changing the version.

[React Bits](https://github.com/DavidHDev/react-bits) by David Haz provides Magnet and BlurText. BlurText uses an inline wrapper for the heading. See [license](public/react-bits-license.txt).

The gallery uses Korean UI captures from the Workbench frontend in Chrome with synthetic Tauri responses, including sample terminal output and chat. Git and PR views use v1.0.0. The Codex panel uses development commit f9c2a57. The interactive demo compiles the desktop frontend from that same development commit. When the pinned commit is missing, the build fetches it from the public Workbench repository into the ignored .preview directory. Git, tar and npm are required. The first run installs the desktop lockfile under .preview and emits browser assets into public/workbench. Both directories are generated.

The frame runs with scripts only and in-memory storage. The bridge supplies synthetic worktrees, a local PR thread, preset Codex edits and a small set of simulated CLI commands. No shell, repository, clipboard integration or AI service is connected. Reset the demo to discard edits.

### Search and sharing

The English page lives at `/` and Korean at `/ko/`. Both are pre-rendered. Production builds on Vercel use `VERCEL_PROJECT_PRODUCTION_URL`. To override it or use another host, set `SITE_URL` to the public HTTPS origin before building. Serve the export at the domain root. Rebuild when attaching a new domain.

Builds without an origin and Vercel preview builds use noindex. The standalone demo document always uses noindex. The postbuild check validates localized HTML, JSON-LD, canonical and alternate links, sharing metadata, robots.txt and sitemap.xml.

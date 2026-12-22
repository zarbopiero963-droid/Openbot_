# Linux packages

OpenBot Linux packages are produced by electron-builder on Ubuntu 22.04.

## Build locally

Requirements: Node.js 22 (or compatible supported LTS), npm, and the dependencies
required by Electron for your desktop environment.

```bash
npm ci
npm run typecheck
npm test
npm run package:linux
```

The x64 artifacts are written to `release/`:

- `OpenBot-*.deb` for Debian/Ubuntu-based distributions.
- `OpenBot-*.AppImage` for distributions supporting AppImage.

The Debian package declares the GTK, NSS, XSS and ALSA runtime libraries used by
Electron. The AppImage is a portable application bundle, but still relies on
the host's supported Linux kernel and desktop integration.

## Automated build

The `Linux packages` GitHub Actions workflow runs typechecking and tests first,
then builds both formats and uploads them as a 14-day workflow artifact. The
workflow does not publish a GitHub Release and does not deploy or launch the
application against any exchange.

## Safety and support boundary

Packaging is not proof that every exchange integration works on Linux. Browser
session behavior, Chrome/Chromium discovery, exchange authentication, and
order execution require separate integration tests. No real orders are sent by
this build workflow.

## Developer tools in packaged builds

DevTools and page reload are disabled in packaged builds, on Linux and Windows.
For an authorized diagnosis only, start OpenBot with the environment variable
`OPENBOT_DEVTOOLS=1`: the View menu then shows both. No other value enables them.

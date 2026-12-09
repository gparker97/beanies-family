import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { writeFile } from 'node:fs/promises';
// Relative imports — the `@` alias defined below does not exist while this config
// file is itself being loaded. Both modules are dependency-free (no Vue, no
// `import.meta`) so importing them into the config graph is safe.
import { applyFlagWrite } from './src/config/featureFlagWrite';
import { COMMITTED_FLAGS } from './src/config/featureFlags.committed';
import { PREVIEWABLE_FLAGS, parseFlagPreview } from './src/config/flagRegistry';

/**
 * Fail an *official* production build that is missing an operational webhook.
 *
 * `deploy.yml` is the only build that sets VITE_BUILD_SHA (= github.sha), so its
 * presence marks the canonical CI deploy. On such a build the Slack + error
 * webhooks MUST be wired: without them the client notifications silently no-op
 * (slackPost short-circuits on an empty URL; the no-cors POST can't report a
 * failure). Local dev and self-host builds legitimately omit these, so they are
 * skipped entirely. Runtime counterpart lives in src/config/features.ts.
 *
 * This complements — does not replace — deploying via the workflow: a manual
 * `npm run build` has no VITE_BUILD_SHA, so it's caught at runtime instead (the
 * features.ts dev-build-on-cloud-host check) rather than here.
 */
function assertOfficialBuildEnv() {
  return {
    name: 'beanies:assert-official-build-env',
    apply: 'build' as const,
    buildStart() {
      if (!process.env.VITE_BUILD_SHA) return; // not the official CI build
      const required = [
        'VITE_SLACK_WEBHOOK_URL',
        // #45 feedback. Added 2026-08-10: the mobile release lanes set
        // VITE_BUILD_SHA but never set this, so every Android/iOS build from
        // 2026-07-09 shipped `slackPost(undefined, …)` — a silent no-op behind
        // a thank-you screen. The guard must cover it, not just the two
        // webhooks it originally knew about.
        'VITE_FEEDBACK_WEBHOOK_URL',
      ];
      const missing = required.filter((k) => !process.env[k]?.trim());
      if (missing.length > 0) {
        throw new Error(
          `[beanies] Official build is missing required env: ${missing.join(', ')}. ` +
            'These gate operational Slack alerting — shipping without them silently drops every ' +
            'notification. Set the matching GitHub secret/variable, then redeploy via "Deploy beanies PROD".'
        );
      }
    },
  };
}

/**
 * Fail a build whose `VITE_FLAG_PREVIEW` names a flag that may not be previewed.
 *
 * The preview (`flags.ts`) switches opted-in flags on in one TestFlight build. At runtime an id
 * outside PREVIEWABLE_FLAGS is simply ignored, so a typo would ship a build that looks
 * identical to a normal one: invisible on a phone, and a whole TestFlight cycle lost. Throwing
 * here turns it into a red CI step naming the bad id.
 *
 * Reads the RESOLVED env (`config.env`), not `process.env`: it holds exactly what
 * `import.meta.env` will (the workflow's `env:` block and any `.env*` file), so the check and
 * the runtime can never read two different values.
 */
function assertFlagPreviewEnv() {
  return {
    name: 'beanies:assert-flag-preview-env',
    apply: 'build' as const,
    configResolved(config: { env: Record<string, unknown> }) {
      const raw = config.env.VITE_FLAG_PREVIEW;
      const { rejected } = parseFlagPreview(typeof raw === 'string' ? raw : undefined);
      if (rejected.length > 0) {
        throw new Error(
          `[beanies] VITE_FLAG_PREVIEW names flags that cannot be previewed: ${rejected.join(', ')}. ` +
            `Previewable flags: ${PREVIEWABLE_FLAGS.join(', ') || '(none)'}. ` +
            'A flag opts in through PREVIEWABLE_FLAGS in src/config/flagRegistry.ts. Fix the ' +
            '`flag_preview` input of the iOS release workflow, then run it again.'
        );
      }
    },
  };
}

/**
 * Dev-only writer for the committed feature-flag state (issue #31).
 *
 * `apply: 'serve'` + `configureServer` means this exists ONLY in the dev server
 * — it is never part of a production build, so prod ships no write endpoint. The
 * dev-only Feature Flags card POSTs `{ flag, enabled }` here; we validate via the
 * pure `applyFlagWrite` core and rewrite src/config/featureFlags.committed.ts in
 * full (deterministic template → always prettier-clean). The dev server is the
 * only writer, so we keep the authoritative state in memory (seeded from the
 * committed import) and merge each change onto it — no fragile .ts parsing.
 */
function featureFlagWriterDev() {
  const filePath = fileURLToPath(
    new URL('./src/config/featureFlags.committed.ts', import.meta.url)
  );
  let current: Record<string, boolean> = { ...COMMITTED_FLAGS };
  return {
    name: 'beanies:feature-flag-writer',
    apply: 'serve' as const,
    configureServer(server: {
      middlewares: { use: (path: string, fn: unknown) => void };
      watcher: { unwatch: (paths: string) => void };
      moduleGraph: {
        getModulesByFile: (file: string) => Set<unknown> | undefined;
        invalidateModule: (mod: never) => void;
      };
    }) {
      server.middlewares.use(
        '/__feature-flags',
        (
          req: { method?: string; on: (e: string, cb: (chunk?: unknown) => void) => void },
          res: {
            statusCode: number;
            setHeader: (k: string, v: string) => void;
            end: (body: string) => void;
          }
        ) => {
          const json = (status: number, body: unknown) => {
            res.statusCode = status;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(body));
          };
          // GET answers with the session's authoritative state. The card reads it on mount,
          // because the copy of the committed file already loaded in the browser is the one
          // from before the toggle.
          if (req.method === 'GET') {
            json(200, { ok: true, state: current });
            return;
          }
          if (req.method !== 'POST') {
            json(405, { ok: false, error: 'Method not allowed (use GET or POST).' });
            return;
          }
          let raw = '';
          req.on('data', (chunk) => {
            raw += chunk;
          });
          req.on('end', () => {
            void (async () => {
              try {
                let parsed: { flag?: unknown; enabled?: unknown };
                try {
                  parsed = JSON.parse(raw || '{}');
                } catch {
                  json(400, { ok: false, error: 'Invalid JSON body.' });
                  return;
                }
                const result = applyFlagWrite(current, parsed.flag, parsed.enabled);
                if (!result.ok) {
                  json(400, result);
                  return;
                }
                // Stop Vite's watcher from firing on OUR OWN write — otherwise
                // it sees the committed file (imported by flags.ts) change and
                // triggers a full-page reload after every toggle, which defeats
                // the deliberate manual "Reload to apply" flow (batch toggles,
                // reload once). The in-memory `current` is the session's
                // authoritative state; the on-disk file is for commit/deploy and
                // is re-read on the next manual reload.
                server.watcher.unwatch(filePath);
                await writeFile(filePath, result.source, 'utf8');
                current = result.nextState;
                // The watcher no longer sees this file, so nothing else drops Vite's cached
                // transform of it: without this a reload is served the pre-toggle module and
                // every toggle looks reverted until the dev server restarts. Invalidating
                // sends no reload to the browser.
                for (const mod of server.moduleGraph.getModulesByFile(filePath) ?? []) {
                  server.moduleGraph.invalidateModule(mod as never);
                }
                json(200, { ok: true });
              } catch (err) {
                console.error(
                  `[feature-flag-writer] failed to write ${filePath} — check file ` +
                    'permissions / disk space.',
                  err
                );
                json(500, {
                  ok: false,
                  error: 'Failed to write the committed flags file (see dev server console).',
                });
              }
            })();
          });
          req.on('error', (err) => {
            console.error('[feature-flag-writer] request stream error', err);
            json(400, { ok: false, error: 'Request error.' });
          });
        }
      );
    },
  };
}

/**
 * The build identity, resolved ONCE so the bundle's `define` block and the emitted
 * `version.json` cannot disagree. `deploy.yml` sets VITE_BUILD_SHA (= github.sha);
 * local builds fall back to 'dev', which the web freshness check never runs on.
 */
const BUILD_SHA = process.env.VITE_BUILD_SHA || 'dev';
const BUILD_TIME = process.env.VITE_BUILD_TIME || new Date().toISOString();

/**
 * Emit `dist/version.json` (`{ sha, builtAt }`) for the web freshness check
 * (`src/utils/buildFreshness.ts`). Nothing else goes in it, because nothing reads it.
 * It is kept OUT of the precache (`globIgnores` below) and uploaded LAST by
 * `deploy.yml` with no-cache headers, so a client never sees a new sha before the
 * new build is fetchable.
 */
function emitVersionJson() {
  return {
    name: 'beanies:emit-version-json',
    apply: 'build' as const,
    generateBundle(this: {
      emitFile: (file: { type: 'asset'; fileName: string; source: string }) => string;
    }) {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ sha: BUILD_SHA, builtAt: BUILD_TIME }),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // Worker bundles do NOT inherit the top-level `plugins`, so the Automerge WASM
  // module (loaded with top-level await) needs these declared here explicitly —
  // without them a `@automerge/automerge` import inside a Web Worker fails to
  // build/load. See ADR-032 (off-main-thread Automerge).
  worker: {
    format: 'es',
    plugins: () => [wasm(), topLevelAwait()],
  },
  // Dev-server only: allow ephemeral tunnel hosts (cloudflared/ngrok/localtunnel)
  // so the ADR-032 worker spike can be opened on an iPhone over HTTPS. Vite 7
  // rejects unknown Host headers by default. No effect on the production build.
  server: {
    allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.io', '.loca.lt'],
    // Fail loudly instead of silently moving to 5174 when 5173 is taken. SSH tunnels
    // and Playwright's `webServer` both point at 5173, so a quiet port bump shows up
    // later as a refused tunnel ("channel N: open failed: connect failed") or tests
    // hitting the wrong server, far from the cause.
    port: 5173,
    strictPort: true,
  },
  plugins: [
    assertOfficialBuildEnv(),
    assertFlagPreviewEnv(),
    featureFlagWriterDev(),
    emitVersionJson(),
    wasm(),
    topLevelAwait(),
    vue(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['brand/*.png'],
      manifest: {
        name: 'beanies.family',
        short_name: 'beanies.family',
        description: 'Every bean counts — family planning made simple',
        theme_color: '#2C3E50',
        background_color: '#F8F9FA',
        display: 'standalone',
        // Share target (#64): beanies appears in Android's share sheet once the PWA is
        // installed. The POST is intercepted by public/share-target-sw.js (pulled in via
        // workbox.importScripts below), which stashes the files and 303s to /share.
        share_target: {
          action: '/share',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            // BOTH `url` and `text`: Chrome routes a shared link into whichever the sender
            // marked, and a "title + URL" share fills both. The service worker joins them so
            // no branch has to guess which was used.
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'documents',
                accept: ['image/*', 'application/pdf'],
              },
            ],
          },
        },
        start_url: '/',
        scope: '/',
        // ⚠️ NO `handle_links` / `launch_handler` — #63's PWA rung is DELIBERATELY NOT
        // SHIPPED, and this comment is here so it is not "helpfully" added back.
        //
        // The other three rungs (iOS AASA, the Android intent-filter, the in-app
        // `ROUTABLE_PATHS`) all hold one invariant: the OS must never claim more than the
        // app routes. They enforce it by ENUMERATION, pinned by
        // `src/constants/__tests__/deepLinkPaths.manifests.test.ts`.
        //
        // A PWA cannot. `scope` is `/`, so link capture is scope-wide and cannot be
        // narrowed to EXTERNAL_DEEP_LINK_PATHS — and the in-app safety net does not run
        // either: `inboundLinkBridge` is `if (!isNative()) return`. So `handle_links`
        // would re-claim `/oauth/callback`, the ONE path the AASA spends a load-bearing
        // first-position exclusion to refuse, because it is the Drive Picker's WEB return
        // path. On Android with the WebAPK installed and "open supported links" on, that
        // return could land in the PWA window instead of the browser tab holding the
        // picker's parked sessionStorage selection, and the pick is silently lost.
        //
        // greg validated that Picker flow on a production iPhone on 2026-09-20, so the
        // bar for touching it is a real WebAPK test on a device — not a green unit gate.
        // Ship this only after that test passes.
        // Portrait-locked: the app is designed phone-first and every layout is
        // portrait. In an installed PWA the manifest `orientation` overrides the
        // OS auto-rotate lock, so `'any'` rotated against users who had rotation
        // locked (Discord early-adopter report, 2026-06-12). `'portrait'` keeps
        // the installed app from flipping. Native parity lives in
        // android/.../AndroidManifest.xml (android:screenOrientation).
        orientation: 'portrait',
        categories: ['finance', 'productivity'],
        icons: [
          {
            src: 'brand/beanies_father_son_icon_192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'brand/beanies_father_son_icon_512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          // Maskable variant: Android crops installed-PWA icons to the launcher
          // shape (circle, squircle, teardrop) and only the inner ~66% is safe.
          // The `any` icons above bleed the arrow to the canvas edge, so without
          // this Android would clip the arrow's tip and tail. Same artwork,
          // scaled to 62% of the canvas over the same gradient.
          {
            src: 'brand/beanies_app_icon_maskable_512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // The Web Share Target POST handler (#64). importScripts deliberately rather than
        // switching to `injectManifest`: that switch would rewrite the tuned update flow
        // (usePwaUpdater, no skipWaiting/clientsClaim — see the note below) for one route.
        importScripts: ['/share-target-sw.js'],
        // Who Owns What hero art (#109) is .webp; listed narrowly so the blog/help .webp
        // files under public/ stay out of the install download. The chore celebration's art
        // and its kids cheer (#146, ~100 KB together) are precached so it plays offline.
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,woff2,json,wasm}',
          'brand/cards/*.webp',
          'brand/celebration/*.webp',
          'sounds/*.mp3',
        ],
        // The per-country public-holiday dataset (~200 files, ~2 MB total) is
        // fetched on demand for the family's country only and cached in
        // IndexedDB (see referenceDataCacheRepository) — never precache it, or
        // the service-worker install would balloon by the whole dataset.
        //
        // `version.json` is the web freshness probe (see `emitVersionJson` above). The
        // `json` glob would otherwise precache it, and a precached probe always answers
        // "current", which is the stale-build trap it exists to escape.
        globIgnores: ['**/holidays/*.json', 'version.json'],
        // 5 MiB. The Automerge WASM is ~3.6 MB, and on 2026-11-07 the main JS chunk
        // crossed 4 MiB (prod was 4,165,300 bytes; live flight checks added ~69 KB).
        // This is a precache ceiling, not a performance budget: the real fix is to
        // split the main chunk (the eagerly imported airports table in
        // src/constants/airports.ts is the obvious first candidate), tracked as a
        // follow-up from tracker #143.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // When a new SW activates, clean up previous-deploy precache entries
        // (old hashed chunks nothing references anymore).
        cleanupOutdatedCaches: true,
        // NOTE: NOT setting skipWaiting / clientsClaim. They were tried on
        // 2026-05-13 (e091b47) to close the in-session deploy gap, but
        // they fight `registerType: 'prompt'` — vite-plugin-pwa's docs
        // explicitly warn against mixing them. With both on, the new SW
        // claimed the current page mid-precache-install (asset-fetch
        // race), and on greg's iPhone Safari the chunk-load recovery
        // looped silently for 4-5 minutes before settling. Defaults pair
        // correctly with 'prompt'; `usePwaUpdater` (src/composables) is the
        // intended control surface — it auto-applies a waiting SW on a quiet
        // moment, which is why registerType stays 'prompt' (not 'autoUpdate').
        runtimeCaching: [
          {
            // ONLY the page's own <link> stylesheet loads (destination 'style'). Those are
            // no-cors, so what gets cached is an OPAQUE response; handing that back to a
            // CORS `fetch()` of the same URL fails outright. The sheet exporter's
            // html-to-image does exactly that fetch to embed the fonts, so in production
            // (the only place this SW runs) every export fell back to system fonts and the
            // header wrapped. A plain fetch now goes to the network and gets a readable
            // response; the page's stylesheet is still cached for offline.
            urlPattern: ({ url, request }) =>
              url.origin === 'https://fonts.googleapis.com' && request.destination === 'style',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    // Build SHA — populated by `deploy.yml` via `VITE_BUILD_SHA: ${{ github.sha }}`.
    // Falls back to 'dev' for local builds. Read at runtime via
    // `import.meta.env.VITE_BUILD_SHA` (the errorReporter ships this in
    // every Slack message so we can correlate bugs to specific deploys).
    'import.meta.env.VITE_BUILD_SHA': JSON.stringify(BUILD_SHA),
    // Build timestamp — evaluated when Vite builds. In CI that is the deploy
    // time; locally it's the local build time. Paired with the SHA to show a
    // human-readable "which version am I on?" marker on the welcome gate. No
    // CI wiring needed: `new Date()` runs at build time on the runner.
    'import.meta.env.VITE_BUILD_TIME': JSON.stringify(BUILD_TIME),
  },
});

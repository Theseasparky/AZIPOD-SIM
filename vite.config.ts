import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Anonymous usage counts (src/stats.ts): the GoatCounter site code, e.g. 'shipshape' for shipshape.goatcounter.com.
// Empty means no statistics are sent at all.
const STATS_SITE = process.env.STATS_SITE ?? '';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Two outputs from one codebase:
//   default  → the installable PWA (multi-file, service worker, works offline after first visit)
//   --mode single → one self-contained HTML file to download and open with no internet at all
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: process.env.BASE ?? './',
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __BUILD__: JSON.stringify((process.env.GITHUB_SHA ?? 'local').slice(0, 7)),
      __PWA__: JSON.stringify(!single),
      __STATS_SITE__: JSON.stringify(STATS_SITE),
      __REPO_URL__: JSON.stringify(process.env.REPO_URL ?? 'https://github.com/Theseasparky/AZIPOD-SIM'),
    },
    resolve: {
      alias: [
        // three.js addons (glTF loader) import 'three'; the app runs on 'three/webgpu', which contains it
        { find: /^three$/, replacement: 'three/webgpu' },
        ...(single ? [
          { find: 'virtual:pwa-register', replacement: fileURLToPath(new URL('./src/pwa-stub.ts', import.meta.url)) },
          // the offline single file stays small: ships keep their procedural 3D look
          // …and has its workers inside it: there is nothing beside it to fetch
          { find: /^\.\/workers$/, replacement: fileURLToPath(new URL('./src/workers.inline.ts', import.meta.url)) },
          { find: /^\.\/models\/urls$/, replacement: fileURLToPath(new URL('./src/view3d/models/urls.stub.ts', import.meta.url)) },
        ] : []),
      ],
    },
    assetsInclude: ['**/*.azp', '**/*.azc', '**/*.scn'],
    build: {
      target: 'es2020',
      outDir: single ? 'dist-single' : 'dist',
      assetsInlineLimit: single ? 100_000_000 : 4096,
      chunkSizeWarningLimit: 1200,   // the lazily loaded 3D view (three.js) is ~0.9 MB, ~260 kB gzipped
    },
    plugins: single ? [viteSingleFile()] : [
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          id: './',
          name: 'SHIPSHAPE — ship-handling simulator',
          short_name: 'SHIPSHAPE',
          description: 'Free ship-handling simulator: 29 ships from tugs to giant container ships, real ports on real charts, wind, current, tugs, anchors and mooring. Works offline.',
          lang: 'en',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#06121a',
          theme_color: '#06121a',
          categories: ['education', 'games', 'navigation', 'simulation'],
          // shown in the richer install dialog on Android and desktop Chrome and Edge
          screenshots: [
            { src: 'site/img/places/split-medmoor.jpg', sizes: '1200x630', type: 'image/jpeg', form_factor: 'wide', label: 'Mediterranean moor in the Port of Split: 3D view beside the chart' },
            { src: 'site/img/ships/spirit.jpg', sizes: '1200x630', type: 'image/jpeg', form_factor: 'wide', label: 'A 293 m Azipod cruise ship with her pod levers and dials' },
            { src: 'site/img/places/ijm-lock-in.jpg', sizes: '1200x630', type: 'image/jpeg', form_factor: 'wide', label: 'Through the Zeesluis IJmuiden' },
          ],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,png,svg,webmanifest,bin}'],
          // ship models load when a ship is first shown, and are kept for offline use from then on
          runtimeCaching: [
            { urlPattern: /\.glb$/, handler: 'CacheFirst', options: { cacheName: 'ship-models', expiration: { maxEntries: 40 } } },
            // area packs (depths, land, charts) and 3D scenery: fetched when an area is first opened, kept after
            { urlPattern: /\.(azp|azc|scn)$/, handler: 'CacheFirst', options: { cacheName: 'area-data', expiration: { maxEntries: 60 } } },
          ],
          globIgnores: ['**/*-offline.html', 'og.png'],
          navigateFallback: 'index.html',
          // only the simulator's own address (with or without its ?scenario=… deep-link query) is answered with the app;
          // every other page goes to the network, so a reading page added later can never be swallowed by the app
          navigateFallbackAllowlist: [/^\/(index\.html)?(\?.*)?$/],
          // a new version takes over at once instead of waiting until every tab is closed; the app then offers a reload
          skipWaiting: true,
          clientsClaim: true,
          // the reading pages, the 404 page and the files for search engines are real pages: never answer them with the app
          navigateFallbackDenylist: [/^\/(about|ships|places|skills|learn|faq|news|site|es|hr|fr|it|pt|de|nl)(\/|$)/, /\.(txt|xml)$/, /404\.html$/],
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 5_000_000,
        },
      }),
    ],
  };
});

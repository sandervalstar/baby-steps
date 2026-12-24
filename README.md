# BabySteps

Ionic React baby tracker for Android, iOS and an installable PWA, backed by PocketBase. The three standalone HTML mockups are preserved separately.

## Local development

Requires Node 22.12+ (Node 24 recommended).

```sh
npm install
npm run backend:install
npm run backend:dev
# In another terminal:
npm run dev -- --port 4177 --strictPort
```

Open **http://127.0.0.1:4177**. PocketBase runs at **http://127.0.0.1:8090**, with its admin dashboard at **http://127.0.0.1:8090/_/**. Migrations run automatically on startup. The app uses ordinary user accounts, never superuser credentials. Register an account and add a baby.

PocketBase binaries, data and demo credentials live in ignored `.local/`. Back up `.local/pb_data` using PocketBase's backup feature; do not commit it.

### Demo data

```sh
npm run seed
```

Creates **Oliver — comprehensive demo** and **Mia — comprehensive demo**, with **559 synthetic records each** covering 30 days plus today. Includes all 14 log kinds, both milk types, all diaper categories, nursing, naps/overnight sleep, midnight-spanning sleep, timed/manual tummy time, other activities, pumping, growth, temperature, medicine/vaccine examples, long notes and milestones. Three intentionally empty days exercise reports' missing-data handling; the babies have different bottle volumes.

The profiles belong to a separate demo owner and are shared with a demo partner. Owner credentials and the `partner` credentials are written to `.local/demo-account.json` with owner-only permissions. Sign in with either account at http://127.0.0.1:4177 and select a comprehensive demo profile. Use a separate browser/profile for simultaneous caregiver testing.

The seed is restricted to the local backend. Rerunning it adds missing scenarios without duplicating records or overwriting edits; existing accounts and older demo profiles are preserved. New personal accounts start empty. Photos/videos intentionally remain device-local: add your own through **Add milestone**; server seeding cannot make an attachment appear on your device. No fake/external photos or Google Photos links are seeded.

### Validation

```sh
npm test
npm run test:backend
npm run build
# Install browser engines once:
npx playwright install chromium webkit firefox
npm run test:ui
npm run test:ui:report
```

Backend integration tests run their own disposable PocketBase database on port 8091. They cover all log kinds, validation, access isolation, immutable ownership, shared corrections, one-use invitations, revocation and cascading deletion. They do not alter the development database.

The typed Playwright suite runs 45 scenarios in **Chromium, WebKit and Firefox** (135 tests). It starts a disposable backend on **8092** and builds/serves a separate production PWA on **4180**. Those ports must be free; the suite never reuses a development server or changes your demo data. Each test creates isolated accounts/profiles, and the temporary database is removed after the run.

Coverage includes registration/sign-in and profile management; all 14 forms with remote persistence, backdating, correction, delete/undo; fast feed/diaper controls and ml/oz conversion; exact paused nursing/sleep/tummy timing, reload and baby isolation; all shortcuts/preferences; independently checked report averages/stacks/midnight splits; milestone chronology, a 12 MB local photo, replacement/removal/undo/download and another-device placeholder; real synthetic video playback where the codec is supported plus an explicit corrupt-video fallback; caregiver invitations/realtime edits/leave/revoke; offline production reload and queued revisions; in-flight sync races; rejected operations, discard, quota failure and corrupt-cache errors; JSON export; keyboard modal dismissal/focus; light/dark layouts from **320×568** through desktop with measured primary touch targets and chart-label separation.

To run a focused check: `npm run test:ui -- --project=webkit --grep "local photos"`. The HTML report is `.local/ui-report/index.html`; failed-test traces/screenshots are under `.local/ui-results/`. Reset/verification UI responses are tested with controlled responses, **not actual email delivery**. Native emulator/device behavior, iOS builds, Google Photos access permissions and email delivery require their respective platform/SMTP environments and are not certified by these browser tests.

The production dependency audit is clean. The existing development test/build toolchain still reports seven advisories (including two critical Vitest/tinypool advisories); do not expose test runners publicly. Resolve those development-tool advisories before using untrusted test inputs or CI contributions.

## Features

- Ionic buttons throughout the app: filled primary actions, outlined secondary/destructive actions, clearly selected controls, and bordered Ionic settings/log rows with disclosure chevrons. Action groups use at least 8px spacing; section actions have 12px clearance before following grids/logs. Keyboard focus and 44px minimum touch targets are preserved. Native form fields deliberately retain browser validation, autofill, date/file pickers and standard form serialization; they share the BabySteps theme rather than introducing a second form-state system.
- Email/password accounts, password reset and verification requests.
- Multiple baby profiles; owner-controlled, one-use caregiver invitations that expire after seven days.
- The selected baby's name appears on Home. Switch or add profiles in **More → Babies & caregivers**.
- Fast bottle logging starts with the selected baby's latest bottle amount and supports ml/US fl oz, presets, milk type, notes and undo.
- Wet, dirty and mixed diaper logging, with independent last-event times.
- Persistent breastfeeding side timers with pause/resume; sleep and tummy timers. Timers stay available when navigating, switching babies or relaunching.
- Backdated entries and editing/deletion. The Undo action remains available for 15 seconds after a change.
- Pumping amounts can be recorded through More or an optional Home quick-entry card enabled in Customize. Solids, activities, growth, temperature, medicine, vaccine, journal and milestone records are also supported.
- Configurable Home shortcuts; system-following dark mode. **More -> Your preferences -> Dark theme** switches between Harbor Midnight (navy/teal), Graphite Indigo (graphite/indigo, default), and Warm Charcoal (charcoal/jade). Selection is saved per account on this device, applies throughout the app in dark mode, and leaves light mode unchanged. Choose **Appearance -> Dark** to preview regardless of system appearance. Dark themes use neutral panels, restrained accents, compact decoration and distinct chart colors/patterns.
- Reports include rolling last-24-hour totals and hourly charts, plus completed-day averages for 7 and 30 days. All 24 hourly bars fit in the chart, with rotated value labels above each bar; expand **Hourly details** for full values and times. Separate bottle/feed tiles, stacked milk/solids and wet/dirty/mixed graphs, sleep and tummy time. Missing logs are excluded from daily averages; today is incomplete.
- Newest-first private milestone timeline, persistent device-only photo/video attachments and Google Photos sharing links.
- Automatic sync on saves, launch, reconnect, focus and returning to the foreground; realtime log/profile updates with a 30-second refresh/retry fallback while the app is running (background timers may be throttled by the OS/browser). Pull down from the top of any main screen to sync immediately using Ionic pull-to-refresh. Its indicator finishes when sync completes, including when another sync is already running; offline pulls preserve pending changes, and failures remain visible. Pull-to-refresh is disabled while dialogs are open or device storage is unavailable. No manual sync button is needed. Pending changes stay on-device until synced, errors remain visible until recovery, and unwanted pending changes can be discarded in More.
- JSON export for the selected baby. Local attachments are downloaded separately from the timeline.

No medical predictions, percentiles or automated reminders are generated. Caregivers can correct records; the most recently synced edit to the same record wins. Concurrent timers are device-local rather than shared caregiver sessions.

The backend permits up to five minutes of device/server clock difference when syncing logs. Times further ahead are rejected; check the device clock if a record remains pending.

## Local media and privacy

Uploaded milestone photos/videos are stored in IndexedDB under the signed-in account and entry ID. They are **never sent to PocketBase** and have no arbitrary app size cap. Browser/device quotas still apply. A different device/account sees a device-only attachment notice.

Google Photos links are references, not a Google API integration. Only HTTPS links on `photos.google.com` and `photos.app.goo.gl` are accepted. BabySteps neither downloads nor embeds them; the recipient needs the relevant Google Photos sharing permissions. Share invitations and photo links only with trusted caregivers.

Clearing app/browser storage deletes local media, offline changes, timers and preferences. Signing out leaves them on the device for that account. Download important attachments and sync/export logs before clearing data. A deleted baby cascades its server logs, memberships and invitations; local attachments remain in device storage until site/app data is cleared.

Authenticated API responses are not cached by the service worker. The app's own account-specific device cache supports offline reads and queued changes. Already cached data can remain on a device after access is revoked; revocation prevents further server access, not remote erasure of another person's storage.

Queued changes replay in order, with only the latest pending revision of a record displayed. Reconnection normally triggers synchronization immediately; a 30-second poll and focus refresh also recover missed browser connectivity events. A temporary server/network failure keeps changes on the device and shows an error rather than claiming they have synced.

## PWA

```sh
npm run assets
npm run build
npm run preview -- --port 4178 --strictPort
```

Install from a supported browser, or use Add to Home Screen on iOS. Offline shell caching is enabled for production builds, not Vite development. Updates are offered explicitly rather than reloading an active session automatically. Use HTTPS outside localhost.

The app's color scheme follows the selected appearance. As a navigation-bar experiment, the browser theme color and manifest background are fixed to black regardless of appearance. The Android browser or OS controls whether these hints affect its system bars; web apps cannot directly set the navigation bar color.

### GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes the frontend on pushes to `main`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The project site is `https://sandervalstar.github.io/baby-steps/`; both the workflow's `VITE_BASE_PATH` and that URL must change if the repository is renamed. The default `/` base remains appropriate for local and native builds.

GitHub Pages is public and hosts only static files. It does not host PocketBase, so accounts and caregiver sharing require the separately configured HTTPS backend below. The workflow embeds its public URL, not credentials. It does not deploy or configure the backend. Photos and videos remain device-local, as described above.

## Android and iOS

Native projects are included under `android/` and `ios/`.

```sh
npm run cap:sync
npm run cap:android
npm run cap:ios
```

Android requires Android Studio, the Android SDK and JDK 21 (the included Gradle wrapper does not run on JDK 25). A compatible JDK has been installed under `.local/jdk21/Contents/Home` for this Mac, without changing the system Java configuration. iOS requires full Xcode on macOS and signing configuration for device/release builds.

Android debug build against the local backend:

```sh
BABYSTEPS_NATIVE_DEV=1 npm run cap:sync
cd android
JAVA_HOME="$PWD/../.local/jdk21/Contents/Home" \
ANDROID_HOME="$HOME/Library/Android/sdk" ./gradlew assembleDebug --no-daemon
# After connecting your development emulator/device:
adb reverse tcp:8090 tcp:8090
```

The debug APK is `android/app/build/outputs/apk/debug/app-debug.apk`. The development flag enables HTTP only for local testing; `adb reverse` lets Android reach the Mac's local backend at port 8090. Rebuild and sync without this flag and with the hosted HTTPS backend before creating a release. Android automatic cloud backup is disabled.

Android debug compilation has been verified. iOS compilation is blocked on this machine because full Xcode is not installed; its project and Swift package dependencies have been generated and synced.

Configure `VITE_POCKETBASE_URL` **before building**: `127.0.0.1` inside a simulator/device is that device, not your Mac. For native development, use a reachable HTTPS development endpoint. Never enable unrestricted cleartext networking in production.

## PocketHost deployment

The hosted instance `https://babysteps.pockethost.io` runs the backend for the GitHub Pages site. Its data is separate from the local development database.

1. Back up the instance before deploying. The backend tests have been run against PocketBase 0.40.6 and the hosted instance's 0.42.3.
2. With the PocketHost 5.x CLI, link and sign in from **`backend/`** if needed. Do not put tokens or admin passwords in source or client environment variables.
3. Inspect the remote files and deployment set before deploying:

   ```sh
   cd backend
   pockethost link https://babysteps.pockethost.io
   pockethost pull --dry-run
   pockethost deploy --dry-run --no-node-modules
   pockethost deploy --no-node-modules --restart
   ```

   The deploy set contains the backend migrations and hooks, not frontend dependencies or private databases. Review any proposed remote changes or deletions before proceeding.

4. Configure PocketBase's application URL, SMTP, sender address, password-reset/verification templates, rate limiting, backups and production CORS origins in the admin dashboard. Reset/verification emails cannot be delivered by an unconfigured local SMTP service.
5. Build the frontend for the hosted backend and deploy `dist/` to an HTTPS static host:

   ```sh
   VITE_POCKETBASE_URL=https://babysteps.pockethost.io npm run build
   ```

6. Generate invitation links from your deployed frontend address. Localhost links are development-only.

Only `VITE_POCKETBASE_URL` is public configuration. No credentials belong in `VITE_*` variables.

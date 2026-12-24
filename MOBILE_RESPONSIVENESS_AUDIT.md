# Mobile responsiveness audit

Date: 24 December 2026. Scope: every routed screen in `frontend/` (25 screens plus redirect-only routes).

All results come from **emulated devices and desktop builds of browser engines on one Windows PC**. No physical phone was used. The app ran as a production build against an in-memory stand-in for Supabase (`e2e/support/fake-supabase.mjs`), so no real accounts, patient data or external services were involved.

## Result

| Check | Before | After |
|---|---|---|
| Layout grid, 25 screens × 16 sizes | Not a pass/fail suite; see counts below | 400 of 400 pass |
| WCAG 2.2 A/AA rules (axe), 25 screens on phone | No baseline taken on the original code | 25 of 25 pass |
| Phone workflows, 19 per browser profile | No tests existed | 76 of 76 pass (4 profiles) |
| AI drawer, upgrade dialog and video room, 3 phone sizes; phone downloads | No tests existed | 11 of 11 pass |
| Desktop layout, 25 screens × 3 engines | Not measured | 73 pass, 2 skipped (3D page needs WebGL) |
| TypeScript | Pass | Pass |
| ESLint | 80 problems (44 errors) | 62 problems (28 errors), all of kinds already present |
| Production build | Pass | Pass |

Layout defects in the original code, summed over 25 screens. The same checks now report zero:

| Size | Shifted sideways | Past the edge | Covered | Under 24px | 24–44px | Causes iOS zoom |
|---|---|---|---|---|---|---|
| 320×568 | 6 | 22 | 1 | 72 | 339 | 82 |
| 375×812 | 7 | 0 | 1 | 74 | 339 | 82 |
| 430×932 | 2 | 0 | 1 | 74 | 343 | 82 |
| 768×1024 | 3 | 0 | 0 | 75 | 354 | 76 |
| 740×360 landscape | 3 | 0 | 1 | 75 | 356 | 76 |

The audit script was refined during the work (it now ignores screen-reader-only text and counts labels and extended hit areas as part of a target), so a small share of the "before" target counts were false positives. Target size is only enforced below 1024px.

## Findings

### Critical

| Issue | Root cause | Fix |
|---|---|---|
| Signed-out visitors opening a protected page (e.g. `/dashboard`) got a frozen tab | `clearSession()` always fired `aethriz-session-change`; `AuthRouteGuard` reacts by verifying, which calls `clearSession()` again, forever | `lib/auth.ts`: fire the event only if there was a session to clear |
| Page could not be scrolled past the 3D body on touch screens | OrbitControls sets `touch-action: none` on the canvas | `touch-action: pan-y` in `Hero3DAtlas.tsx`, `AnatomyScene.tsx` |
| Home page downloaded 33.7 MB | Hero loaded the full anatomy atlas | Dedicated 980 KB hero model, built by `scripts/build-hero-model.mjs` |
| Hero cards overlapped on phones | Class `ae-hide-sm` was used but never defined | Grid on phones, floating from 640px (`app/page.tsx`) |
| Text typed (or autofilled) before scripts finished loading was wiped, on every form tested | React does not replay changes made before it starts, then overwrites the field | `KeepEarlyInput.tsx` reports early values to React once |

### High

| Issue | Root cause | Fix |
|---|---|---|
| Content slid sideways and sticky bars failed | `overflow-x: hidden` wrappers still scroll when focus moves, and become the sticky container | `overflow-x: clip` on 14 page wrappers |
| Dialogs cut off, close buttons unreachable | Fixed `85–90vh` heights, no scroll in the overlay | `dialog-overlay` / `dialog-fit` utilities using dynamic viewport units and safe areas |
| Dialogs had no focus trap, Escape, scroll lock or role | Each modal was hand-built | Shared `DialogBehavior.tsx`; also returns focus in Safari, which does not focus tapped buttons |
| Admin tables unreadable on phones | Fixed multi-column tables | `table-cards`: labelled cards on phones, tables above |
| Before/after lab card garbled on phones | Fixed row heights with four columns | Restructured rows and a Before/After switch |
| Headers, sign-up steps and doctor tabs overflowed at 280px (folded phones) | Wordmark and labels too wide | Logo mark only under 320px; compact steps and tabs |
| Doctor navigation overflowed at 320px | Non-wrapping row | Wordmark hidden visually under 360px, compact actions |

### Medium

- **Touch targets:** 44px minimum on touch devices through the `tap` and `tap-area` utilities.
- **iOS zoom on focus:** form fields use 16px text on touch devices.
- **Contrast:** the "Join" button shown during a live call failed contrast; it is now darker. Grey and red text shades darkened on light backgrounds and lightened on dark cards.
- **Form labels:** about 80 labels are now tied to their fields.
- **Small text:** 8–10.5px text raised to 11px, except the brand tagline.
- **Reduced motion:** animation stops, and the language ticker wraps so every language stays visible.
- **Section links:** menu and footer links such as FAQ now work from pages other than home.
- **Body explorer:** organ bar, zoom tools and loading label no longer sit on top of each other.
- **Fonts and icons:** fonts are self-hosted instead of blocking on Google; the 716 KB touch icon is replaced.

## Performance

Lighthouse, mobile preset, headless Chrome with software 3D rendering. "Before" is the median of 3 runs, "after" of 5.

| Page | Performance | Accessibility | Largest paint | Blocking time | Downloaded |
|---|---|---|---|---|---|
| `/` | 71 → **89** | 93 → 100 | 0.9 → 1.4 s | 2,444 → 423 ms | 33,677 → 438 KB |
| `/login` | 90 → **98** | 86 → 100 | 0.9 → 1.1 s | 398 → 180 ms | 1,114 → 408 KB |
| `/register` | 87 → **97** | 96 → 100 | 0.9 → 1.1 s | 513 → 199 ms | 1,111 → 405 KB |
| `/contact` | 74 → **97** | 91 → 100 | 0.9 → 1.2 s | 1,417 → 183 ms | 1,108 → 402 KB |

Best practices and SEO are 100 and layout shift is 0 on all four, before and after. 

- **Home misses the 90+ target by one point** (five runs: 89, 89, 89, 90, 94). What remains is React start-up and one large first layout.
- The home score is taken before any touch, so it does not include the 3D scene, which starts at the first touch or scroll.
- Before, "largest paint" timed the loading splash; now it times real content, so those two figures are not directly comparable.

Scores vary between runs because the test shares this PC's processor. Signed-in pages were not scored.

### What was optimised

| Area | Change | Effect |
|---|---|---|
| Home 3D body | A still image shows first. Phones load the 3D scene when the visitor first scrolls or touches; computers once the page is idle | First load 33.7 MB → about 0.43 MB; about 1.1 MB more after the first touch |
| Body explorer | Phones get a lighter model (`scripts/build-phone-atlas.mjs`) with every part still selectable | Model download 33.0 → 8.5 MB (male), 54.8 → 10.3 MB (female) |
| Loading splash | Removed `app/loading.tsx`, which hid finished pages behind "Preparing your workspace…" | Text appears as soon as the HTML arrives. Protected pages keep their own loader |
| Session checks | Shared between components instead of repeated by each | 23–30 → 10–17 requests on the signed-in patient and doctor pages |
| Contact page background | Still on touch screens instead of redrawn every frame | Less battery use; blocking time down |
| Animations | Paused while off screen | Less battery use |

Skipping off-screen sections with `content-visibility` was tried and removed: it broke section links and lowered the home score.

## Test matrix

| Target | How it was tested | Result |
|---|---|---|
| Android Chrome | Chromium, Pixel 7 profile | Workflows and axe pass |
| Samsung Internet | **Not run.** Chromium at Galaxy S9+ size only | Workflows pass |
| iOS Safari | WebKit on Windows, iPhone SE profile | Workflows pass |
| Firefox Mobile | Desktop Firefox at 390×780 | Workflows pass |
| Edge Mobile / desktop Edge | **Not run.** Same engine as Chromium | – |
| Desktop Chrome, Firefox, Safari | Chromium, Firefox, WebKit | Layout passes |
| Widths 280, 320, 344, 375, 430, 540, 600, 768, 912, 1024, 1280, 1440, 1920, 2560; landscape 568×320 and 740×360 | Chromium | Layout passes |

### Running the tests

```powershell
npx playwright install
npm run test:e2e:build
npm run test:e2e
```

## Not verified

- Any physical device: on-screen keyboard behaviour, real notches, touch feel, real GPU speed.
- A connected two-person video call. The room was tested as a patient waiting in the lobby, with a simulated camera.
- The male phone model on screen. The female one was compared with the full model and looks nearly the same, with a slightly more angular head outline.
- Real AI answers. The drawer was tested with a canned reply.
- Translated versions of the pages.
- Real Supabase, email, SMS, payment and AI services.
- WebKit tests strip the `Secure` flag from the admin cookie, because WebKit refuses it over local HTTP.

## Existing problems left alone (need a product decision)

- "Forgot password?" says instructions were sent, but nothing is sent.
- Privacy, Terms and Disclaimer links have no pages behind them.
- The booking confirmation always shows the reference `#AETH-88219`.
- The nurse station shows fixed sample patients.
- The dashboard contains an AI assistant drawer that no button opens.

## Before and after (375px)

| | | |
|---|---|---|
| ![Home](docs/mobile-audit/home.jpg) | ![Sign in](docs/mobile-audit/login.jpg) | ![Register](docs/mobile-audit/register-patient.jpg) |
| ![Doctors](docs/mobile-audit/doctors.jpg) | ![Booking](docs/mobile-audit/booking.jpg) | ![Dashboard](docs/mobile-audit/dashboard.jpg) |
| ![Doctor portal](docs/mobile-audit/doctor-portal.jpg) | ![Doctor appointments](docs/mobile-audit/doctor-appointments.jpg) | ![Admin](docs/mobile-audit/admin.jpg) |
| ![Stories](docs/mobile-audit/stories.jpg) | ![Body explorer](docs/mobile-audit/body-explorer.jpg) | ![Health check-in](docs/mobile-audit/health-check-in.jpg) |

## Checklist

- [x] Every screen audited at sixteen sizes, portrait and landscape
- [x] No sideways page scroll, cut-off text or covered controls in the grid
- [x] 44px touch targets below 1024px
- [x] Dialogs in the tested workflows fit, trap focus, close on Escape and restore focus
- [x] axe WCAG 2.2 A/AA rules pass on every screen (automated rules cover only part of WCAG)
- [x] Type check and production build pass; no new lint problems
- [x] Lighthouse performance 90+ on `/login`, `/register` and `/contact`
- [ ] Lighthouse performance 90+ on home (89)
- [ ] Physical iPhone, Android and Samsung Internet check
- [x] AI drawer, upgrade dialog and video room lobby open, fit and close on three phone sizes
- [ ] Two-person video call on real devices

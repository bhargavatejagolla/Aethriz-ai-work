# Language support: what works and what does not

Written for engineers, product owners and translation reviewers. Last updated 24 December 2026.

The website has draft translations for **English, Hindi, Bengali, Marathi, Telugu, Tamil and Gujarati**.
All six translations were drafted by AI. **No fluent reader, clinician, privacy reviewer or lawyer has approved any of them.**
The website says so at the bottom of every translated page.

## Status

| Area | Status |
| --- | --- |
| Language choice on home, sign-in and registration, before an account exists | Implemented, tested in 7 languages |
| Choice kept in the browser for guests and in the profile for patients | Implemented, tested |
| Sign-in, registration, password help, contact, navigation, profile, check-in, dashboard, analysis, doctors, booking | Implemented as draft translations, tested |
| Home page | Partly translated. The sample phone card, sample lab report and accuracy figures are English |
| AI chat and AI health analysis in the chosen language | Implemented. Tested with a stand-in for Gemini, **not with the real service** |
| Medical, emergency, consent and privacy wording | English on purpose, with a translated note, until it is reviewed |
| Blood pressure, sugar and BMI category names; check-in recommendations | English on purpose, until reviewed |
| Simple language option and read-aloud | Implemented. Read-aloud needs a voice for the language on the device, and is not tested automatically |
| Stories, articles, body explorer, subscription, join-team | Not translated (planned) |
| Doctor, nurse and admin areas; video room; emails and SMS | Not translated (needs approval first) |
| 19 other listed languages, such as Kannada and Urdu | Can be saved as a preference. The website stays English; AI answers may use the language but are not tested |

### Demo or incomplete features found along the way

- Booking saves a real request with the status "pending". No payment, SMS, calendar invite or reminder exists, and the page now says so.
- The check-in result comes from fixed rules, not AI, and is now labelled that way.
- The home page health score, live readings and lab report are samples.
- The missed-consultation fee is recorded in notes but never collected.
- The nurse queue "Code Blue" flow is a simulation.
- Clinician writing tools use fixed templates when the AI is unavailable, without saying so.
- Food and product scanning has server functions but no web page.

## How a language is chosen

Account preference, then the choice saved in this browser, then a supported browser language, then English.

## Where things are

| What | Where |
| --- | --- |
| List of languages and their review status | `frontend/src/lib/languages-shared.ts` |
| Wording, one file per language | `frontend/src/lib/i18n/messages/*.json` |
| `useI18n()`: `t`, `tv` (stored values), `te` (server errors), `formatDate` | `frontend/src/lib/i18n/I18nProvider.tsx` |
| Safety wording component | `frontend/src/components/i18n/SafetyText.tsx` |
| AI prompt language, reply check, digit handling | `backend/lib/aiLanguage.ts`, `backend/lib/gemini.ts` |

A missing message is shown in English, logged as `[i18n] Missing translation`, and fails the tests.

## How AI answers are checked

The chosen language is sent with every request. The reply must be complete, and its script must match the language; Hindi and
Marathi are also told apart by common words. A wrong reply is asked for once more. After that the person sees a localized error,
never an English or invented answer. These checks cannot judge grammar or medical accuracy.
No text is sent to a translation service. The old `/api/translate` route, which used outside services, was removed.

## Approving a language

1. A fluent reader reviews the language's JSON file in context.
2. A clinician reviews health terms, then the `safety.*` wording. Safety translations can be added only after that;
   `e2e/i18n-unit.spec.mjs` blocks them until then and must be changed in the same pull request.
3. Privacy and legal reviewers approve the consent, terms and storage wording.
4. Someone tries the real AI service in that language, and a clinician reads the answers.
5. Add the code to `REVIEWED_LANGUAGES`. The draft notice then disappears for that language.

## Tests

- `npx playwright test --project=i18n-unit`: message files, and both AI routes with mocked Gemini in 7 languages.
- `npx playwright test --project=language`: patient journeys in 7 languages, layout at 320 px in the 6 translations, accessibility in Hindi.

Both use a fake Supabase server. SMS codes, saved language, booking replies and AI answers are also stand-ins.

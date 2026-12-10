# Ballose mobile apps (Android & iOS)

Thin native shells built with [Capacitor](https://capacitorjs.com) around the production Ballose web app, so every feature ships to the stores the same day it ships on the web. Native add-ons (push notifications, splash screen, haptics) come through Capacitor plugins.

## Build
1. Set `server.url` in `capacitor.config.json` to your production web URL.
2. `npm install` (inside `apps/mobile`)
3. `npx cap add android` and/or `npx cap add ios` (first time only)
4. `npx cap sync`
5. `npx cap open android` → build a signed AAB in Android Studio; `npx cap open ios` → archive in Xcode.

## Store readiness checklist
- App icons and splash (generate from `apps/web/public/icon.svg` with `@capacitor/assets`).
- Play Console: content rating questionnaire, Data safety form (mirror docs/privacy data map), target audience = 13+ unless a separate kids experience is built (Google Families policy).
- App Store: age rating, privacy nutrition labels, and **in-app purchases**: Apple and Google require their own billing for digital goods bought inside the app (Premium, cosmetics). Before release, either add StoreKit / Play Billing via a plugin such as RevenueCat, or ship the store builds without purchase flows. See docs/roadmap.md.

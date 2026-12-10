# Localization

- UI strings: `apps/web/lib/i18n.tsx`. Languages: English (source), French, Kiswahili, Amharic. **Non-English strings are first drafts and need native-speaker review before launch.**
- The language is auto-detected from the browser and saved per device; signed-in users also store `locale` on their profile.
- Content: quizzes carry a `language` field; AI trivia is generated in the player's locale.
- Currencies: plans have per-currency prices (`plan_prices`); add a currency by inserting rows. Amounts are stored in minor units.
- Fonts: the system stack includes Noto Sans Ethiopic for Ge'ez script.
- To add a language: add a dictionary to `DICT` and a `LANGS` entry, then translate game titles and instructions in `catalog.json` as needed (a localized catalog is on the roadmap).

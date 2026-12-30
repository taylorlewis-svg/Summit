# Summit

Formerly Caliber. 
Personal calorie and nutrient tracker. Open it at https://taylorlewis-svg.github.io/Caliber/ and use Share > Add to Home Screen on iPhone.

Version 0.5. All data is stored on the device (localStorage); use Setup > Save backup to keep a copy.

## Food data

- About 13,400 common foods (USDA Foundation, SR Legacy and FNDDS) ship with the app in `data/foods.json` (about 2.3 MB, ~0.55 MB over the network) so they search instantly and offline. Rebuild it with `tools/build_foods.py` when USDA publishes new data (see the script's docstring).
- Online search covers branded and packaged foods via the free [USDA FoodData Central](https://fdc.nal.usda.gov/) API. The shared `DEMO_KEY` is heavily rate limited, so paste your own free key in Setup and tap Test key.
- Barcodes are looked up in USDA branded foods first, then [Open Food Facts](https://world.openfoodfacts.org/). A barcode that isn't found can be added once as a custom food and will scan from then on.

## Files

- `index.html`: page markup; loads `app.css` and `app.js`.
- `app.js`: the whole app (nutrients, food lookups, screens, actions). Bump `VER`, add a `PATCH` entry and bump the cache name in `sw.js` for each version.
- `app.css`: styles (white and blue).
- `sw.js`: offline support (network first, cache fallback; food API calls are not cached).
- `vendor/zxing.min.js`: barcode decoding ([@zxing/library](https://github.com/zxing-js/library) 0.23, Apache-2.0; see `vendor/zxing-LICENSE.txt`). Loaded only when the scanner opens.

## Accounts and sync (optional)

Signing in (Setup > Account) syncs logs, foods, recipes, meals, weigh-ins and settings across devices through a free Supabase project. Each account can only read its own row (row level security).

1. Create a project at supabase.com.
2. SQL Editor: run `supabase/setup.sql`.
3. Authentication > Sign In / Providers > Email: turn off **Confirm email**. Supabase's built-in mailer only delivers to members of your Supabase organization, so other people would never get a confirmation link. (To send password-reset emails to anyone, add a free custom SMTP provider such as Brevo or Resend under Authentication > Emails > SMTP Settings.)
   Also set Site URL (Authentication > URL Configuration) to `https://taylorlewis-svg.github.io/Summit/`.
4. Put the project URL and publishable key into `SB_URL` / `SB_KEY` at the top of the sync section in `app.js`. The publishable key is meant to be public; never use the secret key here.

Sync merges per item: each food, recipe, meal, batch, logged day and weigh-in (plus settings) keeps whichever device's edit is newest.

# Hishab

Stock, orders and money book for a diecast shop, in Bangla and English. React and Vite on Vercel, with the data in Supabase.

- `src/lib/logic.ts`: every total and the Google Sheets import. No screen code.
- `src/lib/i18n.ts`: all wording, as `[English, Bangla]` pairs.
- `src/lib/api.ts`: login, loading and saving. All saves go through the database function `save()`, so each one is stored whole or not at all.
- `supabase/`: the tables, access rules and the `join` function behind invite links.

## Run

```bash
npm install
npm run dev                      # uses the live database
npx vite --mode mock             # made-up data in memory
npm test                         # totals, undo and import
PLAYWRIGHT=playwright CHROME=/path/to/chrome npm run test:ui
```

## Access

Only people in the `members` table can read or change the book. A member makes a one-time link under Account to add a partner or set a new password.

Each shop has its own book, and access rules keep them apart. Only the first shop (`books.host`) can make links that open a new shop.

Upcoming cars are not counted as money spent, and pre-bookings are not counted as sales.

`src/lib/logic.ts` turns every row into balanced entries: what the business has always equals what it owes, plus the owners' money, plus profit. `moves` holds everything besides buying, selling and ordinary costs (owners, loans, suppliers, returns, losses). Run the files in `supabase/migrations` in order before deploying code that needs them.

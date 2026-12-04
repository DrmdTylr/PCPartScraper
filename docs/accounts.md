# Accounts and tracked lists

The owner and a few invited people log in by email link. Each keeps their own lists of tracked parts and saved filters
("watches"), with target prices, and gets Discord alerts for them in their own channel. The prices stay encrypted on
GitHub Pages: a small Cloudflare Worker with a D1 database holds the accounts and lists, and gives the data key only to
someone who is logged in.

Until `VITE_API_URL` is in `.env`, the site is built exactly as before, with the unlock code. Nothing changes for the
live site until the steps below are done.

## Set it up (once)

Run these from the repo folder. `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `.env` are used by Wrangler.

1. Make the database, and put the `database_id` it prints in `src/worker/wrangler.toml`:

   ```
   npx wrangler@4 d1 create part-prices
   ```

2. Make its tables:

   ```
   npx wrangler@4 d1 execute part-prices --remote --file src/worker/schema.sql -c src/worker/wrangler.toml
   ```

3. Give the Worker its secrets. `DATA_KEY` is the `UNLOCK_CODE` from `.env`. `ADMIN_TOKEN` is a new long random
   value (`node -e "console.log(crypto.randomBytes(32).toString('base64url'))"`); keep a copy for step 5.

   ```
   npx wrangler@4 secret put DATA_KEY -c src/worker/wrangler.toml
   npx wrangler@4 secret put ADMIN_TOKEN -c src/worker/wrangler.toml
   ```

4. Deploy it. Wrangler prints its address, such as `https://part-prices.<name>.workers.dev`.

   ```
   npx wrangler@4 deploy -c src/worker/wrangler.toml
   ```

5. Add to `.env`:

   ```
   WORKER_URL=https://part-prices.<name>.workers.dev
   VITE_API_URL=https://part-prices.<name>.workers.dev
   ADMIN_TOKEN=<the value from step 3>
   ```

6. Invite yourself, then publish. From the next publish on, the site asks for an email instead of the code.

   ```
   npm run accounts -- invite you@example.com
   npm run deploy
   ```

## Login mail

The Worker sends login links with [Resend](https://resend.com) when it has a `RESEND_API_KEY` secret. Resend's free
tier can send to any address only from a domain you have verified with it. Without a domain it sends only to the
address the Resend account was made with. Set the sender with a `MAIL_FROM` variable in `wrangler.toml`, such as
`MAIL_FROM = "Part prices <login@yourdomain>"`.

Without mail, the owner makes a link and sends it to the person (it works once, within 15 minutes):

```
npm run accounts -- link friend@example.com
```

## Everyday commands

```
npm run accounts -- list                         who is invited, their lists, whether Discord is set
npm run accounts -- invite friend@example.com
npm run accounts -- link friend@example.com      a login link, without mail
npm run accounts -- webhook friend@example.com https://discord.com/api/webhooks/...   (or "none")
npm run accounts -- remove friend@example.com
```

Each person can also set or remove their own Discord webhook in Settings on the site.

## Removing someone

`npm run accounts -- remove <email>` logs them out everywhere: the site checks the account at each visit and drops
the stored key when the account is gone. A browser that was offline may still hold the old data key, so it could still
read prices published with that key. To close that too, publish with a new key:

1. Remove the `UNLOCK_CODE` line from `.env` (keep a copy until this is done), then `npm run key`.
2. Give the Worker the new key: `npx wrangler@4 secret put DATA_KEY -c src/worker/wrangler.toml`.
3. Publish: `npm run deploy -- --replace-history` (the old site was made with the old key).

People still invited get the new key at their next visit, without logging in again.

## Alerts

Each scheduled run reads every account's lists through the Worker (`WORKER_URL`, `ADMIN_TOKEN`) and posts to that
person's webhook:

- a tracked part whose in-stock price at a shop fell more than 5% in 24 hours (the Drops page rule);
- a tracked part, or a watch's match, at or under the item's target price at a shop.

Each fall and each crossing is posted once. A price that goes back over its target and then under it again is posted
again. The owner's own channel (`DISCORD_WEBHOOK_URL`) keeps getting all drops as before.

## How it fits together

- `src/worker/api.ts`: the API. The session is a token the site sends in a header, kept in the browser, not a cookie.
  The site (github.io) and the Worker (workers.dev) are different sites, and browsers such as Safari block cookies
  between them. Only the site's own origin may call the API from a browser.
- `src/worker/schema.sql`: the tables. Login links and sessions are stored only as hashes.
- `src/pipeline/list-alerts.ts`: the alerts, run from `src/cycle.ts`.
- `src/web/data/account.ts`, `src/web/pages/Lists.tsx`, `src/web/components/Track.tsx`: the site.
- The browser tests run the same API on Node's SQLite (`e2e/server.ts`, `e2e/accounts.spec.ts`).

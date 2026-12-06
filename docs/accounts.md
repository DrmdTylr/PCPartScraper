# Accounts and tracked lists

People sign up on the site with a username and password; anyone with the site's address can (owner's choice, 04 Dec),
and every account sees all prices. Each person keeps their own lists of tracked parts and saved filters ("watches"),
with target prices, and gets Discord alerts for them in their own channel. No email is used. The prices stay encrypted
on GitHub Pages: a small Cloudflare Worker with a D1 database holds the accounts and lists, and gives the data key only
to someone who is logged in.

Passwords are kept only as salted PBKDF2 hashes. Ten wrong passwords lock a username for 15 minutes, and one address can
make at most five accounts an hour.

Live since 04 Dec: the Worker is https://part-prices.drmdtylr.workers.dev. Without `VITE_API_URL` in `.env` the site is
built with the unlock code instead.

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

6. Publish. From then on, the site shows Log in and Sign up instead of the code.

   ```
   npm run deploy
   ```

## Everyday commands

```
npm run accounts -- list                               who has an account, their lists, whether Discord is set
npm run accounts -- password <username> <new password> a forgotten password; logs them out everywhere
npm run accounts -- webhook <username> <url|none>
npm run accounts -- remove <username>                  logs them out and keeps them out; the name stays taken
npm run accounts -- restore <username>
```

People change their own password and Discord webhook in Settings on the site.

## Removing someone

`npm run accounts -- remove <username>` logs them out everywhere: the site checks the account at each visit and drops
the stored key when the account is gone. A browser that was offline may still hold the old data key, so it could still
read prices published with that key. To close that too, publish with a new key:

1. Remove the `UNLOCK_CODE` line from `.env` (keep a copy until this is done), then `npm run key`.
2. Give the Worker the new key: `npx wrangler@4 secret put DATA_KEY -c src/worker/wrangler.toml`.
3. Publish: `npm run deploy -- --replace-history` (the old site was made with the old key).

Everyone still logged in gets the new key at their next visit, without logging in again. Because anyone can sign up, a
new key keeps out only old copies; a removed person could sign up again under a new name.

## Alerts

Each scheduled run reads every account's lists through the Worker (`WORKER_URL`, `ADMIN_TOKEN`) and posts to that
person's webhook:

- a tracked part whose in-stock price at a shop is 5% or more under the cheapest current in-stock price at any other
  shop, only a new low at that shop (fell within the last day, T-204), 🔥 when no shop has been lower in 30 days (the deal channels' rule, T-194); each price is posted once;
- a tracked part, or a watch's match, at or under the item's target price at a shop;
- a build whose total fell more than 5% since the last post about it (or since it was first seen), with the parts that
  got cheaper and where, or went to or below its target total. Parts in builds also count as tracked parts.

Each fall and each crossing is posted once. A price that goes back over its target and then under it again is posted
again. Everyone also sees the shared drop channels; see docs/discord.md for the server and for giving someone their own channel.

Settings, Notifications (T-198) lets each person change both 5%s (1 to 90, whole numbers; kept in the `alert_pref`
table) and turn part alerts (tracked parts and watches) or build alerts (builds and their parts' deals) off. It also lists
the shared channels (#big-deals and the eight drop channels) with a tick each: unticking one hides it from that person on
the Discord server, with a member overwrite the Worker's bot puts on the channel. The Worker knows who the person is on
Discord from their #alerts channel (saved when #get-alerts or `npm run discord -- person` makes it). `npm run discord --
setup` keeps these overwrites. After pulling this change, apply `src/worker/schema.sql` to D1 again and redeploy the Worker.

## Builds

A build (T-138) is a parts list for one PC: a CPU, CPU cooler, motherboard, graphics card, case and power supply, and
any number of memory kits and drives, each with a quantity and optionally pinned to one shop. Its page (`#/b/<id>`) shows
each part's price, the total and the total by day. Builds live in the `build` and `build_item` tables; an existing
database gets them by running the schema again (step 2 above: every statement is `IF NOT EXISTS`), then deploying the
Worker (step 4). Until then the site hides builds.

The Builds page (`#/builds`, T-165) has two headings to switch between: All Builds, the builds people have shared, and
My Builds (`#/builds/mine`), one's own, shared or not. Both are cards with filters (price, when shared, cooler type, CPU
socket, graphics chip, case type), a sort and a search; New build starts one. On its own build's page an owner ticks
Show in All Builds and adds a picture. The browser makes the picture a JPEG of at most 1600 pixels a side; the Worker
takes only JPEGs of up to 800 KB and keeps them in D1 (`build_image`). Pictures are fetched with the session, so only
logged-in accounts see them. Anyone else's shared build opens read-only, and each account has one vote per build (not
its own). `build_share`, `build_image` and `build_vote` come with the schema, as above.

Anyone can copy a shared build into their own builds with Copy to my builds (T-185). The owner account, named by `OWNER`
in `src/worker/wrangler.toml`, can tick Featured on any shared build; featured builds come first in All Builds, under
Featured (T-186), and stop being featured when unshared. The owner account also holds the template builds, one per
budget (€500 to €3,000): after each publish the scheduled run makes a gaming build at each budget with the builder
(`src/pipeline/templates.ts`) and sends it to `POST /admin/templates`, which replaces that budget's parts and keeps it
shared and featured. A template the owner deletes comes back at the next run; a budget the builder cannot fill is left as
it was. `build_feature` and `build_template` come with the schema.

## How it fits together

- `src/worker/api.ts`: the API. The session is a token the site sends in a header, kept in the browser, not a cookie.
  The site (github.io) and the Worker (workers.dev) are different sites, and browsers such as Safari block cookies
  between them. Only the site's own origin may call the API from a browser.
- `src/worker/schema.sql`: the tables. Passwords and sessions are stored only as hashes.
- `src/pipeline/list-alerts.ts`: the alerts, run from `src/cycle.ts`.
- `src/web/data/account.ts`, `src/web/pages/Lists.tsx`, `src/web/components/Track.tsx`: the site; builds in
  `src/web/builds.ts`, `src/web/gallery.ts`, `src/web/picture.ts`, `src/web/pages/Build.tsx`, `src/web/pages/Builds.tsx` and
  `src/web/components/BuildButton.tsx`.
- The browser tests run the same API on Node's SQLite (`e2e/server.ts`, `e2e/accounts.spec.ts`).

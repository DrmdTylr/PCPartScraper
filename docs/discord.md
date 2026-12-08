# Discord

The scheduled run posts deals to a Discord server through webhooks. A one-off script builds the server's
channels and webhooks with a bot. The Worker also uses the bot, once a minute, to answer #get-alerts.

## The layout

```
📌 Start here       (read-only)   #welcome, #how-alerts-work, #get-alerts (members may post here)
🔥 Deals            (read-only)   #big-deals          deals 15% or more under the next shop
📉 Drops by part    (read-only)   #cpu-drops #gpu-drops #ram-drops #motherboard-drops
                                  #storage-drops #psu-drops #cooler-drops #case-drops
👤 My alerts        (private)     #alerts-<username>  one per person: only they and the owner see it
💬 Chat                           #general, #build-help
🔧 Admin            (owner only)  #misc-summary, #run-status
```

- A deal, an in-stock price at one shop 5% or more under the cheapest current in-stock price at any other shop (T-194),
  goes to its part type's channel; one of 15% or more goes to #big-deals too. Only a new low for the part is posted: its
  cheapest in-stock price at any shop fell within the last day below the cheapest in-stock price any shop had over the
  7 days before (T-254), so a shop that has sat under the others for days is not, nor a fall while the part was cheaper
  earlier in the week. The card says how far the part's cheapest fell. 🔥 marks one that is also the lowest any shop has had in 30 days. Every deal is
  a card (an embed) with the shop's picture, the price, the next cheapest shop's price
  and a link to the price history, coloured by part type. Prices are compared in euro at today's rate. A price is posted
  once; again when that shop goes lower, or after 72 hours at a different price.
- A person's channel gets their tracked parts, watches under target and build alerts (pink cards), with their own %s;
  on the site, Settings, Notifications also hides shared channels from them (docs/accounts.md, Alerts).
- #misc-summary gets the misc parts summary; #run-status gets a card when a run finishes with problems (a shop not
  stored, alerts not sent, a failed run).

## Setting it up

1. **Make the bot.** At <https://discord.com/developers/applications> press New Application and name it (say,
   "Price alerts"). On the **Bot** page press Reset Token, copy it and put it in `.env` as
   `DISCORD_BOT_TOKEN=...`. On the same page turn on **Server Members Intent** (the `person` command uses it to find
   people by name).
2. **Make the server** in Discord: + in the server list, Create My Own, For me and my friends.
3. Run `npm run discord -- setup`. The first time it prints a link to add the bot to the server: open it, pick the
   server, Authorise, and run the command again. It makes the channels, sets who can post in them, makes a webhook in
   each alert channel and saves them in `.env`:

   | `.env` | Channel |
   |---|---|
   | `DISCORD_WEBHOOK_BIG` | #big-deals |
   | `DISCORD_WEBHOOK_CPU`, `_GPU`, `_RAM`, `_MOTHERBOARD`, `_STORAGE`, `_PSU`, `_COOLER`, `_CASE` | the part channels |
   | `DISCORD_WEBHOOK_ADMIN` | #misc-summary |
   | `DISCORD_WEBHOOK_RUN` | #run-status |

   It also prints an invite link. Running it again is safe: it makes only what is missing and puts the permissions back.
4. **People get their own channel themselves** in #get-alerts (T-159), as #welcome explains: they sign up on the
   site, join the server, and send `new user alert for <site username>`. Within a minute the
   Worker's cron makes `#alerts-<username>`, sets its webhook on their account, and answers with ✅ (or ❌ and what to
   fix). An account that already has a webhook is not moved, so one member cannot take another's alerts. This needs
   **Message Content Intent** on, on the Bot page (otherwise the bot sees no text), and the bot token as a Worker
   secret. The server's id is `DISCORD_GUILD_ID` in `src/worker/wrangler.toml`.

   ```
   npx wrangler@4 secret put DISCORD_BOT_TOKEN -c src/worker/wrangler.toml
   ```

5. **Or give someone their channel yourself** (also the way to move a channel to another member). They sign up on
   the site and join the server with the invite link (`npm run discord -- invite` prints it again), then run
   `npm run discord -- person <their site username> <their Discord name>`. It makes `#alerts-<username>`, lets only
   them (and you) see it, and sets its webhook on their account. If the name is not found, give their user id
   instead (Discord: Settings, Advanced, Developer Mode; then right-click them, Copy User ID).

6. **The logo.** `npm run discord -- avatar` sets `src/discord/avatar.png` as the bot's picture and every alerts
   webhook's, so posts show it. Webhooks made later (by setup, `person` or #get-alerts) get it when they are made; run it
   again only after changing the picture, and rewrite `src/discord/avatar.ts` from it first (its test says so). The
   server's own icon is set by hand: Server Settings, Overview, upload the same file.

`DISCORD_WEBHOOK_URL`, the old single channel, is now only the fallback: a part type without its own webhook, and
the misc summary when `DISCORD_WEBHOOK_ADMIN` is not set, go there.

`DISCORD_BOT_TOKEN` can make and delete channels in the server: keep `.env` private, and reset the token on the Bot
page if it leaks. Webhook addresses let anyone post into that channel, so they stay in `.env` too.

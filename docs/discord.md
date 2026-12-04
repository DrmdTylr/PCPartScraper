# Discord

The scheduled run posts price drops to a Discord server through webhooks. A one-off script builds the server's
channels and webhooks with a bot; after that the bot is not needed for posting.

## The layout

```
📌 Start here       (read-only)   #welcome, #how-alerts-work
🔥 Deals            (read-only)   #big-deals          drops of 25% or more, any part type
📉 Drops by part    (read-only)   #cpu-drops #gpu-drops #ram-drops #motherboard-drops
                                  #storage-drops #psu-drops #cooler-drops #case-drops
👤 My alerts        (private)     #alerts-<username>  one per person: only they and the owner see it
💬 Chat                           #general, #build-help
🔧 Admin            (owner only)  #misc-summary, #run-status
```

- A drop of 10% or more in 24 hours goes to its part type's channel; one of 25% or more goes to #big-deals too.
  Each is a card (an embed) with the shop's picture, the old and new price and a link to the price history, coloured
  by part type.
- A person's channel gets their tracked parts, watches under target and build alerts (pink cards).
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
4. **Give someone their channel**: they sign up on the site and join the server with the invite link
   (`npm run discord -- invite` prints it again), then run
   `npm run discord -- person <their site username> <their Discord name>`. It makes `#alerts-<username>`, lets only
   them (and you) see it, and sets its webhook on their account. If the name is not found, give their user id
   instead (Discord: Settings, Advanced, Developer Mode; then right-click them, Copy User ID).

`DISCORD_WEBHOOK_URL`, the old single channel, is now only the fallback: a part type without its own webhook, and
the misc summary when `DISCORD_WEBHOOK_ADMIN` is not set, go there.

`DISCORD_BOT_TOKEN` can make and delete channels in the server: keep `.env` private, and reset the token on the Bot
page if it leaks. Webhook addresses let anyone post into that channel, so they stay in `.env` too.

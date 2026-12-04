// The Cloudflare Worker (T-121). Deployed with: npx wrangler deploy -c src/worker/wrangler.toml
// Its cron answers #get-alerts once a minute (T-159).
import { handle, type Env } from './api.ts'
import { checkSignups, type SignupEnv } from './discord-signup.ts'

type Ctx = { waitUntil(p: Promise<unknown>): void }

export default {
  fetch: (req: Request, env: Env) => handle(req, env),
  scheduled: (_event: unknown, env: Env & SignupEnv, ctx: Ctx) => {
    ctx.waitUntil(checkSignups(env, { log: (line) => console.log(line) }).catch((e: Error) => console.log(`#get-alerts check failed: ${e.message}`)))
  },
}

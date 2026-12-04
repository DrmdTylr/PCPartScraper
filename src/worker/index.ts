// The Cloudflare Worker (T-121). Deployed with: npx wrangler deploy -c src/worker/wrangler.toml
import { handle, type Env } from './api.ts'

export default { fetch: (req: Request, env: Env) => handle(req, env) }

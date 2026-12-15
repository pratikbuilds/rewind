import { app } from './app'
import { config } from './config'

console.log(`Rewind API listening on http://${config.host}:${config.port}`)
if (!config.coingeckoKey) console.warn('COINGECKO_PRO_API_KEY is not set. Data routes will answer 503.')

// Bun serves whatever this file exports. A busy wallet can take a while to
// read, so the connection is allowed to sit quiet for longer than Bun's 10 seconds.
export default { port: config.port, hostname: config.host, idleTimeout: 60, fetch: app.fetch }

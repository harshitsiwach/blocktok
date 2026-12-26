# BlockTok

Sign in by email through Privy to play five games or open Profile. The embedded Solana wallet supports native test SOL on Devnet only. Never send real funds. ETH is reserved for a later release.

## Start locally

Use Node.js 24+ and npm. In the [Privy dashboard](https://dashboard.privy.io), enable email login and Solana embedded wallets for the app configured in `shared/privy.ts`. Allow your development origin and your HTTPS deployment origin. The browser uses only the public App ID. Keep app secrets and private keys out of the client.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. For phones, use an allowed HTTPS origin. The install script installs the SDK and Solana dependencies in client/privy. If npm was offline, run `npm run install:privy` and restart the dev server. Development stays locked until the SDK is available.

## Posts

For automatic wallet verification, enable **Return user data in an identity token** under Privy → User management → Authentication → Advanced and sign in again. Otherwise, choose **Verify with Privy** in Posts or Profile. The server verifies the Privy access token and a Solana message signature bound to the app, user, session and address. The proof stays in memory until reload or logout. This requires no SOL. Signed-in users can see wallet addresses. Posts are plain text up to 280 characters. Shared links require login.

For local development, leave both Supabase variables blank to use the SQLite file in data/posts.sqlite. Local posts stay on that server. Switching to Supabase starts a separate feed.

For a shared database, use a Supabase project with the Data API enabled.

1. In Supabase SQL Editor run [posts.sql](docs/posts.sql). It creates private tables and a service-role-only function.
2. Add SUPABASE_URL and SUPABASE_SECRET_KEY to the project root .env, or to your deployment's server secrets. Use the https://PROJECT_REF.supabase.co URL and an sb_secret_ key from Settings → API Keys. Keep secrets out of chat, git and client variables.
3. Restart the server. Production disables posts until both variables are configured.
4. Check with two Privy accounts. Post as one, open the copied link as the other, then like it. Refresh the author's Profile to confirm the count. The other profile should have no authored copy.

## Verify

- `npm test` runs unit tests, including the preserved arcade modules.
- `npm run test:browser` exercises desktop and phone layouts with simulated Privy, QR and RPC responses. It needs a Chromium browser.
- `npm run build` checks the real SDK integration and builds the site. Run `npm run test:hosting` to check the static host and disabled legacy endpoints.
- Before deploying, check sign-up, login, session restoration and logout with Privy. In Profile, scan the receive QR with another Devnet wallet and compare the address. Send test SOL in both directions, check cancellation, then verify confirmed transfers in Solana Explorer.

The server serves static assets, a health check and the authenticated posts API. The login gate controls the client UI. No guest, rewards, treasury or other legacy API routes are mounted. [Previous arcade notes](docs/legacy-arcade.md) describe the inactive version only.

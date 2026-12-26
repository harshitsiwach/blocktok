# BlockTok

A social arcade you can build in. Swipe through games, make your own without code, publish them, and like, comment on, share or remix everyone else's.

Sign in by email through Privy. The embedded Solana wallet supports native test SOL on Devnet only. Never send real funds. ETH is reserved for a later release.

| Tab | What it does |
|---|---|
| Games | Full-screen feed. Covers play themselves. Double tap to like. |
| Explore | Search, categories, top and new player-made games |
| Create | The game maker |
| Posts | Short posts. Paste a game link and it becomes playable. |
| Profile | Wallet, best scores, your games and posts |

## Games

- **Rift Strike**: first-person shooter. Three weapons, dash, double jump, waves and a boss every fifth wave.
- **Powder Rush**: downhill snowboarding. Spins, flips, grabs, rails and an avalanche behind you.
- **Blade Frenzy**: slice food in 60 seconds. Every cut is a real cut, so pieces can be sliced again.
- Nova Rush, Sky Stack, Reef Pop, Beat Flux and Hoop Heat.
- Sixteen more made with the maker itself, including a kart race, a skate runner, mini golf and a slingshot. Remix any of them.

Best scores are kept in the browser and are not verified.

## The game maker

Pick a starting type or press **Surprise me**, then change anything:

- **Level**: paint blocks and characters. **New layout** generates another level of the same kind.
- **Hero**: nine ways to play (run and jump, auto-run, fly, walk, hop, drive, slide, pull and launch, tap), 2D, 3D or first-person view, and special moves.
- **Characters**: what each one looks like, how it moves and what happens when you touch it. Use a sticker or draw your own.
- **Look**: six art styles, twelve worlds, weather and music.
- **Rules**: how to win, plus "when this happens, do that" rules.

Drafts save in the browser as you work. **Save as file** and **Upload a game file** move a game between devices.

A published game is a JSON document, never code. [doc.ts](shared/maker/doc.ts) defines the format and rebuilds every file field by field. The server stores only that rebuilt copy and refuses games with no way to win. To add a starting type, add an entry to [starters.ts](shared/maker/starters.ts), list it in [official.ts](shared/official.ts) and run `node art/covers.mjs` for its cover.

## Start locally

Use Node.js 24+ and npm. In the [Privy dashboard](https://dashboard.privy.io), enable email login and Solana embedded wallets for the app configured in `shared/privy.ts`. Allow your development origin and your HTTPS deployment origin. The browser uses only the public App ID. Keep app secrets and private keys out of the client.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. For phones, use an allowed HTTPS origin. The install script installs the SDK and Solana dependencies in client/privy. If npm was offline, run `npm run install:privy` and restart the dev server. Development stays locked until the SDK is available.

## Posts and published games

For automatic wallet verification, enable **Return user data in an identity token** under Privy → User management → Authentication → Advanced and sign in again. Otherwise, choose **Verify with Privy** when asked. The server verifies the Privy access token and a Solana message signature bound to the app, user, session and address. The proof stays in memory until reload or logout. This requires no SOL. Signed-in users can see wallet addresses. Posts and comments are plain text up to 280 characters. Shared links require login.

The games API is public to read. Publishing, liking, commenting and reporting need a verified wallet. Creators are shown by a shortened address. A game reported by five people leaves the feeds but stays available by link and on its creator's profile.

For local development, leave both Supabase variables blank to use the SQLite file in data/posts.sqlite. Local posts and games stay on that server. Switching to Supabase starts a separate feed.

For a shared database, use a Supabase project with the Data API enabled.

1. In Supabase SQL Editor run [posts.sql](docs/posts.sql), then [creations.sql](docs/creations.sql). They create private tables and service-role-only functions.
2. Add SUPABASE_URL and SUPABASE_SECRET_KEY to the project root .env, or to your deployment's server secrets. Use the https://PROJECT_REF.supabase.co URL and an sb_secret_ key from Settings → API Keys. Keep secrets out of chat, git and client variables.
3. Restart the server. Production disables posts and published games until both variables are configured. Built-in games and the maker still work.
4. Check with two Privy accounts. Publish a game and a post as one, open the copied links as the other, then like them. Refresh the author's Profile to confirm the count. The other profile should have no authored copy.

## Verify

- `npm test` runs unit tests, including the preserved arcade modules.
- `npm run test:browser` signs in with simulated Privy, QR and RPC responses on desktop and phone layouts, then makes, publishes, remixes and deletes a game, posts, and opens twelve games. It needs a Chromium browser.
- `npm run build` checks the real SDK integration and builds the site. Run `npm run test:hosting` to check the static host and disabled legacy endpoints.
- Before deploying, check sign-up, login, session restoration and logout with Privy. In Profile, scan the receive QR with another Devnet wallet and compare the address. Send test SOL in both directions, check cancellation, then verify confirmed transfers in Solana Explorer.

The server serves static assets, a health check, and the posts and games APIs. The login gate controls the client UI. No guest, rewards, treasury or other legacy API routes are mounted. [Previous arcade notes](docs/legacy-arcade.md) describe the inactive version only.

Maker stickers are [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft, used under the [MIT License](client/public/fluent-emoji-LICENSE.txt).

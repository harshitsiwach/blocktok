# BlockTok

A social arcade you can build in. Swipe through games, make your own without code, publish them, share them anywhere, launch a token for them, sell items in them, and earn other people's tokens by scoring.

Anyone can look around, play and build without an account. Logging in is needed to publish, like, comment, earn and buy. It takes an email, through Privy, which also makes a Solana wallet. People who already have a wallet can use that one instead. Everything runs on Solana Devnet with test SOL. Never send real funds.

New visitors land on a front page that explains all of this. It stays available at `/#welcome`.

| Tab | What it does |
|---|---|
| Games | Full-screen feed. Covers play themselves. Double tap to like. |
| Explore | Search, categories, top and new player-made games, and tokens you can earn |
| Create | The game maker |
| Posts | Short posts. Paste a game link and it becomes playable. |
| Profile | Wallet, tokens, best scores, your games and posts |

## Games

- **Rift Strike**: first-person shooter. Three weapons, grenades, dash, launch pads, seven kinds of enemy with weak spots, and a choice of power after every wave. Each boss opens a new part of the rift.
- **Powder Rush**: downhill snowboarding through a terrain park, a slalom, a village and rush hour, with spins, flips, grabs, rails and an avalanche behind you.
- **Blade Frenzy**: slice food against the clock. Fill orders to win back time. Every cut is a real cut, so pieces can be sliced again.
- Nova Rush, Sky Stack, Reef Pop, Beat Flux and Hoop Heat.
- Eighteen more made with the maker itself, including a kart race, a boss battle, a treasure run, mini golf and a slingshot. Remix any of them.

The first three have missions and levels that stay on the device. Each level unlocks a new look and makes points worth more.

Best scores are kept in the browser and are not verified. Scores in games with a token are, see below.

## How the games look

Every game is a Three.js scene standing in the same storm, drawn by one small kit in [client/src/storm](client/src/storm). The sky is the light: it is painted on the graphics card, and every surface, the sea, the rain and the mist read from it. Materials are baked when a game opens, from short recipes, so there are no texture files to download. Games made in the maker get all of it by themselves, in any of the six art styles.

- None of it touches the rules. Scenery never draws on the luck a round uses, and a flat game is filmed through a long lens, so everything stays exactly where you would tap it.
- It holds 60 frames a second. Opening a game ends with a short speed test that picks how sharply to draw. After that [Pace](client/src/storm/finish.ts) draws less when frames come late, and sharpens again when there is room.
- Without a usable graphics card, the flat games and the 3D maker games are painted in 2D instead. Rift Strike, Powder Rush and Blade Frenzy always need 3D.

`node art/looks/capture.mjs` plays every game with the same seed and inputs and photographs it, with the look held back at any of its nine layers. It can also compare two versions of the code move by move, or time the frames. `node art/looks/page.mjs` turns the pictures into one page of before and after.

## The game maker

**Make my first game** asks four questions and hands over a finished game. Or pick a starting type, or press **Surprise me**, then change anything:

- **Level**: paint blocks and characters. **New layout** generates another level of the same kind. A game can have up to eight levels, each in its own world.
- **Hero**: nine ways to play (run and jump, auto-run, fly, walk, hop, drive, slide, pull and launch, tap), 2D, 3D or first-person view, and special moves, from blasters and bombs to a boomerang and a blink.
- **Characters**: what each one looks like, how it moves and what happens when you touch it. Use a sticker, draw your own or bring in a picture. Pickups include magnets, giants and double points.
- **Look**: six art styles, twelve worlds, weather and music.
- **Rules**: how to win, combos, plus "when this happens, do that" rules, including giving tokens out and what a boss does at half health.

Drafts save in the browser as you work. **Save as file** and **Upload a game file** move a game between devices.

A published game is a JSON document, never code. [doc.ts](shared/maker/doc.ts) defines the format and rebuilds every file field by field. The server stores only that rebuilt copy and refuses games with no way to win. To add a starting type, add an entry to [starters.ts](shared/maker/starters.ts), list it in [official.ts](shared/official.ts) and run `node art/covers.mjs` for its cover.

## Sharing a game

Every game has a page of its own at `/play/ID`. It opens straight into the game for people who have never heard of BlockTok, with a picture and description that X, Reddit, Telegram, WhatsApp and Discord show as a preview. Logging in, earning and buying work there too. **Share** on any game has the links.

| Where | What happens |
|---|---|
| X, Reddit, WhatsApp | A link with a large picture. It opens the game in the browser. |
| Telegram | The same link, or a mini app that runs inside Telegram. In @BotFather, set the mini app address to `https://YOUR_SITE/tg` and put `BOT/APP` in `TELEGRAM_APP`. |
| Any website | The embed code puts `/embed/ID` in a frame. |
| Home screen | Each game installs as an app with its own name and icon, and keeps working offline. |

What the platforms do not allow:

- **X** can run a page inside a post with a player card, but its rules reserve those for audio and video. Setting `X_PLAYER_CARD=on` adds the tags. X still decides whether to show them, so the picture stays the default.
- **Reddit** only runs games inside posts when they are built with its own Devvit kit. Links work everywhere.
- **Telegram** only allows TON and TON Connect in mini apps, so the mini app is the game alone, without wallets or tokens.

Framed pages and the mini app never offer a wallet. A site around the frame could otherwise trick someone into approving something.

## Wallets

Everyone who logs in gets a BlockTok wallet, made by Privy. In Profile they can connect one they already have, such as Phantom, Solflare, Backpack, Jupiter, OKX or MetaMask's Solana account, and pick which one pays and gets paid. The choice shows next to every button that spends or receives.

The first wallet a login plays with stays its identity. An outside wallet has to sign for the current session before the server accepts it, and never becomes a second player. To let people log in with a wallet instead of an email, turn on **Solana wallets** under Login methods in the Privy dashboard. The app notices by itself.

People without test SOL can ask for some on the spot. The server prints the address of its starter wallet when it starts. Send Devnet SOL there and each new player gets 0.06 once, up to 200 a day. While it is empty, the button leads to the public faucet.

## Items

Creators can sell or give away things in their game. Each one is an NFT made with Metaplex Core, so players own it, can give it to a friend from their profile, and can resell it on any Solana marketplace that supports Core on Devnet.

An item can be just for collecting or do something in the game: a new look, an extra life or jump, more speed, a shield, a blaster, or 25% more tokens. The creator sets the picture, price, number and, once the game has a token, the score that unlocks it. Free and unlocked items are one per player.

A sale is a single transaction: the player pays the creator directly and receives the item. BlockTok never holds the money. Opening a shop costs the creator about 0.003 SOL once, and each item costs its buyer about the same to store on Solana. Items only work for whoever owns them when a round starts, and the server replays the round with the same advantages.

## Tokens

The creator of a published game can launch one token for it. One tap uses sensible defaults, and everything can be changed first.

**Tokenomics are pump.fun's, because the token is made by pump.fun's own program.** Supply is fixed at 1 billion with 6 decimals. 79.3% sells on the bonding curve and 20.7% goes to the PumpSwap pool when the curve sells out. Trades pay pump.fun's fee (0.95%) and the creator's (0.30%). Devnet differs in one way: its curve starts at 0.3 SOL instead of 30, so everything costs about 100 times less.

**The player pool.** pump.fun has no team allocation, so the pool is bought. At launch the creator buys 5, 10 or 20% of the supply at the opening price and all of it goes to players. Creating the coin, buying and funding the pool is one transaction, so it all happens or none of it does. Anyone can add more later. Nobody can withdraw it.

**Earning.** The creator picks how a round turns into tokens, and the token's page says it in plain words:

- **By score**: every point counts until the target score, which earns a full round.
- **By winning**: finish the game for a full round.
- **In steps**: each score reached unlocks a bigger share.
- **Your own rules**: the game gives tokens out through "give tokens" rules made in the maker.

On top of that there can be a bonus for the first round each day, a bonus for people who own an item, or earning for item owners only. The creator also picks how many days the pool should last and [coin.ts](shared/coin.ts) derives the rest: a daily limit for everyone, a twentieth of that per player, and a fifth of that per round. Creators do not earn from their own game.

**Thanking players.** A creator can hand out tokens they hold to the top ten, to everyone who played this week or to everyone ever. The tokens go into the pool with names on them, and each player claims their part.

**Checked scores.** The browser never sends a score. It gets a random seed from the server, records what the player pressed, and the server plays the same round again ([replay.ts](shared/maker/replay.ts)). That proves the moves produce the score. It does not prove a person made them, which is why the daily limits exist. A game's rules lock when its token launches.

**Claims.** Each pool has its own key, made from `REWARD_SECRET`. A claim is signed by the player first, checked byte for byte, recorded, then signed for the pool. A failed payout is only released once Solana can no longer accept it. Players pay the network fee, and about 0.002 SOL the first time to open a token account.

Tokens run on Devnet only and the server refuses to use a mainnet connection. Before real money: an independent security review, a pool held by an on-chain program instead of a server key, stronger protection against people running many accounts, and legal advice on launching tokens and paying players.

To try it, get free test SOL from the [Solana faucet](https://faucet.solana.com) for the address in Profile → Receive. A launch with 10% for players costs about 0.04 SOL.

| Setting | Meaning |
|---|---|
| `REWARD_SECRET` | At least 32 random characters. Opens every player pool, so back it up: losing it locks all pools for good. Created in `data/reward-secret` during development, required in production. |
| `PUBLIC_ORIGIN` | The site's HTTPS address. Written into every token for good. Fly.io addresses are detected. |
| `SOLANA_RPC_URL` | Optional Devnet RPC. The public one is heavily rate limited. |
| `TELEGRAM_APP` | Optional. `BOT/APP` of a Telegram mini app that points to `/tg`. |
| `X_PLAYER_CARD` | Optional. `on` adds player card tags for X. See above. |

## Start locally

Use Node.js 24+ and npm. In the [Privy dashboard](https://dashboard.privy.io), enable email login and Solana embedded wallets for the app configured in `shared/privy.ts`. Allow your development origin and your HTTPS deployment origin. The browser uses only the public App ID. Keep app secrets and private keys out of the client.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. For phones, use an allowed HTTPS origin. The install script installs the SDK and Solana dependencies in client/privy. If npm was offline, run `npm run install:privy` and restart the dev server. Development stays locked until the SDK is available.

## Posts and published games

Reading never asks for a signature. The first time you like, post, publish or earn, Privy asks for one free signature that covers the rest of that login. The server verifies the Privy access token and a Solana message signature bound to the app, user, session and address. The proof is kept in the browser until logout and is useless without the live session. To skip it, enable **Return user data in an identity token** under Privy → User management → Authentication → Advanced and sign in again. Signed-in users can see wallet addresses. Posts and comments are plain text up to 280 characters. Shared post links require login. Shared games do not.

The games API is public to read. Publishing, liking, commenting and reporting need a verified wallet. Creators are shown by a shortened address. A game reported by five people leaves the feeds but stays available by link and on its creator's profile.

For local development, leave both Supabase variables blank to use the SQLite file in data/posts.sqlite. Local posts and games stay on that server. Switching to Supabase starts a separate feed.

For a shared database, use a Supabase project with the Data API enabled.

1. In Supabase SQL Editor run [posts.sql](docs/posts.sql), [creations.sql](docs/creations.sql), then [coins.sql](docs/coins.sql). They create private tables and service-role-only functions. If you ran an older coins.sql, run the new one again: it adds what is missing and keeps everything else.
2. Add SUPABASE_URL and SUPABASE_SECRET_KEY to the project root .env, or to your deployment's server secrets. Use the https://PROJECT_REF.supabase.co URL and an sb_secret_ key from Settings → API Keys. Keep secrets out of chat, git and client variables.
3. Restart the server. Production disables posts, published games and tokens until both variables are configured. Tokens also need `REWARD_SECRET`. Built-in games and the maker still work.
4. Check with two Privy accounts. Publish a game and a post as one, open the copied links as the other, then like them. Refresh the author's Profile to confirm the count. The other profile should have no authored copy.

## Verify

- `npm test` runs unit tests, including the preserved arcade modules.
- `npm run test:browser` walks through the site as a newcomer and as a player, on desktop and phone layouts: the front page, playing and building without an account, sending SOL, publishing, sharing, a strict third-party frame, fourteen games, then launching a token, connecting an outside wallet, selling and giving away an item, earning, claiming, trading and thanking players. The app, the server and the Privy SDK are the real ones. Privy's servers and Solana are stand-ins. It needs a Chromium browser.
- `npm run build` checks the real SDK integration and builds the site. Run `npm run test:hosting` to check that build with its production headers.
- Before deploying, check sign-up, login, session restoration and logout with Privy. In Profile, scan the receive QR with another Devnet wallet and compare the address. Send test SOL in both directions, check cancellation, then verify confirmed transfers in Solana Explorer.

The server serves static assets, a health check, a page for every game, token details at `/t/ID`, item details at `/n/ID/NUMBER`, and the posts, games, tokens and items APIs. No legacy guest, rewards or treasury routes are mounted. [Previous arcade notes](docs/legacy-arcade.md) describe the inactive version only.

Maker stickers are [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft, used under the [MIT License](client/public/fluent-emoji-LICENSE.txt).

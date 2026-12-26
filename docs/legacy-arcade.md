# BlockTok

BlockTok is a social gaming app for mobile and desktop browsers. Play five original games and community remixes, follow players, discuss games, challenge friends and enter the Weekly Cup. No account or wallet is needed to play. An optional player account carries your progress and **testnet-only** reward tickets between devices.

## Run it

Use Node.js 24+ and npm. From this directory:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Node runs both Vite and the API. To serve an optimized build instead, stop the development process, run `npm run build`, then `npm start`. `HOST`, `PORT` and `DATA_DIR` can be overridden.

## BlockTok 2.0

### Play and discover

- Start any original from the Home shortcut row. In Settings, enable **Play on swipe** to start or resume the next game automatically after scrolling. The default keeps the game cover visible.
- **For you** combines local bookmarks and play history with likes, recent server round durations and completions, mutual friends’ activity and quick skips in this tab. The duration estimate includes pauses. Repost an original or a listed remix from Share to show it to followers. Unlisting a remix hides its reposts.
- Finish an official round each UTC day to extend a streak. Profile shows milestones. Use **Profile → Club** to change the public banner, frame or optional two-letter country code. Regional boards use self-reported codes.
- **Install BlockTok** appears in Settings. The production build registers a service worker on HTTPS or localhost. After the first successful cache fill, the five originals work offline for guest practice. Offline play cannot verify scores or update a signed-in account. Only bundled assets and the app shell are cached. Close all installed windows and tabs for an updated worker to take over. Use separate origins for development and the installed build.

### Friends and competition

- Mutual followers are friends. The bell opens **Inbox** with reactions, follows, duel results and private chat. Friends can see your online status and active game. **Friends → Hide my activity** stops sharing from this browser. Presence expires after 75 seconds. Chat shows the latest 50 messages and polls while open. Messages are stored on this server. Unfollowing disables chat access without deleting its history.
- In **Duels**, search for a ranked opponent. The nearest waiting monthly rating gets the other seat. Both players have five minutes to finish. A win adds three points, a draw adds one and a defeat subtracts one. Each ten points advances a tier through Grandmaster. Incomplete matches award no points. The participants can play in either order.
- Live duel scores are provisional and update every few seconds. Only verified finishes count. Invite holders can watch the scores and replay a completed duel’s score progression at 4×. **Friend score ghost** shows the highest recorded solo score among mutual friends at the corresponding second of your own solo run. These comparisons use score samples from new runs. No raw input tapes are stored.
- Create a squad in Club and share its code privately. Up to eight members earn one point per distinct original they score in per week after joining. The leaderboard counts current members and resets Monday UTC.
- Club grants cosmetic stars for scoring on a given UTC day and reaching monthly milestones. Collect before the relevant period ends. Spend stars on frames for yourself or mutual friends. Stars have no cash, wallet or tournament value.
- Creator Studio supports mouse drag painting and 40 undo steps during an editing session. Publishing creates a separate version. See your 20 most played creations and their unique verified player counts under **Inbox → Studio**.

### Accounts and moderation

Password accounts can generate a one-time recovery code in Profile by confirming the current password. Store the code privately. Generating another code replaces it. Resetting a password from the sign-in panel consumes the code and ends all sessions. There is no fallback if both password and code are lost.

Signed-in users can flag another person’s public comment. To enable **Inbox → Reports**, set `BLOCKTOK_ADMIN_ID` to the trusted moderator’s existing internal player ID from the deployment database. Verify the account owner first. For example, use `SELECT id FROM players WHERE handle = 'your_handle'` on that database. Restart the server after configuring it. The moderator can dismiss reports or remove flagged comments. This queue covers public comments only.

### Optional providers

Configure secrets on the server only. Keep these values out of client bundles, commits and logs.

- For Google, set `PUBLIC_ORIGIN` to the exact HTTPS site origin without a trailing slash, plus `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register the redirect URL `PUBLIC_ORIGIN/api/account/google/callback` with the origin substituted. Localhost HTTP is supported for development. Google creates a separate handle based on an opaque ID. It does not merge an existing account or guest progress. Account recovery for this profile uses Google.
- To enable the AI layout assistant for signed-in creators, set `BLOCKTOK_OPENAI_KEY` and `BLOCKTOK_OPENAI_MODEL` to a server API key and a Responses API model supporting structured outputs. The prompt and template constraints go to OpenAI only when Generate is selected. The server validates returned layouts before replacing the draft. Each IP gets five attempts per hour. Set a provider budget before enabling this paid integration.

Run the test suites below before deployment. Provider tests mock external responses. Validate configured integrations on a staging origin. The database uses SQLite on a single server, with HTTP polling for social features. No external service is provisioned by the build.

### Play on a phone

1. Put the computer and phone on the same trusted network. Stop any server already using port 5173.
2. Run `npm run mobile`. This builds the client and serves the compiled game and API on all local interfaces. Use `npm start -- --lan` if already built.
3. Open the printed LAN URL for your network adapter on the phone, not `127.0.0.1`. Allow Node on private networks if prompted. Stop the server with Ctrl+C when finished.

LAN HTTP is unencrypted. Use it for guest gameplay, not real passwords or wallet signing. For phone sign-in and sharing beyond Wi-Fi, use the [public HTTPS setup](#public-https-on-flyio) and a compatible wallet browser for signing.

### Home and Play

- **Home** opens by default. **For you** mixes original games, public releases and verified personal bests. Sign in and select **Following** for releases and score highlights from players you follow. Tap **Play now** to start a round directly from a post.
- **Play** opens the full-screen, swipeable arcade. Like, comment or share from a cover, pause screen or results screen. Choose **Home** while paused to return to the feed and resume the round later in the same tab.
- A **heart** changes a game's public like count. A **bookmark** saves an original privately for recommendations and **Profile > My games**. These are independent.
- Comments are public, up to 280 characters, and can be removed by their author. Guests appear with a guest label; registered authors link to their `@handle`. Link-only remixes have no public reactions or discussion while unlisted.
- **Discover** searches games and players. **Profile** shows your progress, bookmarks and account controls. **Wallet** shows crystals, reward tickets and the two supported test networks. Navigation is at the bottom on phones and on the left on desktop.

### Accounts and public profiles

- Open **Profile** and choose **Create account**. Your handle is unique and case-insensitive. Store the password in a password manager and generate a recovery code. There is **no email or wallet reset**. Creating an account adopts the current guest's progress, verified runs, tickets, receipts, duels, published games, likes and comments on this server. Existing guest comments and public scores become associated with your profile.
- On a second device, use **Sign in** on the same deployment. This does **not** merge that device's guest games or tickets. **Sign out** ends the current device's session, not your other sessions. Sessions expire after 30 days.
- Verified rounds, XP, crystals, liveries, bests, missions, bookmarks, recent plays, feed preference and follows sync through the server. Reload or refocus the app to pick up changes from another device. Paused runs, unpublished drafts, audio/motion settings and wallet connections do not travel. Account practice runs do not update the server save.
- In **Pilot profile**, edit the name, bio and helmet color. **Public profile** has a shareable `?pilot=handle` link. Other players can see the handle, name, bio, colors, join date, follower/following counts, verified official records and listed games. The profile does not expose your wallet, tickets, login details, private save or link-only games.

### Games and controls

Swipe up or down on a cover, use the wheel, or press **Page Up / Page Down**. The feed loops. A deliberate vertical swipe on a playfield pauses the current run. Return and tap **Resume** while the tab stays open. Dragging the basketball and tapping controls do not change games. **Esc / P** pauses, as does switching tabs. **Main menu** exits the run.

| Game | Goal | Controls |
| --- | --- | --- |
| Nova Rush `#nova` | Survive three 30-second sectors. Follow crystals to build a 5x combo and charge invincibility. | Swipe horizontally or tap either side; A/D or left/right arrows. Tap Boost or press Space. |
| Sky Stack `#stack` | Stack 30 floors in 60 seconds. Overhangs fall away. Three perfect drops restore roof area. | Tap the playfield or press Space to place a block. |
| Reef Pop `#reef` | Score 5,000 in 24 moves and 45 seconds. Groups of six clear every creature of their color. | Tap a connected group of two or more matching creatures, or use the arrow keys and Space. |
| Beat Flux `#beat` | Survive a 50-second track at 120 BPM. A streak of 12 recovers a heart. | Tap the matching pad or press D/F/J/K as the note reaches the line. |
| Hoop Heat `#hoops` | Make 10 of 18 shots in 45 seconds. Lead the moving rim after the first two baskets. | Drag the ball sideways and release, or aim with left/right and shoot with Space. |

Append the hash to the URL to open a game directly. Click the pilot portrait to change your name. Spend crystals earned across the arcade on Nova Rush ship liveries. Nova Rush uses Three.js and WebGL 2 with a Canvas fallback. The other four games use Canvas 2D. Only the active game runs its simulation.

### Discover and play together

- **Feed preferences:** Open the sliders on Home or **For you** in Play. The Play queue recommendations use private bookmarks, your last 20 rounds, related games and games you have not tried. They run locally. Select **Use this feed order** to opt in. The order stays fixed during play and refreshes when the app loads or you choose **Refresh my feed**. **Restore classic order** puts Nova Rush first again.
- **Discover:** Search titles, genres, names and `@handles`, or filter by game genre. **Trending** ranks originals and listed remixes separately by distinct pilots with verified finishes over the last seven days, then total plays. **New** shows recently published community games. Play directly or open **Details** to see scores and remix a game.
- **Pilots:** Browse the directory in Discover or tap an `@handle` on a game, comment or leaderboard. Select **Follow** on the public profile. **Discover > Following** lists games from those pilots, while **Pilots > My follows** lets you find them again. Link-only games are unlisted, not access-controlled: anyone with the code can play.
- **Duels:** Create an invite for any of the five games, or use **Challenge this score** after a verified solo run. Share the link or 10-character code. Opening a link does not take a seat; **Join and play** does. Two different pilots play the same seed in either order, within 24 hours. Each pilot's first verified score counts. Equal scores draw. **Rematch** gives the same two pilots a new course.
- **Studio:** Choose **Create** to design a flight path, set block speeds, paint a reef, write a beat chart or place moving hoops. A draft stays in this browser. **Playtest** runs it locally. **Publish** shares an immutable playable version and your pilot name in the community gallery. Share its link or code, or choose **Make link only** to unlist it. **Remix in editor** makes a new draft. Published games have separate verified leaderboards, not official progression, tickets or cup entries. The server accepts only bounded layout data, not scripts, uploads or external games.
- On smaller screens the crystal balance opens **Missions**, and the trophy opens the current game's leaderboard. To play together over Wi-Fi, use the same LAN URL on both devices. A link beginning with `127.0.0.1` works only on that computer; friends can enter the code instead on the same server.

### Weekly Cup

The Cup rotates through the five games every Monday at **00:00 UTC**. Enter via **Weekly Cup** (the trophy on Home or the crown in Play on mobile). Entry is free. Everyone gets the same course. Finish before the deadline; only your best verified cup score counts. Ties go to the earlier submission. Solo, duel and community runs cannot enter the cup standings.

Cup entries compete for **prizes instead of ordinary tickets**. The top three pilots scoring at least 1,500 receive one prize ticket each. The maximum pool is six standard reward units, split across networks according to each winner's choice, not two separate pools.

| Place | Multiplier | Base Sepolia | Solana Devnet |
| --- | --- | --- | --- |
| 1st | 3x | 0.0003 ETH | 0.03 SOL |
| 2nd | 2x | 0.0002 ETH | 0.02 SOL |
| 3rd | 1x | 0.0001 ETH | 0.01 SOL |

The server finalizes closed weeks on the next cup or rewards request, even after downtime. Check **Last results**, then open **Rewards** on the winning account or original guest browser. Prize tickets redeem before regular tickets and use the same daily limit and signature checks. No automatic transfers, deposits or entry fees. Unfunded treasuries cannot pay out.

## Testnet rewards

A server-verified score of **1,500+** in a solo run or duel in any of the five games earns one ticket, even before connecting a wallet. Redeem a ticket on **one** network. The daily limit applies across all five games. The native test coins have no monetary value and are separate from the in-game crystals.

| Network | Reward | Browser wallet | Funding |
| --- | --- | --- | --- |
| Base Sepolia (EVM, chain 84532) | 0.0001 test ETH | Injected EIP-1193 wallet such as MetaMask or Coinbase Wallet | [Base faucet directory](https://docs.base.org/get-started/get-funds) |
| Solana Devnet | 0.01 devnet SOL | Phantom or Solflare | [Solana faucet](https://faucet.solana.com/) on Devnet |

**No signing keys ship with the game.** Tickets accrue while a network is unconfigured. To enable real testnet transfers:

1. Stop the server. Run `npm run treasury:init` once. It creates two fresh, disposable test wallets in a new git-ignored `.env` and prints only the two public funding addresses. It refuses to overwrite `.env`. Keep that file private and outside all static hosting.
2. Fund the printed addresses with the correct **testnet** coins, including transaction fees. Do not deposit mainnet funds or reuse a personal wallet. You can enable just one network instead by configuring only its server key as described in `.env.example` (`NOVA_BASE_KEY`: hex; `NOVA_SOLANA_KEY`: base58-encoded 64-byte secret key). Never put keys in `VITE_*`.
3. Restart the Node server. A configured key enables a claim attempt; the server checks network identity, gas and balance at claim time. Optional `BASE_SEPOLIA_RPC` and `SOLANA_DEVNET_RPC` override the public RPC endpoints, not the allowed networks.
4. Finish a qualifying run, open **Wallet** or **Rewards**, connect the receiving wallet, then select **Claim**. Sign the five-minute message. No spending permission is requested. Inspect the returned transaction in the linked explorer; select the corresponding test network in your wallet to see the balance.

The API allows one redemption per pilot and per receiving wallet per UTC day, capped at 50 standard reward units per network per day. A 3x prize counts as three units. Confirmed failed transactions release the ticket. If a broadcast times out, the stored transaction ID stays pending rather than risking a double payment. Reopen Rewards to refresh the receipt. If it remains pending, inspect that hash on the network before any manual reconciliation.

## Data and deployment

- `POST /api/start` binds a game ID, server seed and optional `duel`, `remix` or `cup` to a run. `POST /api/finish` loads the stored rules, replays the input tape, checks elapsed time and computes the score. Local balances and client-reported scores never issue tickets. Unfinished runs expire after 30 minutes, including time spent paused.
- `GET /api/cup` shows the active and last settled contests. `GET /api/duels` lists your recent invites. `GET /api/remixes` lists recent published games. Use `POST /api/duels` or `POST /api/remixes` to create, and append `/:code` to the GET paths to inspect a shared item. The wallet signature endpoint `/api/challenge` is separate from duels.
- `GET /api/leaderboard?game=reef` returns the top ten personal bests for Reef Pop. The game IDs are the URL hashes without `#`. Existing Nova Rush runs, claims and personal bests are retained. Requests that omit a game default to Nova Rush.
- `GET /api/account` returns the current private account or `null`. `GET /api/players/:handle` returns a public profile. `GET /api/discover` supports `q`, `game`, `creator`, `page` and `feed=trending|new|following`.
- `GET /api/feed` returns original games, public releases and reaction totals. Use `scope=following` when signed in, and `page` for additional releases. Original game and score cards appear on the first page.
- For an original ID or listed remix code, `POST /api/games/:target/like` sets `{ "liked": true }` or `false`. `GET /api/games/:target/comments` accepts `before` for older messages. POST a `body` and guest `name` to the same path to comment, or POST `{}` to `.../comments/:id/delete` to remove your own comment.
- Guest progress stays in local storage. A random HTTP-only cookie owns guest records on the server; clearing it loses access to unclaimed guest tickets, invites and creator controls. Register first if you want to keep them. The one-time private progress import cannot create public scores or tickets.
- The server stores accounts, social data, runs, published layouts, duels, cups and claims in `data/nova.sqlite` by default. Passwords use salted scrypt hashes; the server stores session digests, not the raw session cookies. Keep the database and backups private. Host the Node service, not just `dist/`. Use one process with one durable disk; separate SQLite volumes do not replicate scores or coordinate payouts.
- **Not mainnet-ready.** Both signers reject other networks. Replaying inputs prevents fabricated scores, not automated play or multiple identities. Before real-value rewards, design account recovery, anti-bot and abuse controls, audited custody with protected signing keys, a durable payout queue with independent reconciliation, financial limits and an appropriate legal review. Do not repoint this faucet at mainnet.

### Public HTTPS on Fly.io

The included `Dockerfile` and `fly.toml` target **one** shared-CPU Machine with 512 MB RAM in Singapore (`sin`), a 1 GB `blocktok_data` volume mounted at `/data`, and managed TLS with HTTP-to-HTTPS redirects. For an existing deployment, keep the original volume name in `mounts.source`. The Machine can stop when idle and start on demand, so the first visit may take longer. This is a single-instance pilot, not a highly available cluster. Review [Fly.io pricing](https://fly.io/pricing/) first: builds, compute, storage and traffic can incur charges even without real payouts.

Use the [Fly CLI](https://docs.fly.io/launch/install-flyctl/) from the project root. Replace `your-blocktok-app` with an available app name. The first two commands sign in and check the configuration; the next two create a public service and deploy it.

```sh
flyctl auth login
flyctl config validate --strict --app your-blocktok-app
flyctl apps create your-blocktok-app
flyctl deploy --app your-blocktok-app --remote-only --ha=false
flyctl status --app your-blocktok-app
```

- The remote build uses only the application source, public assets, package manifests and build configuration. `.dockerignore` excludes local SQLite data, `.env` files, screenshots, tests and installed dependencies. No Git remote is required. The public service starts with a **new database** at `/data/arcade/nova.sqlite`, not a copy of your local accounts or scores.
- Check `https://your-blocktok-app.fly.dev/healthz` for `{"ok":true}`. Open `https://your-blocktok-app.fly.dev` in two browsers and verify sign-in, a shared profile and a published game. Later releases use the same deploy command and volume. Back up SQLite with a consistent snapshot before migrations and test restoration.
- On Fly, the server accepts HTTPS forwarded by Fly Proxy and uses `Fly-Client-IP` for rate limits. Do not simulate Fly's environment variables on a public direct HTTP listener. Guest and login cookies are `Secure` behind HTTPS. The internal health check is separate from player requests.
- Both treasuries default to **offline**. If enabled later, set only dedicated testnet keys as private runtime secrets in the hosting dashboard. Do not put credentials in the image, build arguments, client environment, public repository or chat.

## Verification

```sh
npm test
npm run build
npm run test:browser
npm run test:hosting
```

The Node tests cover accounts, guest adoption, public profile privacy, following, discovery ranking, replays, leaderboard isolation, legacy data, publication, duels, weekly settlement and testnet payout rules. The browser test uses installed Chrome (`CHROME_CHANNEL=msedge` also works), an in-memory database and temporary wallet providers. It exercises keyboard and emulated touch input, pause/resume, recommendations, the five editors, invitation links, two-player results and claims. Append `-- --shots` to the browser command for screenshots in `.preview/`.

`test:hosting` also needs Node 24.4+ and OpenSSL on `PATH`. It runs the compiled site and production API behind a loopback HTTPS proxy with an ephemeral certificate, restarts the server on a temporary database, and checks secure sign-in, mobile sync, profile sharing, Home and Following, likes, comments, Wallet and launching a remix. It does not deploy a cloud service. No test broadcasts transactions.

## Art and open-source resources

The scenes, ships, shaders, creatures, logos and Web Audio loops are original to this project. Rebuild the orbital sky with `python art/orbit.py` (NumPy and Pillow), the ship sprites with `node art/sprites.mjs`, and the other four games' backgrounds and sprites with `node art/arcade.mjs` (installed Chrome). These tools are not needed to play.

The production build includes third-party notices for Three.js, React, Lucide and the other browser dependencies, plus the SIL Open Font Licenses for Space Grotesk, Exo 2, Bungee, Lilita One and Anton. The server uses Express, Node SQLite, ethers and Solana web3.js. All runtime visuals and fonts are served locally.

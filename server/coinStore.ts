import type { DatabaseSync } from 'node:sqlite'

export type Row = Record<string, unknown>
export type Action = 'draft' | 'launching' | 'live' | 'list' | 'one' | 'of' | 'wallet' | 'start' | 'run' | 'award' | 'active' | 'claim' | 'sent' | 'settle' | 'sample' | 'prices' | 'board' | 'crowd' | 'drop'
  | 'items' | 'item' | 'add' | 'selling' | 'open' | 'opened' | 'reserve' | 'named' | 'minted' | 'mint' | 'assets' | 'best' | 'stocked' | 'welcome' | 'bind'
export interface Ask { action: Action; actor: string; id: string; args: Row }
export type CoinStore = (ask: Ask) => Promise<Row[]>
export const COINS = 12

// Amounts are whole units and stay below 2^53, so plain numbers are exact.
export function localCoins(db: DatabaseSync): CoinStore {
  const grow = (table: string, columns: Record<string, string>) => { const have = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name); if (have.length) for (const [name, kind] of Object.entries(columns)) if (!have.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${kind}`) }
  grow('coins', { payee: 'TEXT', plan: 'TEXT', dropped: 'INTEGER NOT NULL DEFAULT 0' })
  grow('coin_runs', { gear: 'TEXT' })
  db.exec(`
    CREATE TABLE IF NOT EXISTS coins(id TEXT PRIMARY KEY, game INTEGER NOT NULL UNIQUE, creator TEXT NOT NULL, mint TEXT NOT NULL UNIQUE, name TEXT NOT NULL, symbol TEXT NOT NULL, art TEXT NOT NULL, tint TEXT NOT NULL,
      days INTEGER NOT NULL, goal INTEGER NOT NULL, live INTEGER NOT NULL DEFAULT 0, signature TEXT, cap REAL NOT NULL DEFAULT 0, launched TEXT, payee TEXT, plan TEXT, dropped INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS coins_creator ON coins(creator);
    CREATE TABLE IF NOT EXISTS coin_prices(coin TEXT NOT NULL, at INTEGER NOT NULL, price REAL NOT NULL, PRIMARY KEY(coin, at));
    CREATE TABLE IF NOT EXISTS coin_runs(id TEXT PRIMARY KEY, coin TEXT NOT NULL, actor TEXT NOT NULL, seed INTEGER NOT NULL, started INTEGER NOT NULL, day TEXT, score INTEGER, earned INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, gear TEXT);
    CREATE INDEX IF NOT EXISTS runs_day ON coin_runs(coin, day);
    CREATE INDEX IF NOT EXISTS runs_actor ON coin_runs(actor, coin);
    CREATE TABLE IF NOT EXISTS coin_claims(id TEXT PRIMARY KEY, coin TEXT NOT NULL, actor TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), state TEXT NOT NULL, signature TEXT, last INTEGER, created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS claims_actor ON coin_claims(coin, actor);
    CREATE UNIQUE INDEX IF NOT EXISTS claims_active ON coin_claims(coin, actor) WHERE state IN ('open', 'sent');
    CREATE TABLE IF NOT EXISTS shops(game INTEGER PRIMARY KEY, live INTEGER NOT NULL DEFAULT 0, address TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, game INTEGER NOT NULL, creator TEXT NOT NULL, payee TEXT NOT NULL, name TEXT NOT NULL, about TEXT NOT NULL, art TEXT NOT NULL, tint TEXT NOT NULL, price INTEGER NOT NULL, supply INTEGER NOT NULL, perk TEXT NOT NULL, need INTEGER NOT NULL DEFAULT 0, selling INTEGER NOT NULL DEFAULT 1, created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS items_game ON items(game);
    CREATE TABLE IF NOT EXISTS item_mints(id TEXT PRIMARY KEY, item TEXT NOT NULL, serial INTEGER NOT NULL, actor TEXT NOT NULL, address TEXT NOT NULL, state TEXT NOT NULL, signature TEXT, last INTEGER, at INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS mints_serial ON item_mints(item, serial) WHERE state <> 'void';
    CREATE INDEX IF NOT EXISTS mints_address ON item_mints(address);
    CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, actor TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS welcomes(actor TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS items_keep BEFORE DELETE ON creations WHEN EXISTS(SELECT 1 FROM item_mints m JOIN items i ON i.id = m.item WHERE i.game = OLD.id AND m.state IN ('sent', 'done')) BEGIN SELECT RAISE(ABORT, 'has sold items'); END;
    CREATE TRIGGER IF NOT EXISTS items_tidy AFTER DELETE ON creations BEGIN DELETE FROM items WHERE game = OLD.id; DELETE FROM shops WHERE game = OLD.id; END;
    -- Scores only stay comparable, and players only stay paid, while the game behind a token stays put.
    CREATE TRIGGER IF NOT EXISTS coins_keep BEFORE DELETE ON creations WHEN EXISTS(SELECT 1 FROM coins WHERE game = OLD.id AND live) BEGIN SELECT RAISE(ABORT, 'has a token'); END;
    CREATE TRIGGER IF NOT EXISTS coins_lock BEFORE UPDATE OF doc ON creations WHEN EXISTS(SELECT 1 FROM coins WHERE game = OLD.id AND live) BEGIN SELECT RAISE(ABORT, 'has a token'); END;
    CREATE TRIGGER IF NOT EXISTS coins_tidy AFTER DELETE ON creations BEGIN DELETE FROM coins WHERE game = OLD.id; END;
  `)
  const sum = (what: string, where: string) => `(SELECT coalesce(sum(${what}), 0) FROM ${where})`
  const cards = `SELECT c.*, g.title, c.creator = $actor AS mine, ${sum('earned', 'coin_runs WHERE coin = c.id')} AS owed, ${sum('amount', `coin_claims WHERE coin = c.id AND state = 'paid'`)} AS paid,
    ${sum('earned', 'coin_runs WHERE coin = c.id AND actor = $actor')} AS earned, ${sum('amount', `coin_claims WHERE coin = c.id AND actor = $actor AND state = 'paid'`)} AS claimed,
    ${sum('amount', `coin_claims WHERE coin = c.id AND actor = $actor AND state = 'sent'`)} AS moving FROM coins c JOIN creations g ON g.id = c.game`
  const goods = `SELECT i.*, g.title, i.creator = $actor AS mine, (SELECT count(*) FROM item_mints WHERE item = i.id AND state IN ('sent', 'done')) AS sold FROM items i JOIN creations g ON g.id = i.game`
  const shown = `c.live AND (SELECT count(*) FROM game_reports WHERE target = CAST(c.game AS TEXT)) < 5`
  const one = (id: string, actor: string) => db.prepare(`${cards} WHERE c.id = $id`).all({ id, actor })
  const num = (text: string, values: Record<string, string | number | null>) => Number(Object.values(db.prepare(text).get(values)!)[0])
  const atomic = (run: () => Row[]) => { db.exec('BEGIN IMMEDIATE'); try { const rows = run(); db.exec('COMMIT'); return rows } catch (e) { db.exec('ROLLBACK'); throw e } }

  return async ({ action, actor, id, args }) => {
    const a = args as Record<string, string & number>
    switch (action) {
      // One token per game. Changing your mind before launch keeps the same mint address.
      case 'draft': return atomic(() => {
        if (!db.prepare('SELECT 1 FROM creations WHERE id = ? AND author = ?').get(a.game, actor) || db.prepare('SELECT 1 FROM coins WHERE game = ? AND live').get(a.game)) return []
        db.prepare(`INSERT INTO coins(id, game, creator, payee, mint, name, symbol, art, tint, days, goal, plan) VALUES ($id, $game, $actor, $payee, $mint, $name, $symbol, $art, $tint, $days, $goal, $plan)
          ON CONFLICT(game) DO UPDATE SET payee = $payee, name = $name, symbol = $symbol, art = $art, tint = $tint, days = $days, goal = $goal, plan = $plan`).run({ id, actor, payee: a.payee, game: a.game, mint: a.mint, name: a.name, symbol: a.symbol, art: a.art, tint: a.tint, days: a.days, goal: a.goal, plan: a.plan })
        return db.prepare('SELECT * FROM coins WHERE game = ?').all(a.game)
      })
      case 'launching': db.prepare('UPDATE coins SET signature = ? WHERE id = ? AND creator = ? AND NOT live').run(a.signature, id, actor); return []
      case 'live': db.prepare('UPDATE coins SET live = 1, launched = ? WHERE id = ? AND NOT live').run(new Date().toISOString(), id); return one(id, actor)
      case 'list': return db.prepare(`${cards} WHERE ${shown} AND ($find = '' OR instr(lower(c.name || ' ' || c.symbol || ' ' || g.title), $find) > 0)
        ORDER BY ${a.sort === 'top' ? 'c.cap DESC, ' : ''}c.launched DESC LIMIT ${COINS + 1} OFFSET $offset`).all({ actor, find: String(a.find ?? '').toLowerCase(), offset: a.page * COINS })
      case 'one': return one(id, actor)
      case 'of': return db.prepare('SELECT id, game, name, symbol, art, tint FROM coins WHERE live AND game IN (SELECT value FROM json_each(?))').all(JSON.stringify(args.games))
      case 'wallet': return db.prepare(`${cards} WHERE c.creator = $actor OR c.id IN (SELECT coin FROM coin_runs WHERE actor = $actor AND earned > 0) ORDER BY c.launched DESC LIMIT 100`).all({ actor })

      case 'start': return atomic(() => {
        const coin = db.prepare('SELECT * FROM coins WHERE game = ? AND live').get(a.game)
        if (!coin) return []
        db.prepare('DELETE FROM coin_runs WHERE actor = ? AND NOT done').run(actor)
        db.prepare('INSERT INTO coin_runs(id, coin, actor, seed, started, gear) VALUES (?, ?, ?, ?, ?, ?)').run(id, coin.id, actor, a.seed, a.now, a.gear ?? null)
        return [{ ...coin, today: num('SELECT coalesce(sum(earned), 0) FROM coin_runs WHERE coin = $coin AND actor = $actor AND day = $day', { coin: String(coin.id), actor, day: a.day }) }]
      })
      case 'run': return db.prepare(`SELECT r.*, g.doc, c.days, c.goal, c.creator, c.plan, c.dropped, ${sum('earned', 'coin_runs t WHERE t.coin = c.id AND t.actor = $actor AND t.day = $day')} AS today, ${sum('amount', `coin_claims WHERE coin = c.id AND state = 'paid'`)} AS paid
        FROM coin_runs r JOIN coins c ON c.id = r.coin JOIN creations g ON g.id = c.game WHERE r.id = $id AND r.actor = $actor`).all({ id, actor, day: a.day })
      // The caps and the pool's promises are checked in the same step that adds to them.
      case 'award': return atomic(() => {
        const run = db.prepare('SELECT coin FROM coin_runs WHERE id = ? AND actor = ? AND NOT done').get(id, actor)
        if (!run) return []
        const coin = String(run.coin), day = a.day
        const mine = num('SELECT coalesce(sum(earned), 0) FROM coin_runs WHERE coin = $coin AND actor = $actor AND day = $day', { coin, actor, day }), all = num('SELECT coalesce(sum(earned), 0) FROM coin_runs WHERE coin = $coin AND day = $day', { coin, day })
        // `held` is everything the pool ever received: what it holds plus what it has paid.
        const promised = num('SELECT coalesce(sum(earned), 0) FROM coin_runs WHERE coin = $coin', { coin })
        const earned = Math.max(0, Math.min(a.want, a.player - mine, a.limit - all, a.held - promised))
        db.prepare('UPDATE coin_runs SET done = 1, score = ?, earned = ?, day = ? WHERE id = ?').run(a.score, earned, day, id)
        return [{ earned, today: mine + earned, spent: all + earned, left: a.held - promised - earned }]
      })

      case 'active': return db.prepare(`SELECT * FROM coin_claims WHERE coin = $id AND actor = $actor AND CASE WHEN $claim = '' THEN state = 'sent' ELSE id = $claim END`).all({ id, actor, claim: a.claim ?? '' })
      case 'claim': return atomic(() => {
        // Nothing left the server for an open claim, so a newer one can replace it.
        db.prepare(`UPDATE coin_claims SET state = 'void' WHERE coin = ? AND actor = ? AND state = 'open'`).run(id, actor)
        if (db.prepare(`SELECT 1 FROM coin_claims WHERE coin = ? AND actor = ? AND state = 'sent'`).get(id, actor)) return []
        const amount = num('SELECT coalesce(sum(earned), 0) FROM coin_runs WHERE coin = $id AND actor = $actor', { id, actor }) - num(`SELECT coalesce(sum(amount), 0) FROM coin_claims WHERE coin = $id AND actor = $actor AND state = 'paid'`, { id, actor })
        if (amount < a.least) return []
        db.prepare(`INSERT INTO coin_claims(id, coin, actor, amount, state, created) VALUES (?, ?, ?, ?, 'open', ?)`).run(a.claim, id, actor, amount, new Date().toISOString())
        return [{ id: a.claim, amount }]
      })
      case 'sent': return db.prepare(`UPDATE coin_claims SET state = 'sent', signature = ?, last = ? WHERE id = ? AND actor = ? AND state = 'open'`).run(a.signature, a.last, id, actor).changes ? [{ id }] : []
      case 'settle': return db.prepare(`UPDATE coin_claims SET state = ? WHERE id = ? AND state = ?`).run(a.state, id, a.from).changes ? [{ id }] : []

      case 'sample': return atomic(() => {
        db.prepare('UPDATE coins SET cap = ? WHERE id = ?').run(a.cap, id)
        const last = db.prepare('SELECT at, price FROM coin_prices WHERE coin = ? ORDER BY at DESC LIMIT 1').get(id)
        if (!last || Number(last.price) !== a.price) db.prepare('INSERT OR REPLACE INTO coin_prices VALUES (?, ?, ?)').run(id, a.now, a.price)
        return []
      })
      case 'prices': return db.prepare('SELECT at, price FROM (SELECT at, price FROM coin_prices WHERE coin = ? ORDER BY at DESC LIMIT 240) ORDER BY at').all(id)
      case 'board': return db.prepare('SELECT actor, max(score) AS score, sum(earned) AS earned, actor = $actor AS mine FROM coin_runs WHERE coin = $id AND done AND score IS NOT NULL GROUP BY actor ORDER BY score DESC, earned DESC LIMIT 10').all({ id, actor })

      // Who a creator can thank. A drop is written down as finished rounds without a score, so claims and promises already include it.
      case 'crowd': return db.prepare(`SELECT actor, max(score) AS score FROM coin_runs WHERE coin = $id AND done AND score IS NOT NULL AND started >= $since GROUP BY actor ORDER BY score DESC, actor LIMIT $most`).all({ id, since: a.since, most: a.most })
      case 'drop': return atomic(() => {
        if (db.prepare('SELECT 1 FROM coin_runs WHERE id = ?').get(`${a.key}:0`)) return []
        const put = db.prepare('INSERT INTO coin_runs(id, coin, actor, seed, started, earned, done) VALUES (?, ?, ?, 0, ?, ?, 1)'), list = args.list as [string, number][]
        list.forEach(([who, amount], i) => put.run(`${a.key}:${i}`, id, who, a.now, amount))
        db.prepare('UPDATE coins SET dropped = dropped + ? WHERE id = ?').run(list.reduce((n, [, amount]) => n + amount, 0), id)
        return [{ id }]
      })

      case 'items': return db.prepare(`${goods} WHERE i.game = $game AND (i.selling OR i.creator = $actor) ORDER BY i.created DESC LIMIT 60`).all({ actor, game: a.game })
      case 'item': return db.prepare(`${goods} WHERE i.id = $id`).all({ actor, id })
      case 'add': return atomic(() => {
        if (!db.prepare('SELECT 1 FROM creations WHERE id = ? AND author = ?').get(a.game, actor) || num('SELECT count(*) FROM items WHERE game = $game', { game: a.game }) >= 30) return []
        db.prepare('INSERT INTO items(id, game, creator, payee, name, about, art, tint, price, supply, perk, need, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, a.game, actor, a.payee, a.name, a.about, a.art, a.tint, a.price, a.supply, a.perk, a.need, new Date().toISOString())
        return db.prepare(`${goods} WHERE i.id = $id`).all({ actor, id })
      })
      case 'selling': return db.prepare('UPDATE items SET selling = ? WHERE id = ? AND creator = ?').run(a.on, id, actor).changes ? [{ id }] : []
      case 'open': return db.prepare('SELECT * FROM shops WHERE game = ?').all(a.game)
      case 'opened': db.prepare('INSERT INTO shops(game, live, address) VALUES (?, 1, ?) ON CONFLICT(game) DO UPDATE SET live = 1').run(a.game, a.address); return []
      // Takes the lowest free number. One that was never paid for becomes free again once its transaction can no longer happen.
      case 'reserve': return atomic(() => {
        const item = db.prepare('SELECT * FROM items WHERE id = ? AND selling').get(id)
        if (!item) return []
        db.prepare(`UPDATE item_mints SET state = 'void' WHERE item = ? AND state = 'open' AND (at < ? OR actor = ?)`).run(id, a.now - 180_000, actor)
        // Free and unlocked items are one per player. Bought ones are not limited.
        if ((!item.price || item.need) && num(`SELECT count(*) FROM item_mints WHERE item = $id AND actor = $actor AND state <> 'void'`, { id, actor })) return [{ full: 'mine' }]
        const taken = new Set(db.prepare(`SELECT serial FROM item_mints WHERE item = ? AND state <> 'void'`).all(id).map(m => Number(m.serial)))
        let serial = 1
        while (taken.has(serial)) serial++
        if (serial > Number(item.supply)) return [{ full: 'all' }]
        db.prepare(`INSERT INTO item_mints(id, item, serial, actor, address, state, at) VALUES (?, ?, ?, ?, '', 'open', ?)`).run(a.mint, id, serial, actor, a.now)
        return [{ id: a.mint, serial }]
      })
      case 'named': return db.prepare(`UPDATE item_mints SET state = 'sent', signature = ?, last = ?, address = ? WHERE id = ? AND actor = ? AND state = 'open'`).run(a.signature, a.last, a.address, id, actor).changes ? [{ id }] : []
      case 'minted': return db.prepare('UPDATE item_mints SET state = ? WHERE id = ? AND state = ?').run(a.state, id, a.from).changes ? [{ id }] : []
      case 'mint': return db.prepare('SELECT * FROM item_mints WHERE id = ? AND actor = ?').all(id, actor)
      case 'assets': return db.prepare(`SELECT m.address, m.serial, i.*, g.title FROM item_mints m JOIN items i ON i.id = m.item JOIN creations g ON g.id = i.game WHERE m.address IN (SELECT value FROM json_each(?)) AND m.state IN ('sent', 'done')`).all(JSON.stringify(args.list))
      case 'best': return db.prepare('SELECT max(score) AS score FROM coin_runs WHERE coin = ? AND actor = ? AND done').all(id, actor)
      case 'stocked': return db.prepare(`SELECT s.game, (SELECT count(*) FROM items WHERE game = s.game AND selling) AS items, (SELECT count(*) FROM item_mints m JOIN items i ON i.id = m.item WHERE i.game = s.game AND m.state IN ('sent', 'done')) AS sold
        FROM shops s WHERE s.live AND s.game IN (SELECT value FROM json_each(?))`).all(JSON.stringify(args.games))
      case 'bind': db.prepare('INSERT OR IGNORE INTO people(id, actor) VALUES (?, ?)').run(id, actor); return db.prepare('SELECT actor FROM people WHERE id = ?').all(id)
      case 'welcome': if (id === 'undo') { db.prepare('DELETE FROM welcomes WHERE actor = ?').run(actor); return [] } return db.prepare('INSERT OR IGNORE INTO welcomes(actor, at) SELECT ?, ? WHERE (SELECT count(*) FROM welcomes WHERE at > ?) < ?').run(actor, a.now, a.now - 86_400_000, a.most).changes ? [{ actor }] : []
    }
  }
}

export function supabaseCoins(url: string, key: string): CoinStore {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || !key.startsWith('sb_secret_')) throw Error('Check Supabase URL and server secret key')
  return async ask => {
    const res = await fetch(new URL('/rest/v1/rpc/blocktok_coins', url), { method: 'POST', redirect: 'error', headers: { apikey: key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000), body: JSON.stringify(ask) })
    if (!res.ok) throw Error('Database unavailable')
    return (await res.json() as { item: Row }[]).map(row => row.item)
  }
}

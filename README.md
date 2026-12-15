# Gacha Crypt: KUB Chain, USDT and Solana

This folder holds the on-chain half of Gacha Crypt:

- **Smart contracts** for KUB Chain.
- **The game server.** It signs item claims, links Solana wallets, and settles online-market trades.
- **A browser wallet module.**
- **The game itself.**

The game page runs in **demo mode** when it can't reach the server. Once the server is up, it switches to **live mode**: the Chain tab and the online Market send real transactions.

```
web/index.html     the game (Soul Knight-style stage maps, coin shop, packs, online market)
web/chain.js       wallet module: MetaMask / Bitkub NEXT on KUB + Phantom on Solana
contracts/         CryptItems, SolEscrow, CryptShop, SolanaLink, MockUSDT
server/index.js    vouchers, daily mint cap, Solana link, SOL market (reserve → verify → settle)
server/solpay.js   checks a Solana payment is exactly the one asked for
server/attrs.js    checks a weapon's random stats are ones the game can really roll
scripts/           deploy script + item table (matches the game's item keys)
test/              26 tests: contracts, escrow anti-scam cases, payment checker, weapon-stat checks
```

## Update log and going back a version

Every update is listed in `CHANGELOG.md` and in the game under **Menu → Update log**. Each version is a tagged commit in this folder's git history (`v1.8`, `v1.9`, `v1.10`, …), so you can compare versions or undo one. `CHANGELOG.md` has the commands.

## The economy

| Currency | What it buys |
|---|---|
| **Coins** (earned in dungeons, can't be bought) | Card packs and common gear in the Shop. Nothing else. |
| **USDT** (on KUB) | The Season Pass (Golden Hood skin + 10% coins) and the Midnight Hood skin. Cosmetic or convenience only: no packs, no gear. |
| **SOL** (on Solana) | Rare-or-better items from other players on the online market. |

**Dungeon loot is deliberately stingy,** because rare items can be sold for SOL:

- **Fight rooms:** 30% have a chest. It holds coins, with a 15% chance of a Common item.
- **Treasure room** (one per map): Common 82%, Rare 15%, Epic 3%.
- **Boss chest:** Common 55%, Rare 36%, Epic 8%, Mythic 1%.

**Mint cap.** On top of the low odds, the server allows each player at most 3 Rare-or-better mints per day. Only minted items can be traded, so farming can't flood the market. Set the limit with `RARE_MINTS_PER_DAY`.

## Hero: the Red Hood

The player character is your Red Hood sprite. I extracted it from your animation preview and rebuilt it as a sprite sheet at its real pixel size (`web/assets/hero.png` and `hero.json`, with a copy embedded in the game).

| Animation | Frames | Plays when |
|---|---|---|
| `idle` | 24 (with blinks) | Standing still |
| `walk` | 24 | Moving |
| `attack` | 9 | Attacking or using a skill. Sped up to match the weapon's attack speed |
| `dash` | 4 | Dashing, and the dagger's Shadow Step |
| `hit` | 4 | Taking damage |
| `collapse` | 8 | Falling in battle, before the "You fell" screen |
| `vanish` | 7 | Stepping into the boss portal |

The game now draws at 2× resolution, so the hood's art shows pixel-for-pixel.

**Skins recolour the hood:**

- **Red Hood:** the default.
- **Golden Hood:** comes with the Season Pass.
- **Midnight Hood:** the 3 USDT cosmetic, which was called the Crimson Knight skin before.

**Gear shows on the character** and follows every animation frame:

- **Weapon:** held at your side, coloured by rarity or element.
- **Leather Boots:** paint the feet brown.
- **Phoenix Feather:** sits on top of the hood.
- **Guardian Amulet:** shows on the chest.
- **Rings:** a gem at the hand.
- **Lucky Charm:** hangs at the hip.

Cards don't change how the hero looks.

**Replacing the art.** Keep the same layout: one row per animation in the order above, 64×50 pixel frames, and the feet at pixel (28, 49) of each frame. Update `hero.json` with the frame counts and timings. The game loads `assets/hero.png` when it's present, and otherwise uses the built-in copy.

## Rarities and pack odds

There are five rarities, stored on-chain as numbers: **0 Common, 1 Uncommon, 2 Rare, 3 Epic, 4 Mythic**. Uncommon exists only for cards for now.

Card pack odds are **Common 62.35%, Uncommon 25.00%, Rare 9.000%, Epic 3.000% and Mythic 0.6500%**. A ten-draw always includes at least one Rare or better, and a Mythic is guaranteed by pull 80. The server's daily mint cap counts Rare (2) and above.

## Enemies and bosses

The ghost, skeleton and Ashen Bellkeeper use the team's sprite sheets (`web/assets/ghost.png`, `skel.png` and `bell.png`, each with a `.json`). Each has an idle, walk, attack, hit and collapse animation, plus a special one:

- **Ghost: Phase Shift.** Every few seconds it fades through walls and can't be hit.
- **Skeleton: Bone Guard.** When struck it may raise a guard that blocks 70% of damage for about a second.
- **Ashen Bellkeeper** (stage 2 boss), with three attacks:
  - **Fireball:** 3 fireballs, or 5 below half health.
  - **Close-range swing.**
  - **Bell Toll:** expanding shockwaves that hit you unless you dash through them.

To replace the art, keep the same layout (one row per animation) and update the `.json`.

## Upgrades, tutorial, button guide and fullscreen

Kills fill the bar at the top left. When it's full, an upgrade choice appears at the top of the screen: Swift Feet (+6 move speed), Vitality (+1 max HP and heal) or Frenzy (+8% attack speed). Pick with 1, 2 or 3, or by tapping. Upgrades last for the current run and reset when you fall. The first room of stage 1 is a tutorial until it's completed, and it can be replayed from Menu. The first time, a visual button guide runs before the tutorial: it spotlights every button and HUD element with a short explanation, and the **?** button in the header replays it. The **⛶** button (or the F key) makes the game fill the screen. It uses the browser's real fullscreen when the page is allowed to, and otherwise fills the window.

## Weapons, elements and skills

The game has 28 weapons across 10 types: 6 Common, 9 Rare, 8 Epic and 5 Mythic. Each type has its own attack style and **hero skill** (press Q or L, or the SKILL button on phones). The skill's cooldown shows in the bottom-left corner.

| Type | Attack | Skill (cooldown) |
|---|---|---|
| Sword | Melee | Whirlwind: 2× damage all around (6s) |
| Dagger | Fast melee | Shadow Step: dash through enemies for 2× damage, can't be hit (4s) |
| Axe | Wide melee | Cleave: 2.5× damage swing that knocks enemies back (6s) |
| Spear | Long reach | Piercing Thrust: 2.5× damage to every enemy in a line (5s) |
| Hammer | Heavy melee | Earthquake: 2× damage around you, stuns for 1.5s (9s) |
| Bow / Sling | Ranged | Volley: 7 shots in a spread (6s) |
| Crossbow | Ranged, strong | Explosive Bolt: 3× area damage (6s) |
| Staff | Ranged | Nova: 12 bolts in every direction (7s) |
| Wand | Fast ranged | Arcane Barrier: blocks the next 2 hits and heals 1 HP (10s) |
| Scythe | Melee sweep | Reap: 2× damage around you, heals 1 HP per enemy hit (7s) |
| Dragon Blade (Mythic) | Melee, Flame | Dragon Breath: a cone of fire (7s) |
| Star Staff (Mythic) | Triple shot | Starfall: 6 stars for 2.5× damage each (8s) |

**Elements.** Some weapons always have an element, and others can roll one:

- **Flame:** burns over time.
- **Frost:** slows enemies and their attacks.
- **Shock:** chains half the damage to the nearest other enemy.
- **Poison:** stacks up to 3 times as damage over time.

Enemies have weaknesses and resistances. For example, the Ember Lich takes half damage from Flame and 1.5× from Frost, and slimes burn easily.

**Random stats.** Every weapon rolls bonus stats when it drops or is bought. How many depends on rarity: Common 0–1, Rare 1–2, Epic 2–3, Mythic 3–4. The possible bonuses are:

- extra damage (capped by rarity)
- +10–40% range
- +5–25% attack speed
- +3–12% crit
- an element (on weapons without a fixed one)
- piercing shots (Epic and Mythic ranged weapons only)

**On-chain, cheat-proof stats.** The rolls are stored as a short code on the NFT when minted. For example, `d2,r31,ep` means +2 damage, +31% range and the Poison element. The server's voucher signature covers these stats, so they can't be edited later; changing them breaks the signature, and this is tested. The server also refuses to mint rolls the game could never produce, such as a Common with four perfect stats (`server/attrs.js`, tested). Market listings show the stats read from the chain, so buyers see exactly what they're paying for.

## Online market: how it stops scammers

**Market demo.** The game also has a built-in market demo, shown when it can't reach your server (for example on the published page). It uses test SOL and demo players. You can buy with a mock Phantom approval and watch each server check tick off, sell and have a demo buyer pick your item up, cancel with the time lock (30 seconds in the demo), and use "Try a scam" to see which part of the system blocks each attack. It's all simulated in the browser, so it's safe to show anyone.

Items stay NFTs on KUB, and payment is in SOL on Solana. One trade goes like this:

1. **Seller lists.** The NFT moves into the `SolEscrow` contract. Its price (in lamports) and the seller's Solana payout address are written on-chain.
2. **Buyer clicks Buy.** The server holds the listing for that buyer for 10 minutes and gives them an order code.
3. **Buyer pays.** Phantom sends one transaction: 95% to the seller, 5% to the treasury, and a memo carrying the order code.
4. **Server checks the payment on Solana.** It must come from the buyer's wallet, pay the seller and the treasury in full, carry the right order code, and contain nothing else.
5. **Server settles.** It calls `settle`, and the escrow sends the NFT to the buyer.

| Scam | Why it fails |
|---|---|
| Seller takes the money and never delivers | The item is already locked in escrow before anyone pays. |
| Seller sells the same item twice | The escrow holds the NFT, so a second listing is impossible. |
| "Pay me at this other address" | The payout address is fixed on-chain. The game builds the payment itself, and any extra transfer in the transaction gets it rejected. |
| Underpaying, or paying for a different order | The server checks the amounts and the order code (tested). |
| Reusing an old payment | Each Solana signature can settle only once, enforced by the contract and tested. |
| Seller cancels after the buyer paid | Cancelling blocks new buyers at once, but the seller only gets the item back after 30 minutes. A paid order settles inside that window (tested). |
| Fake or made-up items | Only NFTs minted from server-signed vouchers exist. The game reads rarity from the chain. |
| Buyer delivers the item to themselves | Only the server's settler key can call `settle` (tested). |

**The remaining trust is in your server.** It must stay up to settle trades. If an item can't be delivered after a buyer paid (very rare), you refund the buyer by hand: the error message tells them to contact support with their payment signature. A fully trustless version would need a Solana program or a KUB↔Solana messaging bridge, which is a bigger project.

## Run it

Requires Node 18+.

```bash
npm install
npm test                    # 26 tests (use npm run test:offline if solc can't be downloaded)
cp .env.example .env        # fill in keys
npm run deploy              # KUB Testnet → deployments.kubTestnet.json
npm run server              # API on :8787
npm run web                 # game on :8080
```

Open `http://localhost:8080` with MetaMask or Bitkub NEXT, plus Phantom set to **devnet**, and get free devnet SOL from a faucet. If the game is hosted on a different domain from the server, set `window.GC_SERVER = "https://your-api"` before `chain.js` loads.

**Keys.** Use three separate wallets:

- **Deployer:** needs tKUB from the [faucet](https://docs.kubchain.com/tools/testnet-faucet).
- **Signer:** signs item vouchers. It needs no gas.
- **Relayer:** settles trades and links wallets, so it needs tKUB for gas.

Set `TREASURY_SOL` to the Solana wallet that should collect the 5% fee.

## Sound effects

The game makes retro sound effects in the browser, so it needs no audio files. Players can mute with the 🔊 button in the header and set the volume in Menu.

**Using your own sounds.** Put audio files (wav, mp3 or ogg) in `web/assets/sfx/`, then copy `web/assets/sfx.example.json` to `web/assets/sfx.json` and list which file replaces which sound. Any sound you don't list keeps the built-in version.

| Name | When it plays |
|---|---|
| `swing`, `shoot` | Melee attack, ranged attack |
| `hit`, `crit`, `kill`, `bossKill` | Enemy hit, critical hit, enemy dies, boss dies |
| `hurt`, `block`, `death`, `dash` | Player takes damage, blocks, falls, dashes |
| `coin`, `heart` | Picking up a coin or a heart |
| `door`, `boss`, `portal`, `stage` | Room cleared (doors open), entering the boss room, stage 1 portal, game complete |
| `chest_c`, `chest_r`, `chest_e`, `chest_m` | Chest opens, by the best rarity inside (also plays when you buy on the market) |
| `pull_c`, `pull_r`, `pull_e`, `pull_m` | Card pack result, by the best card pulled |
| `buy`, `pay`, `sold` | Shop purchase, SOL payment approved, your market listing sold |
| `ui`, `error` | Menu clicks, something went wrong |

## Background music

Built-in chiptune loops play based on where the player is. Music fades smoothly when the track changes.

| Track | Plays when |
|---|---|
| `stage1` | Exploring the Mossy Keep (stage 1) |
| `stage2` | Exploring the Ember Crypt (stage 2) |
| `boss` | In a boss room until the boss is beaten |
| `shop` | The Shop tab is open |
| `menu` | Any other tab is open (Bag, Packs, Market, Chain, Menu) |

Music and sound effects have separate volume sliders in Menu, and the 🔊 button mutes both. To use your own music, put looping files in `web/assets/music/`, then copy `web/assets/music.example.json` to `music.json` and list them.

## Shop stock

The coin shop sells common gear in limited daily stock, which resets at the player's local midnight. Sold-out items are blacked out. Change prices and stock in the `SHOP` list near the top of the game script: each entry is `[item, price, daily stock]`.

## Live demo script (about 3 minutes, two browsers)

1. **Player A:** clear a few rooms and show the minimap and the locking doors. Open the Chain tab, connect the KUB wallet, link Phantom, and mint a Rare item.
2. **Player A:** open Market, then Sell, and list the item for 0.1 SOL. Show the listing on KUBScan: the price and payout address are on-chain.
3. **Player B:** open Market, then Buy. Phantom shows one payment to the seller plus the 5% fee. Approve it, and the item appears in B's Bag. Show the `Settled` event on KUBScan and the payment on Solana Explorer.
4. Open the "How it works" tab and walk the judges through the scam table above.
5. Show Packs (published odds, coins only) and the USDT Season Pass.

## Still to do before a real launch

- **Loot is trusted from the browser.** `/api/loot` records what the game reports. The daily cap limits the damage, but for production, roll loot on the server or verify a replay before signing vouchers.
- **Reservations live in server memory.** Move them to a database so a server restart doesn't drop in-progress orders.
- **The Solana NFT mint is a stub.** The item bridge to Solana still has a `TODO` for minting the NFT there (for example with Metaplex).
- **KAP standards.** The contracts use standard ERC-721 and ERC-20, which run on KUB because it's EVM-compatible. Swap in the KUB SDK's KAP-721 and KAP-20 bases if judges require them.
- **Get an audit before mainnet**, and keep the signer and relayer keys in a secrets manager.

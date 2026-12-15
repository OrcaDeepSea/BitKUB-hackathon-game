# Gacha Crypt — update log

Newest first. The game shows the same list in **Menu → Update log**. Each version is a commit in this folder's git history, tagged `v1.x`, so you can see exactly what changed and undo it (see "Undoing an update" below). Versions 1.1–1.7 were built before version history was set up, so their full files aren't in git. Their changes are listed here, and any of them can be rebuilt on request.

| Version | When (Bangkok time) | Changes | Published page version |
|---|---|---|---|
| 1.14 | 15 Dec 2026, 18:10 | Skeleton and ghost enemies in stage 1; Hollow Bellringer (teal Bellkeeper, summons skeletons) as stage 1 boss; Ashen Bellkeeper stays stage 2 boss. Mobile-only full-screen layout with the touch controls inside the game window, hidden on the title and death screens. | v1.14 | 1797329008-419a |
| 1.13 | 15 Dec 2026, 17:15 | Visual button guide in the first room of stage 1. It spotlights the game area, hearts, coins, stage progress, kill bar, minimap, hero skill, the controls (a keyboard map on computers, or the stick and HIT/DASH/SKILL on phones) and every header button, each with a short explanation. It runs once before the tutorial steps, and the new ? button replays it. Fullscreen button (⛶, or press F): uses the browser's fullscreen where allowed, and otherwise fills the window. Smaller tutorial and upgrade bars on phones. | (this publish) |
| 1.12 | 15 Dec 2026, 16:50 | Ghost and skeleton sprites with idle, walk, attack, hit, collapse and special animations: ghosts phase through walls and can't be hit while doing it, and skeletons raise a bone guard that blocks 70% of damage. The stage 2 boss is now the Ashen Bellkeeper, with walk, fireball, melee swing, Bell Toll shockwaves (dash through them) and a collapse animation. Run upgrades: every few kills, pick +move speed, +max HP or +attack speed for the rest of the run. The first room of stage 1 is a 5-step tutorial (move, attack the dummy, dash, skill, fight), which can be skipped or replayed from Menu. New Uncommon rarity with 4 cards. Pack odds: Common 62.35%, Uncommon 25.00%, Rare 9.000%, Epic 3.000%, Mythic 0.6500%. On-chain rarity numbers are now 0 Common, 1 Uncommon, 2 Rare, 3 Epic, 4 Mythic. | 1797325801-8b39 |
| 1.11 | 15 Dec 2026, 16:05 | Back-to-title button (header and Menu). Equipment screen with an animated hero in the middle and gear in the corners. Rooms have different shapes and colour schemes, worn tiles (cracks, chips, missing tiles, moss, embers), torches with light, water or lava pools, bones, rubble and cobwebs. Treasure rooms have a carpet, boss rooms a rune circle. Card pack art, and an animated ×1/×10 pack opening (shake, burst, cards fly out and flip, extra effects for Epic and Mythic, tap to skip). Card symbols by main stat. | 1797324160-2b80 |
| 1.10 | 15 Dec 2026, 15:20 | The title and death screens use the Red Hood sprite sheet, with your skin and gear. The death screen plays the real collapse animation, then dissolves the hood into particles. Added the in-game update log and this file. | 1797322463-f54e |
| 1.9 | 15 Dec 2026, 15:09 | Red Hood hero with idle, walk, attack, dash, hit, collapse and vanish animations. Skins recolour the hood (Golden Hood, Midnight Hood). The weapon and accessories are drawn on the character. The game draws at 2× resolution. | 1797322173-0fdb |
| 1.8 | 15 Dec 2026, 15:03 | Title screen and "You fell" death screen (added in another chat). | 1797321795-d670 |
| 1.7 | 15 Dec 2026, 14:49 | 20 new weapons (28 in total), random bonus stats, elements, enemy weaknesses, and hero skills. Weapon stats are stored on the NFT and checked by the server. | 1797320968-8297 |
| 1.6 | 15 Dec 2026, 14:35 | Limited daily shop stock, and background music by area. | 1797320127-6ead |
| 1.5 | 15 Dec 2026, 14:27 | Sound effects, mute and volume. | 1797319667-f542 |
| 1.4 | 15 Dec 2026, 14:17 | Market demo with test SOL, demo players and "Try a scam". | 1797319062-2f64 |
| 1.3 | 15 Dec 2026, 14:09 | Soul Knight-style maps, coin shop, harder drops, SOL escrow market. | 1797318583-4a69 |
| 1.2 | 15 Dec 2026, 13:28 | Live KUB wallet mode, Solana link and perk, USDT Season Pass. | 1797316137-1ebb |
| 1.1 | 15 Dec 2026, 13:20 | First build. | 1797315642-3f70 |

## Seeing what changed

```bash
git log --oneline              # every version
git diff v1.8 v1.9 --stat      # which files changed between two versions
git diff v1.9 v1.10            # the exact changes
```

## Undoing an update

To go back to an older version of the game but keep the history:

```bash
git revert v1.10               # undoes just that update, as a new commit
# or, to restore the whole game page to an older version:
git checkout v1.9 -- web/index.html && git commit -m "Back to 1.9"
```

Then publish `web/index.html` again. Or just ask Claude: "go back to 1.9" or "undo the death-screen change".

**Save files.** Player save data lives in each browser and isn't touched by going back a version. Saves made in a newer version still load in an older one; features the older version doesn't know about are ignored.

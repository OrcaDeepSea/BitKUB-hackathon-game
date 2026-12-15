// Server-side check of a weapon's random bonus stats before it can be minted.
// Mirrors the game's roll rules: a cheater can't mint a Common with four perfect rolls.
const ITEMS = require("../scripts/items");
const SHOT = new Set(["w_sling", "w_bow", "w_xbow", "w_ember", "w_staff", "w_storm", "w_hxbow", "w_star"]);
const FIXED_EL = new Set(["w_frostbrand", "w_ember", "w_sickle", "w_staff", "w_storm", "w_glacier", "w_venom", "w_dragon", "w_winter", "w_sky", "w_eclipse"]);
const PIERCES = new Set(["w_staff", "w_hxbow"]);
const COUNT = [[0, 1], [0, 1], [1, 2], [2, 3], [3, 4]]; // by rarity: common, uncommon, rare, epic, mythic
const DMAX = [1, 1, 2, 3, 4];

/** Returns null if valid, or a reason string. */
function checkAttrs(itemKey, attrs) {
  if (!(itemKey in ITEMS)) return "unknown item";
  attrs = attrs || "";
  if (typeof attrs !== "string" || attrs.length > 64) return "bad attrs";
  if (!itemKey.startsWith("w_")) return attrs ? "only weapons have bonus stats" : null;
  const r = ITEMS[itemKey], seen = new Set();
  const toks = attrs ? attrs.split(",") : [];
  // legacy weapons from before rolls existed have none; otherwise counts must match the rarity
  if (toks.length && (toks.length < COUNT[r][0] || toks.length > COUNT[r][1])) return "wrong number of bonus stats for this rarity";
  for (const t of toks) {
    const k = t[0], v = t.slice(1);
    if (seen.has(k)) return "duplicate stat";
    seen.add(k);
    const n = Number(v);
    if (k === "d") { if (!Number.isInteger(n) || n < 1 || n > DMAX[r]) return "damage bonus out of range"; }
    else if (k === "r") { if (!Number.isInteger(n) || n < 10 || n > 40) return "range bonus out of range"; }
    else if (k === "s") { if (!Number.isInteger(n) || n < 5 || n > 25) return "speed bonus out of range"; }
    else if (k === "c") { if (!Number.isInteger(n) || n < 3 || n > 12) return "crit bonus out of range"; }
    else if (k === "p") { if (v !== "1" || !SHOT.has(itemKey) || r < 3 || PIERCES.has(itemKey)) return "piercing not allowed"; }
    else if (k === "e") { if (!["f", "i", "s", "p"].includes(v) || FIXED_EL.has(itemKey)) return "element not allowed"; }
    else return "unknown stat";
  }
  const order = "drscpe";
  const sorted = [...toks].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  if (sorted.join(",") !== toks.join(",")) return "stats out of order";
  return null;
}
module.exports = { checkAttrs };

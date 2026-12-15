// Gacha Crypt game server: item vouchers, Solana wallet links, and the SOL escrow market.
// Run: node server/index.js   (reads .env and deployments.kubTestnet.json)
//
// Env:
//   SIGNER_KEY      key with SIGNER_ROLE on CryptItems (signs vouchers, never sends txs)
//   RELAYER_KEY     key with LINKER_ROLE (SolanaLink), SETTLER_ROLE (SolEscrow), BRIDGE_ROLE (CryptItems); needs tKUB
//   KUB_RPC         default https://rpc-testnet.bitkubchain.io
//   SOLANA_RPC      default https://api.devnet.solana.com
//   SOLANA_CLUSTER  devnet | mainnet-beta (for explorer links), default devnet
//   SOLANA_USDT_MINT  SPL mint for the "holds USDT on Solana" perk
//   RARE_MINTS_PER_DAY  cap on Rare-or-better mints per player per UTC day, default 3
//   DEPLOYMENTS     default deployments.kubTestnet.json
//   PORT            default 8787
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const nacl = require("tweetnacl");
const bs58 = require("bs58").default || require("bs58");
const { ethers } = require("ethers");
const { signVoucher } = require("./sign");
const { verifyPayment, PaymentError } = require("./solpay");
const { checkAttrs } = require("./attrs");
const ITEMS = require("../scripts/items");

const env = process.env;
const dep = JSON.parse(fs.readFileSync(path.resolve(env.DEPLOYMENTS || "deployments.kubTestnet.json"), "utf8"));
const provider = new ethers.JsonRpcProvider(env.KUB_RPC || "https://rpc-testnet.bitkubchain.io", dep.chainId);
const signer = new ethers.Wallet(env.SIGNER_KEY);
const relayer = new ethers.NonceManager(new ethers.Wallet(env.RELAYER_KEY, provider));
const SOLANA_RPC = env.SOLANA_RPC || "https://api.devnet.solana.com";
const SOLANA_CLUSTER = env.SOLANA_CLUSTER || "devnet";
const USDT_MINT = env.SOLANA_USDT_MINT || "";
const RARE_CAP = Number(env.RARE_MINTS_PER_DAY || 3);
const RESERVE_MS = 10 * 60e3;
const isSol = (s) => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

const linkC = new ethers.Contract(dep.solanaLink, ["function link(address,string,uint8)"], relayer);
const itemsC = new ethers.Contract(dep.items, [
  "function items(uint256) view returns (string itemKey, uint8 rarity, string attrs)",
  "event BridgeLocked(uint256 indexed tokenId, address indexed from, string solanaRecipient)",
], provider);
const escrowR = new ethers.Contract(dep.escrow, [
  "function nextId() view returns (uint256)",
  "function getListing(uint256) view returns (tuple(address seller,uint256 tokenId,uint64 priceLamports,uint64 cancelAt,bool active,string sellerSol))",
  "function settle(uint256,address,string)",
  "function usedPayment(bytes32) view returns (bool)",
], provider);
const escrowW = escrowR.connect(relayer);

// --- JSON ledger: earned loot, claimed vouchers, daily mint caps ---
const LEDGER = path.resolve(env.LEDGER || "server/ledger.json");
const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : {};
ledger.loot ||= {}; ledger.nonce ||= 1; ledger.daily ||= {};
const saveLedger = () => fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));

const app = express();
app.use(express.json({ limit: "20kb" }));
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", env.GAME_ORIGIN || "*");
  res.set("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (!(e instanceof PaymentError)) console.error(e);
  bad(res, e.shortMessage || e.reason || e.message, e instanceof PaymentError ? 402 : 500);
});

app.get("/api/config", (_req, res) => res.json({ ...dep, solanaRpc: SOLANA_RPC, solanaCluster: SOLANA_CLUSTER }));

// ---------- loot + vouchers ----------
// HACKATHON NOTE: /api/loot trusts the browser. For production, roll loot on the server or verify a replay.
app.post("/api/loot", (req, res) => {
  const { player, uid, itemKey } = req.body || {};
  const attrs = (req.body && req.body.attrs) || "";
  if (!ethers.isAddress(player) || !(itemKey in ITEMS) || !Number.isInteger(uid)) return bad(res, "bad loot");
  const why = checkAttrs(itemKey, attrs);
  if (why) return bad(res, `Invalid weapon stats: ${why}`, 422);
  const p = (ledger.loot[player.toLowerCase()] ||= {});
  if (p[uid] && (p[uid].itemKey !== itemKey || (p[uid].attrs || "") !== attrs)) return bad(res, "uid already used");
  p[uid] ||= { itemKey, attrs, claimed: false };
  saveLedger();
  res.json({ ok: true });
});

app.post("/api/voucher", wrap(async (req, res) => {
  const { player, uid } = req.body || {};
  if (!ethers.isAddress(player)) return bad(res, "bad address");
  const who = player.toLowerCase();
  const rec = ledger.loot[who]?.[uid];
  if (!rec) return bad(res, "item not earned", 403);
  if (rec.claimed) return bad(res, "already minted", 409);
  if (ITEMS[rec.itemKey] >= 2) { // rare (2), epic (3), mythic (4) // anti-farming: Rare-or-better mints per day
    const day = new Date().toISOString().slice(0, 10);
    const d = (ledger.daily[who] ||= {});
    if ((d[day] || 0) >= RARE_CAP) return bad(res, `Daily limit reached: ${RARE_CAP} Rare-or-better mints per day`, 429);
    d[day] = (d[day] || 0) + 1;
  }
  rec.nonce ||= ledger.nonce++;
  rec.claimed = true;
  saveLedger();
  const deadline = Math.floor(Date.now() / 1000) + 15 * 60;
  res.json(await signVoucher(signer, { chainId: dep.chainId, itemsAddress: dep.items, player, itemKey: rec.itemKey, attrs: rec.attrs || "", nonce: rec.nonce, deadline }));
}));

// ---------- Solana wallet link ----------
app.post("/api/solana/link", wrap(async (req, res) => {
  const { kub, solana, message, signature } = req.body || {};
  if (!ethers.isAddress(kub) || !isSol(solana)) return bad(res, "bad address");
  const m = /^Link Gacha Crypt\nKUB: (0x[0-9a-fA-F]{40})\nSolana: ([1-9A-HJ-NP-Za-km-z]{32,44})\nTime: (\d+)$/.exec(message || "");
  if (!m || m[1].toLowerCase() !== kub.toLowerCase() || m[2] !== solana) return bad(res, "message mismatch");
  if (Math.abs(Date.now() - Number(m[3])) > 10 * 60e3) return bad(res, "message expired");
  if (!nacl.sign.detached.verify(new TextEncoder().encode(message), bs58.decode(signature), bs58.decode(solana))) return bad(res, "bad Solana signature", 401);
  let perk = 1;
  if (USDT_MINT) {
    const r = await solRpc("getTokenAccountsByOwner", [solana, { mint: USDT_MINT }, { encoding: "jsonParsed" }]);
    const amt = (r?.value || []).reduce((a, v) => a + Number(v.account.data.parsed.info.tokenAmount.uiAmount || 0), 0);
    if (amt > 0) perk = 2;
  }
  const tx = await linkC.link(kub, solana, perk);
  await tx.wait();
  res.json({ ok: true, perk, tx: tx.hash });
}));

async function solRpc(method, params) {
  const r = await fetch(SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
  if (r.error) throw new Error(`Solana RPC: ${r.error.message}`);
  return r.result;
}

// ---------- SOL escrow market ----------
let cache = { at: 0, list: [] };
async function listings(force) {
  if (!force && Date.now() - cache.at < 5000) return cache.list;
  const n = Number(await escrowR.nextId());
  const out = [];
  for (let id = 1; id < n; id++) {
    const l = await escrowR.getListing(id);
    if (!l.active) continue;
    const it = await itemsC.items(l.tokenId);
    out.push({ id, seller: l.seller, tokenId: Number(l.tokenId), priceLamports: l.priceLamports.toString(), cancelAt: Number(l.cancelAt),
      active: l.active, sellerSol: l.sellerSol, itemKey: it.itemKey, rarity: Number(it.rarity), attrs: it.attrs, reserved: isReserved(id) });
  }
  cache = { at: Date.now(), list: out };
  return out;
}
const reservations = new Map(); // listingId -> { ref, buyerKub, buyerSol, exp }
const isReserved = (id) => { const r = reservations.get(id); return !!r && r.exp > Date.now(); };

app.get("/api/market", wrap(async (req, res) => res.json(await listings(req.query.fresh === "1"))));

app.post("/api/market/reserve", wrap(async (req, res) => {
  const { id, buyerKub, buyerSol } = req.body || {};
  if (!Number.isInteger(id) || !ethers.isAddress(buyerKub) || !isSol(buyerSol)) return bad(res, "bad request");
  const l = await escrowR.getListing(id);
  if (!l.active) return bad(res, "This item is no longer for sale", 410);
  if (l.cancelAt > 0n) return bad(res, "The seller is cancelling this listing", 410);
  if (l.seller.toLowerCase() === buyerKub.toLowerCase()) return bad(res, "You can't buy your own listing");
  if (buyerSol === l.sellerSol) return bad(res, "You can't buy from your own Solana wallet");
  const cur = reservations.get(id);
  if (cur && cur.exp > Date.now() && cur.buyerKub.toLowerCase() !== buyerKub.toLowerCase()) return bad(res, "Another player is buying this right now. Try again in a few minutes.", 409);
  const price = BigInt(l.priceLamports);
  const fee = price * BigInt(dep.feeBps) / 10000n;
  const r = { ref: crypto.randomBytes(4).toString("hex"), buyerKub, buyerSol, exp: Date.now() + RESERVE_MS };
  reservations.set(id, r);
  res.json({ id, ref: r.ref, memo: `GC:${id}:${r.ref}`, sellerSol: l.sellerSol, sellerLamports: (price - fee).toString(),
    treasurySol: dep.treasurySol, feeLamports: fee.toString(), expires: r.exp });
}));

app.post("/api/market/confirm", wrap(async (req, res) => {
  const { id, ref, signature } = req.body || {};
  const r = reservations.get(id);
  if (!r || r.ref !== ref) return bad(res, "No matching order. Reserve the item again.", 404);
  if (typeof signature !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(signature)) return bad(res, "bad payment signature");
  if (await escrowR.usedPayment(ethers.keccak256(ethers.toUtf8Bytes(signature)))) return bad(res, "This payment was already used");
  const l = await escrowR.getListing(id);
  if (!l.active) return bad(res, "Listing closed. Contact support with your payment signature for a refund.", 410);
  const price = BigInt(l.priceLamports), fee = price * BigInt(dep.feeBps) / 10000n;
  let tx = null;
  for (let i = 0; i < 20 && !tx; i++) { // wait for the payment to be confirmed
    tx = await solRpc("getTransaction", [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]);
    if (!tx) await new Promise((s) => setTimeout(s, 1500));
  }
  verifyPayment(tx, { buyerSol: r.buyerSol, sellerSol: l.sellerSol, treasurySol: dep.treasurySol,
    sellerLamports: (price - fee).toString(), feeLamports: fee.toString(), memo: `GC:${id}:${r.ref}`, notAfter: Math.floor(r.exp / 1000) + 60 });
  const kubTx = await escrowW.settle(id, r.buyerKub, signature);
  await kubTx.wait();
  reservations.delete(id);
  cache.at = 0;
  res.json({ ok: true, kubTx: kubTx.hash, tokenId: Number(l.tokenId) });
}));

// ---------- bridge watcher ----------
itemsC.on("BridgeLocked", (tokenId, from, solanaRecipient, ev) => {
  console.log(`[bridge] #${tokenId} locked by ${from} for Solana ${solanaRecipient} (tx ${ev.log.transactionHash})`);
  // TODO: mint a Metaplex NFT for tokenId to solanaRecipient, then store the mapping.
});

app.listen(Number(env.PORT || 8787), () => console.log(`Gacha Crypt server on :${env.PORT || 8787} · signer ${signer.address}`));

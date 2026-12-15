/* Gacha Crypt live chain module (classic script). Needs ethers v6 UMD and @solana/web3.js v1 IIFE loaded first.
   Sets window.GCChain. The game switches from demo to live when GCChain.ready resolves true
   (the server answered /api/config). Set window.GC_SERVER before this script to point at your server. */
(function () {
  const SERVER = window.GC_SERVER || "http://localhost:8787";
  const E = window.ethers;
  const ABI = {
    usdt: ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)",
           "function allowance(address,address) view returns (uint256)", "function faucet()"],
    items: ["function claim(string,string,uint256,uint256,bytes) returns (uint256)", "function approve(address,uint256)",
            "function lockForBridge(uint256,string)", "event ItemMinted(address indexed to,uint256 indexed tokenId,string itemKey,uint8 rarity,string attrs)"],
    escrow: ["function list(uint256,uint64,string) returns (uint256)", "function requestCancel(uint256)", "function withdraw(uint256)",
             "event Listed(uint256 indexed id,address indexed seller,uint256 indexed tokenId,uint64 priceLamports,string sellerSol)"],
    shop: ["function buy(uint256)", "function hasSeasonPass(address) view returns (bool)", "function bought(uint256,address) view returns (bool)"],
  };
  const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
  let cfg = null, provider = null, signer = null, addr = null, solAddr = null;
  const C = (name, which) => new E.Contract(cfg[which], ABI[name], signer);
  const call = async (p, body) => {
    const r = await fetch(SERVER + p, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j;
  };
  const toUnits = (n) => E.parseUnits(String(n), 6), fromUnits = (b) => Number(E.formatUnits(b, 6));
  const phantom = () => (window.phantom && window.phantom.solana) || window.solana;
  const parseEv = (c, rc, name) => rc.logs.map((l) => { try { return c.interface.parseLog(l); } catch { return null; } }).find((x) => x && x.name === name);
  async function solRpc(method, params) {
    const r = await fetch(cfg.solanaRpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
    if (r.error) throw new Error(r.error.message); return r.result;
  }

  async function ensureNetwork() {
    const hex = "0x" + cfg.chainId.toString(16), main = cfg.chainId === 96;
    try { await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
    catch (e) {
      if (e.code !== 4902) throw e;
      await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{
        chainId: hex, chainName: main ? "KUB Mainnet" : "KUB Testnet",
        nativeCurrency: { name: "KUB", symbol: main ? "KUB" : "tKUB", decimals: 18 },
        rpcUrls: [main ? "https://rpc.bitkubchain.io" : "https://rpc-testnet.bitkubchain.io"],
        blockExplorerUrls: [main ? "https://www.kubscan.com" : "https://testnet.kubscan.com"] }] });
    }
  }
  async function approveIfNeeded(spender, amount) {
    const u = C("usdt", "usdt");
    if ((await u.allowance(addr, spender)) < amount) await (await u.approve(spender, amount)).wait();
  }

  const api = {
    ready: fetch(SERVER + "/api/config").then((r) => r.json()).then((j) => { cfg = j; return !!j.items; }).catch(() => false),
    get config() { return cfg; },
    explorer: (tx) => (cfg && cfg.chainId === 96 ? "https://www.kubscan.com/tx/" : "https://testnet.kubscan.com/tx/") + tx,
    solExplorer: (sig) => `https://explorer.solana.com/tx/${sig}${cfg && cfg.solanaCluster === "mainnet-beta" ? "" : "?cluster=" + ((cfg && cfg.solanaCluster) || "devnet")}`,

    // ---------- KUB ----------
    async connectKub() {
      if (!window.ethereum) throw new Error("No EVM wallet found. Install MetaMask or Bitkub NEXT.");
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await ensureNetwork();
      provider = new E.BrowserProvider(window.ethereum); signer = await provider.getSigner(); addr = await signer.getAddress();
      return addr;
    },
    async balances() {
      const shop = C("shop", "shop");
      const [u, k, pass, crimson] = await Promise.all([C("usdt", "usdt").balanceOf(addr), provider.getBalance(addr), shop.hasSeasonPass(addr), shop.bought(1, addr)]);
      return { usdt: fromUnits(u), kub: Number(E.formatEther(k)), pass, crimson };
    },
    async faucet() { const t = await C("usdt", "usdt").faucet(); await t.wait(); return t.hash; },
    async buyProduct(id, priceUsdt) {
      await approveIfNeeded(cfg.shop, toUnits(priceUsdt));
      const t = await C("shop", "shop").buy(id); await t.wait(); return t.hash;
    },
    async mint(uid, itemKey, attrs = "") {
      await call("/api/loot", { player: addr, uid, itemKey, attrs });
      const v = await call("/api/voucher", { player: addr, uid });
      const items = C("items", "items");
      const t = await items.claim(v.itemKey, v.attrs || "", v.nonce, v.deadline, v.sig); const rc = await t.wait();
      return { tokenId: Number(parseEv(items, rc, "ItemMinted").args.tokenId), tx: t.hash };
    },
    async lockForBridge(tokenId, solanaAddress) {
      const t = await C("items", "items").lockForBridge(tokenId, solanaAddress); await t.wait(); return t.hash;
    },

    // ---------- Solana ----------
    async connectSolana() {
      const p = phantom(); if (!p) throw new Error("No Solana wallet found. Install Phantom.");
      const r = await p.connect(); solAddr = r.publicKey.toString(); return solAddr;
    },
    async linkSolana() {
      const message = `Link Gacha Crypt\nKUB: ${addr}\nSolana: ${solAddr}\nTime: ${Date.now()}`;
      const { signature } = await phantom().signMessage(new TextEncoder().encode(message), "utf8");
      return call("/api/solana/link", { kub: addr, solana: solAddr, message, signature: b58(signature) });
    },

    // ---------- online market (items on KUB, paid in SOL) ----------
    marketListings: (fresh) => call("/api/market" + (fresh ? "?fresh=1" : "")),
    /** Locks the NFT in escrow with its SOL price and your Solana payout address written on-chain. */
    async listForSol(tokenId, sol, sellerSol) {
      const lamports = BigInt(Math.round(sol * 1e9));
      await (await C("items", "items").approve(cfg.escrow, tokenId)).wait();
      const esc = C("escrow", "escrow");
      const t = await esc.list(tokenId, lamports, sellerSol); const rc = await t.wait();
      return { listingId: Number(parseEv(esc, rc, "Listed").args.id), tx: t.hash };
    },
    async requestCancel(id) { const t = await C("escrow", "escrow").requestCancel(id); await t.wait(); return t.hash; },
    async withdraw(id) { const t = await C("escrow", "escrow").withdraw(id); await t.wait(); return t.hash; },
    /** Reserve → pay SOL (seller + fee + order memo, one transaction) → server verifies → escrow delivers. */
    async buyWithSol(id, buyerKub, buyerSol) {
      const W3 = window.solanaWeb3; if (!W3) throw new Error("Solana library failed to load");
      const o = await call("/api/market/reserve", { id, buyerKub, buyerSol });
      const from = new W3.PublicKey(buyerSol);
      const tx = new W3.Transaction()
        .add(W3.SystemProgram.transfer({ fromPubkey: from, toPubkey: new W3.PublicKey(o.sellerSol), lamports: BigInt(o.sellerLamports) }))
        .add(W3.SystemProgram.transfer({ fromPubkey: from, toPubkey: new W3.PublicKey(o.treasurySol), lamports: BigInt(o.feeLamports) }))
        .add(new W3.TransactionInstruction({ keys: [], programId: new W3.PublicKey(MEMO), data: new TextEncoder().encode(o.memo) }));
      tx.feePayer = from;
      tx.recentBlockhash = (await solRpc("getLatestBlockhash", [{ commitment: "confirmed" }])).value.blockhash;
      const { signature } = await phantom().signAndSendTransaction(tx);
      for (let i = 0; i < 40; i++) { // wait for Solana confirmation
        const st = (await solRpc("getSignatureStatuses", [[signature]])).value[0];
        if (st && st.err) throw new Error("Payment failed on Solana");
        if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      const r = await call("/api/market/confirm", { id, ref: o.ref, signature });
      return { solTx: signature, kubTx: r.kubTx, tokenId: r.tokenId };
    },
  };

  const AL = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function b58(bytes) {
    let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
    let s = ""; while (n > 0n) { s = AL[Number(n % 58n)] + s; n /= 58n; }
    for (const b of bytes) { if (b !== 0) break; s = "1" + s; }
    return s;
  }
  window.GCChain = api;
})();

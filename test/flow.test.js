const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const ITEMS = require("../scripts/items");
const { signVoucher } = require("../server/sign");

const D = 10n ** 6n;
const SELLER_SOL = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const TREASURY_SOL = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";

async function setup() {
  const [admin, server, relayer, treasury, alice, bob, carol] = await ethers.getSigners();
  const usdt = await (await ethers.getContractFactory("MockUSDT")).deploy();
  const items = await (await ethers.getContractFactory("CryptItems")).deploy(admin.address, "ipfs://x/");
  const escrow = await (await ethers.getContractFactory("SolEscrow")).deploy(items, admin.address, 500, TREASURY_SOL);
  const shop = await (await ethers.getContractFactory("CryptShop")).deploy(usdt, items, treasury.address, admin.address);
  const link = await (await ethers.getContractFactory("SolanaLink")).deploy(admin.address);
  await items.registerItems(Object.keys(ITEMS), Object.values(ITEMS));
  await items.grantRole(await items.SIGNER_ROLE(), server.address);
  await items.grantRole(await items.BRIDGE_ROLE(), relayer.address);
  await items.grantRole(await items.MINTER_ROLE(), await shop.getAddress());
  await link.grantRole(await link.LINKER_ROLE(), relayer.address);
  await escrow.grantRole(await escrow.SETTLER_ROLE(), relayer.address);
  await shop.setProduct(0, 5n * D, true, true, true, []);
  await shop.setProduct(1, 3n * D, true, true, false, []);
  for (const u of [alice, bob]) await usdt.connect(u).faucet();
  return { admin, server, relayer, treasury, alice, bob, carol, usdt, items, escrow, shop, link };
}

// Uses the same signing code as the game server.
async function voucher(items, server, player, itemKey, nonce, attrs = "") {
  const { chainId } = await ethers.provider.getNetwork();
  const deadline = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 600n;
  return signVoucher(server, { chainId, itemsAddress: await items.getAddress(), player, itemKey, attrs, nonce, deadline });
}
async function mintTo(ctx, who, itemKey, nonce) {
  const v = await voucher(ctx.items, ctx.server, who.address, itemKey, nonce);
  await ctx.items.connect(who).claim(v.itemKey, v.attrs, v.nonce, v.deadline, v.sig);
}
async function listIt(ctx, who, tokenId, lamports) {
  await ctx.items.connect(who).approve(ctx.escrow, tokenId);
  await ctx.escrow.connect(who).list(tokenId, lamports, SELLER_SOL);
}

describe("Gacha Crypt on KUB", () => {
  it("player claims a server-signed item; voucher can't be reused or stolen", async () => {
    const c = await setup();
    const v = await voucher(c.items, c.server, c.alice.address, "w_dragon", 1n);
    await expect(c.items.connect(c.bob).claim(v.itemKey, v.attrs, v.nonce, v.deadline, v.sig)).to.be.revertedWith("bad signature");
    await c.items.connect(c.alice).claim(v.itemKey, v.attrs, v.nonce, v.deadline, v.sig);
    expect(await c.items.ownerOf(1)).to.equal(c.alice.address);
    expect((await c.items.items(1)).rarity).to.equal(4); // mythic
    await expect(c.items.connect(c.alice).claim(v.itemKey, v.attrs, v.nonce, v.deadline, v.sig)).to.be.revertedWith("voucher used");
  });

  it("stores a weapon's rolled stats on the NFT, and edited stats break the signature", async () => {
    const c = await setup();
    const v = await voucher(c.items, c.server, c.alice.address, "w_halberd", 7n, "d2,r31,ep");
    await expect(c.items.connect(c.alice).claim(v.itemKey, "d3,r40,ep", v.nonce, v.deadline, v.sig)).to.be.revertedWith("bad signature");
    await expect(c.items.connect(c.alice).claim(v.itemKey, v.attrs, v.nonce, v.deadline, v.sig)).to.emit(c.items, "ItemMinted").withArgs(c.alice.address, 1, "w_halberd", 3, "d2,r31,ep"); // epic
    expect((await c.items.items(1)).attrs).to.equal("d2,r31,ep");
  });

  it("rejects vouchers signed by someone else", async () => {
    const c = await setup();
    const v = await voucher(c.items, c.alice, c.alice.address, "w_wood", 9n);
    await expect(c.items.connect(c.alice).claim(v.itemKey, v.attrs, v.nonce, v.deadline, v.sig)).to.be.revertedWith("bad signature");
  });

  it("shop sells the Season Pass and the skin for USDT, once each", async () => {
    const c = await setup();
    await c.usdt.connect(c.alice).approve(c.shop, 8n * D);
    await c.shop.connect(c.alice).buy(0);
    expect(await c.shop.hasSeasonPass(c.alice.address)).to.equal(true);
    await c.shop.connect(c.alice).buy(1);
    expect(await c.shop.bought(1, c.alice.address)).to.equal(true);
    expect(await c.usdt.balanceOf(c.treasury.address)).to.equal(8n * D);
    await expect(c.shop.connect(c.alice).buy(1)).to.be.revertedWith("already bought");
  });

  describe("SOL escrow market", () => {
    it("locks the item, stores price + payee on-chain, and only the settler delivers", async () => {
      const c = await setup();
      await mintTo(c, c.alice, "e_fox", 1n);
      await listIt(c, c.alice, 1, 250_000_000n);
      expect(await c.items.ownerOf(1)).to.equal(await c.escrow.getAddress());
      const l = await c.escrow.getListing(1);
      expect(l.priceLamports).to.equal(250_000_000n);
      expect(l.sellerSol).to.equal(SELLER_SOL);
      await expect(c.escrow.connect(c.bob).settle(1, c.bob.address, "fakeSig")).to.be.reverted; // buyer can't self-deliver
      await expect(c.escrow.connect(c.relayer).settle(1, c.bob.address, "solSig1"))
        .to.emit(c.escrow, "Settled").withArgs(1, c.bob.address, "solSig1");
      expect(await c.items.ownerOf(1)).to.equal(c.bob.address);
      await expect(c.escrow.connect(c.relayer).settle(1, c.carol.address, "solSig2")).to.be.revertedWith("not active");
    });

    it("one Solana payment can't settle two listings", async () => {
      const c = await setup();
      await mintTo(c, c.alice, "c_rat", 1n); await mintTo(c, c.alice, "c_jelly", 2n);
      await listIt(c, c.alice, 1, 1_000_000n); await listIt(c, c.alice, 2, 1_000_000n);
      await c.escrow.connect(c.relayer).settle(1, c.bob.address, "sameSig");
      await expect(c.escrow.connect(c.relayer).settle(2, c.bob.address, "sameSig")).to.be.revertedWith("payment already used");
    });

    it("seller can't sell to themselves, list too cheap, or list someone else's item", async () => {
      const c = await setup();
      await mintTo(c, c.alice, "r_fang", 1n);
      await c.items.connect(c.alice).approve(c.escrow, 1);
      await expect(c.escrow.connect(c.alice).list(1, 999_999n, SELLER_SOL)).to.be.revertedWith("price too low");
      await expect(c.escrow.connect(c.alice).list(1, 1_000_000n, "short")).to.be.revertedWith("bad Solana address");
      await expect(c.escrow.connect(c.bob).list(1, 1_000_000n, SELLER_SOL)).to.be.reverted;
      await c.escrow.connect(c.alice).list(1, 1_000_000n, SELLER_SOL);
      await expect(c.escrow.connect(c.relayer).settle(1, c.alice.address, "s")).to.be.revertedWith("bad buyer");
    });

    it("cancel is delayed 30 minutes, and a paid order still settles during the delay", async () => {
      const c = await setup();
      await mintTo(c, c.alice, "a_charm", 1n); await mintTo(c, c.alice, "a_ring", 2n);
      await listIt(c, c.alice, 1, 5_000_000n); await listIt(c, c.alice, 2, 5_000_000n);
      await c.escrow.connect(c.alice).requestCancel(1);
      await expect(c.escrow.connect(c.alice).withdraw(1)).to.be.revertedWith("cancel delay not over");
      await c.escrow.connect(c.relayer).settle(1, c.bob.address, "paidBeforeCancel"); // buyer protected
      expect(await c.items.ownerOf(1)).to.equal(c.bob.address);
      await c.escrow.connect(c.alice).requestCancel(2);
      await time.increase(30 * 60);
      await expect(c.escrow.connect(c.bob).withdraw(2)).to.be.revertedWith("not yours");
      await c.escrow.connect(c.alice).withdraw(2);
      expect(await c.items.ownerOf(2)).to.equal(c.alice.address);
      await expect(c.escrow.connect(c.relayer).settle(2, c.bob.address, "late")).to.be.revertedWith("not active");
    });
  });

  it("locks an item for the Solana bridge and releases it back", async () => {
    const c = await setup();
    await mintTo(c, c.alice, "m_phoenix", 4n);
    await expect(c.items.connect(c.alice).lockForBridge(1, SELLER_SOL)).to.emit(c.items, "BridgeLocked").withArgs(1, c.alice.address, SELLER_SOL);
    await expect(c.items.connect(c.alice).releaseFromBridge(1, c.alice.address)).to.be.reverted;
    await c.items.connect(c.relayer).releaseFromBridge(1, c.alice.address);
    expect(await c.items.ownerOf(1)).to.equal(c.alice.address);
  });

  it("links one Solana wallet to one KUB wallet", async () => {
    const c = await setup();
    await c.link.connect(c.relayer).link(c.alice.address, SELLER_SOL, 2);
    expect(await c.link.solanaOf(c.alice.address)).to.equal(SELLER_SOL);
    await expect(c.link.connect(c.relayer).link(c.bob.address, SELLER_SOL, 1)).to.be.revertedWith("Solana wallet linked to another player");
  });
});

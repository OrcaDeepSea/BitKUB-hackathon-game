const { expect } = require("chai");
const { verifyPayment } = require("../server/solpay");

const BUYER = "BuyerWa11et1111111111111111111111111111111", SELLER = "Se11erWa11et111111111111111111111111111111", TRE = "TreasuryWa11et11111111111111111111111111111";
const exp = { buyerSol: BUYER, sellerSol: SELLER, treasurySol: TRE, sellerLamports: "95000000", feeLamports: "5000000", memo: "GC:7:ab12cd34", notAfter: 2000 };
const transfer = (to, lamports, from = BUYER) => ({ program: "system", parsed: { type: "transfer", info: { source: from, destination: to, lamports } } });
const memo = (m) => ({ program: "spl-memo", programId: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", parsed: m });
const tx = (ixs, o = {}) => ({ blockTime: 1000, meta: { err: null }, transaction: { message: { accountKeys: [{ pubkey: o.payer || BUYER }], instructions: ixs } }, ...o.extra });

describe("Solana payment verification", () => {
  const good = [transfer(SELLER, 95000000), transfer(TRE, 5000000), memo("GC:7:ab12cd34")];
  it("accepts the exact payment", () => expect(verifyPayment(tx(good), exp)).to.equal(true));
  it("rejects a missing transaction", () => expect(() => verifyPayment(null, exp)).to.throw(/not found/));
  it("rejects a failed transaction", () => expect(() => verifyPayment(tx(good, { extra: { meta: { err: { x: 1 } } } }), exp)).to.throw(/failed/));
  it("rejects underpaying the seller", () => expect(() => verifyPayment(tx([transfer(SELLER, 94999999), good[1], good[2]]), exp)).to.throw(/less than/));
  it("rejects a missing fee", () => expect(() => verifyPayment(tx([good[0], good[2]]), exp)).to.throw(/fee/));
  it("rejects a payment for a different order", () => expect(() => verifyPayment(tx([good[0], good[1], memo("GC:7:zzzz")]), exp)).to.throw(/order's code/));
  it("rejects payment from another wallet", () => expect(() => verifyPayment(tx(good, { payer: "Someone1111111111111111111111111111111111" }), exp)).to.throw(/linked Solana wallet/));
  it("rejects a transfer to someone else hidden in the same tx", () => expect(() => verifyPayment(tx([...good, transfer("Scammer111111111111111111111111111111111111", 1)]), exp)).to.throw(/unexpected/));
  it("rejects a payment after the reservation expired", () => expect(() => verifyPayment(tx(good, { extra: { blockTime: 2001 } }), exp)).to.throw(/expired/));
});

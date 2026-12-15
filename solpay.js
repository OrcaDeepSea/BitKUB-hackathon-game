// Verifies that a Solana transaction (getTransaction, jsonParsed) is exactly the payment we asked for.
// Pure function, so it's unit-tested without a network.
const MEMO_PROGRAMS = new Set(["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"]);

class PaymentError extends Error {}

/**
 * @param tx  result of getTransaction(signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 })
 * @param e   { buyerSol, sellerSol, treasurySol, sellerLamports, feeLamports, memo, notAfter (unix s) }
 */
function verifyPayment(tx, e) {
  if (!tx) throw new PaymentError("payment not found on Solana yet");
  if (tx.meta && tx.meta.err) throw new PaymentError("payment transaction failed on Solana");
  const msg = tx.transaction.message;
  const keys = msg.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  if (keys[0] !== e.buyerSol) throw new PaymentError("payment wasn't sent from your linked Solana wallet");

  let toSeller = 0n, toTreasury = 0n, memoOk = false, other = 0;
  for (const ix of msg.instructions) {
    if (ix.program === "system" && ix.parsed && ix.parsed.type === "transfer") {
      const i = ix.parsed.info;
      if (i.source !== e.buyerSol) { other++; continue; }
      if (i.destination === e.sellerSol) toSeller += BigInt(i.lamports);
      else if (i.destination === e.treasurySol) toTreasury += BigInt(i.lamports);
      else other++;
    } else if (ix.program === "spl-memo" || MEMO_PROGRAMS.has(ix.programId)) {
      if (ix.parsed === e.memo) memoOk = true;
    } else if (ix.program !== "compute-budget") {
      other++;
    }
  }
  if (!memoOk) throw new PaymentError("payment is missing this order's code");
  if (toSeller < BigInt(e.sellerLamports)) throw new PaymentError("seller was paid less than the listed price");
  if (toTreasury < BigInt(e.feeLamports)) throw new PaymentError("market fee is missing");
  if (other) throw new PaymentError("payment contains unexpected instructions");
  if (e.notAfter && tx.blockTime && tx.blockTime > e.notAfter) throw new PaymentError("payment arrived after the reservation expired");
  return true;
}

module.exports = { verifyPayment, PaymentError, MEMO_PROGRAMS };

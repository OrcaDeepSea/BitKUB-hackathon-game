// EIP-712 voucher signing shared by the server and the tests.
const { ethers } = require("ethers");

const TYPES = {
  Claim: [
    { name: "player", type: "address" },
    { name: "itemKey", type: "string" },
    { name: "attrs", type: "string" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
};

async function signVoucher(wallet, { chainId, itemsAddress, player, itemKey, attrs = "", nonce, deadline }) {
  const domain = { name: "CryptItems", version: "1", chainId, verifyingContract: itemsAddress };
  const value = { player: ethers.getAddress(player), itemKey, attrs, nonce: BigInt(nonce), deadline: BigInt(deadline) };
  const sig = await wallet.signTypedData(domain, TYPES, value);
  return { itemKey, attrs, nonce: value.nonce.toString(), deadline: value.deadline.toString(), sig };
}

module.exports = { signVoucher, TYPES };

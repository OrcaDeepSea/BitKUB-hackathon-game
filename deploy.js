// npx hardhat run scripts/deploy.js --network kubTestnet
// Env: DEPLOYER_KEY, SIGNER_ADDRESS (game server), RELAYER_ADDRESS (Solana bridge/link),
//      TREASURY (USDT shop income), TREASURY_SOL (Solana address for the 5% market fee),
//      USDT_ADDRESS (leave empty on testnet to deploy MockUSDT).
const { ethers, network } = require("hardhat");
const fs = require("fs");
const ITEMS = require("./items");

async function main() {
  const [deployer] = await ethers.getSigners();
  const env = process.env;
  const signer = env.SIGNER_ADDRESS || deployer.address;
  const relayer = env.RELAYER_ADDRESS || deployer.address;
  const treasury = env.TREASURY || deployer.address;
  console.log(`Deploying to ${network.name} from ${deployer.address}`);

  let usdt = env.USDT_ADDRESS;
  if (!usdt) {
    const m = await (await ethers.getContractFactory("MockUSDT")).deploy();
    await m.waitForDeployment(); usdt = await m.getAddress();
    console.log("MockUSDT", usdt);
  }

  const Items = await ethers.getContractFactory("CryptItems");
  const items = await Items.deploy(deployer.address, env.ITEM_BASE_URI || "https://example.com/items/");
  await items.waitForDeployment();
  const treasurySol = env.TREASURY_SOL || "11111111111111111111111111111111";
  const escrow = await (await ethers.getContractFactory("SolEscrow")).deploy(await items.getAddress(), deployer.address, 500, treasurySol);
  const shop = await (await ethers.getContractFactory("CryptShop")).deploy(usdt, await items.getAddress(), treasury, deployer.address);
  const link = await (await ethers.getContractFactory("SolanaLink")).deploy(deployer.address);
  await Promise.all([escrow.waitForDeployment(), shop.waitForDeployment(), link.waitForDeployment()]);

  await (await items.registerItems(Object.keys(ITEMS), Object.values(ITEMS))).wait();
  await (await items.grantRole(await items.SIGNER_ROLE(), signer)).wait();
  await (await items.grantRole(await items.BRIDGE_ROLE(), relayer)).wait();
  await (await items.grantRole(await items.MINTER_ROLE(), await shop.getAddress())).wait();
  await (await link.grantRole(await link.LINKER_ROLE(), relayer)).wait();
  await (await escrow.grantRole(await escrow.SETTLER_ROLE(), relayer)).wait();

  const D = 10n ** 6n; // USDT has 6 decimals
  await (await shop.setProduct(0, 5n * D, true, true, true, [])).wait();                                  // Season Pass
  await (await shop.setProduct(1, 3n * D, true, true, false, [])).wait();                                  // Crimson Knight skin (cosmetic)

  const out = {
    network: network.name, chainId: Number(network.config.chainId || 31337), usdt,
    items: await items.getAddress(), escrow: await escrow.getAddress(), treasurySol, feeBps: 500,
    shop: await shop.getAddress(), solanaLink: await link.getAddress(),
  };
  fs.writeFileSync(`deployments.${network.name}.json`, JSON.stringify(out, null, 2));
  console.log(out);
}
main().catch((e) => { console.error(e); process.exit(1); });

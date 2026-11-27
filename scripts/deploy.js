const fs = require("node:fs");
const path = require("node:path");
const { ethers, network, artifacts } = require("hardhat");

async function main() {
  const chain = await ethers.provider.getNetwork();
  const isSepolia = chain.chainId === 11155111n;
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw Error("Set the dedicated test deployer's private key in .env.");
  const root = path.join(__dirname, "..");
  const uiPath = path.join(root, "frontend/script.js");
  const readmePath = path.join(root, "README.md");
  const ui = fs.readFileSync(uiPath, "utf8");
  const readme = fs.readFileSync(readmePath, "utf8");
  const record = /<!-- deployment:start -->[\s\S]*?<!-- deployment:end -->/;
  if (isSepolia && (!record.test(readme) || !/coinAddress: "[^"]*"/.test(ui) || !/exchangeAddress: "[^"]*"/.test(ui))) {
    throw Error("Restore the CONFIG address fields and README deployment markers before deploying.");
  }
  console.log("Network:", network.name, "chain:", chain.chainId.toString(), "treasury:", deployer.address);
  async function deploy(name, args) {
    const contract = await ethers.deployContract(name, args);
    const tx = contract.deploymentTransaction();
    console.log(name, await contract.getAddress(), "deployment transaction", tx.hash);
    await tx.wait(1);
    return contract;
  }
  const previous = process.env.LSCOIN_DEPLOY_TX?.trim();
  if (previous && !isSepolia) throw Error("Resume on Sepolia only.");
  let coinAddress, coinTx;
  if (previous) {
    const receipt = await ethers.provider.getTransactionReceipt(previous);
    if (!receipt || receipt.status !== 1 || !receipt.contractAddress ||
        ethers.getAddress(receipt.from) !== deployer.address) {
      throw Error("Could not confirm a successful creation by this treasury. Check the transaction on Sepolia and retry.");
    }
    coinAddress = ethers.getAddress(receipt.contractAddress);
    coinTx = receipt.hash;
    console.log("Resuming with LSCOIN", coinAddress);
  } else {
    const coin = await deploy("LSCoin", []);
    coinAddress = await coin.getAddress();
    coinTx = coin.deploymentTransaction().hash;
  }
  const expected = (await artifacts.readArtifact("LSCoin")).deployedBytecode;
  async function waitForCode(address, expectedCode) {
    for (let i = 0; i < 24; i++) {
      const code = await ethers.provider.getCode(address);
      if (code !== "0x") {
        if (expectedCode && code !== expectedCode) throw Error("LSCOIN runtime differs from this project's compiled token.");
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
    throw Error("RPC still cannot see contract code at " + address + ". Check the endpoint and receipt before retrying.");
  }
  await waitForCode(coinAddress, expected);
  const exchange = await deploy("MainContract", [coinAddress]);
  const exchangeAddress = await exchange.getAddress();
  await waitForCode(exchangeAddress);
  if ((await exchange.paymentToken()) !== coinAddress) throw Error("Payment token mismatch.");
  if (!isSepolia) return; // A local rehearsal must not overwrite public addresses.
  const updated = ui.replace(/coinAddress: "[^"]*"/, `coinAddress: "${coinAddress}"`)
    .replace(/exchangeAddress: "[^"]*"/, `exchangeAddress: "${exchangeAddress}"`);
  fs.writeFileSync(uiPath, updated);
  const explorer = "https://sepolia.etherscan.io";
  const rows = [["LSCoin", coinAddress, coinTx], ["MainContract", exchangeAddress, exchange.deploymentTransaction().hash]];
  const lines = await Promise.all(rows.map(async ([name, address, hash]) => {
    return `| ${name} | \`${address}\` | [Contract](${explorer}/address/${address}#code) | [Deployment](${explorer}/tx/${hash}) |`;
  }));
  fs.writeFileSync(readmePath, readme.replace(record, [
    "<!-- deployment:start -->", "| Contract | Sepolia address | Source | Transaction |",
    "|---|---|---|---|", ...lines, "<!-- deployment:end -->"
  ].join("\n")));
  console.log("Updated frontend/script.js and README.md. Run npm run verify:sepolia after indexing.");
}

main().catch(error => { console.error(error.shortMessage || error.message); process.exitCode = 1; });

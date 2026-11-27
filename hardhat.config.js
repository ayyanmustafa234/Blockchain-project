const fs = require("node:fs");
const path = require("node:path");
const { task, subtask } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");
require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-verify");

const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
const key = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/i, "");
const rpc = process.env.SEPOLIA_RPC_URL?.trim();

// Use the compiler installed by npm, including on offline repeat builds.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(async (args, hre, runSuper) => {
  if (args.solcVersion !== "0.8.26") return runSuper(args);
  return {
    compilerPath: require.resolve("solc/soljson.js"),
    isSolcJs: true,
    version: args.solcVersion,
    longVersion: require("solc").version().split(".Emscripten")[0]
  };
});

task("verify-saved", "Verify the Sepolia addresses saved by deploy.js").setAction(async (_, hre) => {
  if (hre.network.name !== "sepolia") throw Error("Select --network sepolia.");
  if (!process.env.ETHERSCAN_API_KEY) throw Error("Set ETHERSCAN_API_KEY in .env.");
  const source = fs.readFileSync(path.join(__dirname, "frontend/script.js"), "utf8");
  function address(field) {
    const match = source.match(new RegExp(field + ': "(0x[0-9a-fA-F]{40})"'));
    if (!match) throw Error("Deploy first. No saved " + field + ".");
    return hre.ethers.getAddress(match[1]);
  }
  const coin = address("coinAddress");
  for (const [target, name, args] of [[coin, "LSCoin", []], [address("exchangeAddress"), "MainContract", [coin]]]) {
    try {
      await hre.run("verify:verify", { address: target, contract: `contracts/${name}.sol:${name}`, constructorArguments: args });
    } catch (e) {
      if (!/already verified/i.test(e.message)) throw e;
      console.log(name + " is already verified.");
    }
  }
});

module.exports = {
  solidity: { version: "0.8.26", settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris" } },
  networks: {
    ...(rpc ? { sepolia: { url: rpc, chainId: 11155111, accounts: key ? ["0x" + key] : [] } } : {})
  },
  etherscan: { apiKey: process.env.ETHERSCAN_API_KEY || "" },
  sourcify: { enabled: false }
};

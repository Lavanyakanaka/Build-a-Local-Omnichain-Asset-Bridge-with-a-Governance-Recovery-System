const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const ROOT = path.resolve(__dirname, "../..");

function readEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env not found. Copy from .env.example first.");
  }

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  const out = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx);
    const val = trimmed.slice(idx + 1);
    out[key] = val;
  }
  return out;
}

function loadDeployments() {
  const env = readEnvFile();
  const chainAPath = path.resolve(ROOT, env.CHAIN_A_DEPLOYMENT_FILE || "./deployments/chain-a.json");
  const chainBPath = path.resolve(ROOT, env.CHAIN_B_DEPLOYMENT_FILE || "./deployments/chain-b.json");

  if (!fs.existsSync(chainAPath) || !fs.existsSync(chainBPath)) {
    throw new Error("Deployment files missing. Run npm run deploy:all first.");
  }

  return {
    env,
    chainA: JSON.parse(fs.readFileSync(chainAPath, "utf8")),
    chainB: JSON.parse(fs.readFileSync(chainBPath, "utf8"))
  };
}

function providersAndWallet(env) {
  const providerA = new ethers.JsonRpcProvider(env.CHAIN_A_RPC_URL || "http://127.0.0.1:8545");
  const providerB = new ethers.JsonRpcProvider(env.CHAIN_B_RPC_URL || "http://127.0.0.1:9545");
  const wallet = new ethers.Wallet(env.DEPLOYER_PRIVATE_KEY, providerA);
  const walletB = new ethers.Wallet(env.DEPLOYER_PRIVATE_KEY, providerB);
  return { providerA, providerB, wallet, walletB };
}

async function mine(provider, blocks) {
  for (let i = 0; i < blocks; i += 1) {
    await provider.send("evm_mine", []);
  }
}

async function waitForBalance(getter, expected, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await getter();
    if (val === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("timeout waiting for expected balance");
}

module.exports = {
  ROOT,
  loadDeployments,
  providersAndWallet,
  mine,
  waitForBalance
};

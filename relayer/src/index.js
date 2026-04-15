const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const { ethers } = require("ethers");
const {
  bridgeLockAbi,
  bridgeMintAbi,
  governanceVotingAbi,
  governanceEmergencyAbi
} = require("./abis");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const REQUIRED_ENV = [
  "CHAIN_A_RPC_URL",
  "CHAIN_B_RPC_URL",
  "DEPLOYER_PRIVATE_KEY",
  "CHAIN_A_DEPLOYMENT_FILE",
  "CHAIN_B_DEPLOYMENT_FILE"
];

for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    throw new Error(`Missing env var: ${key}`);
  }
}

const CONFIRMATION_DEPTH = Number(process.env.CONFIRMATION_DEPTH || 3);
const DB_PATH = process.env.DB_PATH || "/usr/src/app/data/processed_nonces.json";

const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function loadState() {
  if (!fs.existsSync(DB_PATH)) {
    return {
      processed: {
        lockToMint: {},
        burnToUnlock: {},
        governance: {}
      },
      lastScannedBlocks: {
        chainA: 0,
        chainB: 0
      }
    };
  }

  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

function saveState(state) {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2));
  fs.renameSync(tmpPath, DB_PATH);
}

async function withRetry(label, fn, retries = 5) {
  let err;
  for (let i = 0; i < retries; i += 1) {
    try {
      return await fn();
    } catch (error) {
      err = error;
      const delayMs = 1000 * (i + 1);
      console.error(`[${label}] attempt ${i + 1} failed:`, error.message);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw err;
}

function eventKey(prefix, nonce) {
  return `${prefix}:${nonce}`;
}

async function main() {
  const chainAConfig = readJson(process.env.CHAIN_A_DEPLOYMENT_FILE);
  const chainBConfig = readJson(process.env.CHAIN_B_DEPLOYMENT_FILE);

  const providerA = new ethers.JsonRpcProvider(process.env.CHAIN_A_RPC_URL);
  const providerB = new ethers.JsonRpcProvider(process.env.CHAIN_B_RPC_URL);
  const walletA = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY, providerA);
  const walletB = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY, providerB);

  const bridgeLock = new ethers.Contract(chainAConfig.bridgeLock, bridgeLockAbi, walletA);
  const governanceEmergency = new ethers.Contract(
    chainAConfig.governanceEmergency,
    governanceEmergencyAbi,
    walletA
  );
  const bridgeMint = new ethers.Contract(chainBConfig.bridgeMint, bridgeMintAbi, walletB);
  const governanceVoting = new ethers.Contract(
    chainBConfig.governanceVoting,
    governanceVotingAbi,
    walletB
  );

  const state = loadState();
  console.log("Loaded relayer state from", DB_PATH);

  async function processLocked(log) {
    const parsed = bridgeLock.interface.parseLog(log);
    const user = parsed.args.user;
    const amount = parsed.args.amount;
    const nonce = parsed.args.nonce;
    const key = eventKey("lock", nonce.toString());

    if (state.processed.lockToMint[key]) {
      return;
    }

    const currentBlock = await providerA.getBlockNumber();
    const confirmations = currentBlock - Number(log.blockNumber) + 1;
    if (confirmations < CONFIRMATION_DEPTH) {
      return;
    }

    await withRetry(`mintWrapped nonce=${nonce}`, async () => {
      const tx = await bridgeMint.mintWrapped(user, amount, nonce);
      await tx.wait();
    });

    state.processed.lockToMint[key] = {
      blockNumber: Number(log.blockNumber),
      relayedAt: Date.now()
    };
    saveState(state);

    console.log(`Relayed lock->mint nonce=${nonce} amount=${amount.toString()} user=${user}`);
  }

  async function processBurned(log) {
    const parsed = bridgeMint.interface.parseLog(log);
    const user = parsed.args.user;
    const amount = parsed.args.amount;
    const nonce = parsed.args.nonce;
    const key = eventKey("burn", nonce.toString());

    if (state.processed.burnToUnlock[key]) {
      return;
    }

    const currentBlock = await providerB.getBlockNumber();
    const confirmations = currentBlock - Number(log.blockNumber) + 1;
    if (confirmations < CONFIRMATION_DEPTH) {
      return;
    }

    await withRetry(`unlock nonce=${nonce}`, async () => {
      const tx = await bridgeLock.unlock(user, amount, nonce);
      await tx.wait();
    });

    state.processed.burnToUnlock[key] = {
      blockNumber: Number(log.blockNumber),
      relayedAt: Date.now()
    };
    saveState(state);

    console.log(`Relayed burn->unlock nonce=${nonce} amount=${amount.toString()} user=${user}`);
  }

  async function processProposalPassed(log) {
    const parsed = governanceVoting.interface.parseLog(log);
    const proposalId = parsed.args.proposalId;
    const key = eventKey("proposal", proposalId.toString());

    if (state.processed.governance[key]) {
      return;
    }

    const currentBlock = await providerB.getBlockNumber();
    const confirmations = currentBlock - Number(log.blockNumber) + 1;
    if (confirmations < CONFIRMATION_DEPTH) {
      return;
    }

    await withRetry(`pauseBridge proposal=${proposalId}`, async () => {
      const tx = await governanceEmergency.pauseBridge();
      await tx.wait();
    });

    state.processed.governance[key] = {
      blockNumber: Number(log.blockNumber),
      relayedAt: Date.now()
    };
    saveState(state);

    console.log(`Relayed governance proposal=${proposalId} to emergency pause`);
  }

  async function catchUpLocked() {
    const latest = await providerA.getBlockNumber();
    const from = state.lastScannedBlocks.chainA || 0;

    if (from > latest) {
      return;
    }

    const filter = bridgeLock.filters.Locked();
    const logs = await providerA.getLogs({
      address: await bridgeLock.getAddress(),
      topics: filter.topics,
      fromBlock: from,
      toBlock: latest
    });

    for (const log of logs) {
      await processLocked(log);
    }

    state.lastScannedBlocks.chainA = latest;
    saveState(state);
  }

  async function catchUpBurnAndGovernance() {
    const latest = await providerB.getBlockNumber();
    const from = state.lastScannedBlocks.chainB || 0;

    if (from > latest) {
      return;
    }

    const burnFilter = bridgeMint.filters.Burned();
    const burnLogs = await providerB.getLogs({
      address: await bridgeMint.getAddress(),
      topics: burnFilter.topics,
      fromBlock: from,
      toBlock: latest
    });

    for (const log of burnLogs) {
      await processBurned(log);
    }

    const governanceFilter = governanceVoting.filters.ProposalPassed();
    const governanceLogs = await providerB.getLogs({
      address: await governanceVoting.getAddress(),
      topics: governanceFilter.topics,
      fromBlock: from,
      toBlock: latest
    });

    for (const log of governanceLogs) {
      await processProposalPassed(log);
    }

    state.lastScannedBlocks.chainB = latest;
    saveState(state);
  }

  // Startup recovery scans for missed events while relayer was offline.
  await withRetry("startup catchup chainA", catchUpLocked);
  await withRetry("startup catchup chainB", catchUpBurnAndGovernance);

  bridgeLock.on("Locked", async (_user, _amount, _nonce, event) => {
    try {
      await processLocked(event.log);
    } catch (error) {
      console.error("Locked handler error:", error);
    }
  });

  bridgeMint.on("Burned", async (_user, _amount, _nonce, event) => {
    try {
      await processBurned(event.log);
    } catch (error) {
      console.error("Burned handler error:", error);
    }
  });

  governanceVoting.on("ProposalPassed", async (_proposalId, _data, event) => {
    try {
      await processProposalPassed(event.log);
    } catch (error) {
      console.error("ProposalPassed handler error:", error);
    }
  });

  // Polling catch-up ensures recovery for short RPC disconnects while process stays alive.
  setInterval(async () => {
    try {
      await catchUpLocked();
      await catchUpBurnAndGovernance();
    } catch (error) {
      console.error("Periodic catch-up error:", error.message);
    }
  }, 4000);

  console.log("Relayer online. Waiting for events...");
}

main().catch((error) => {
  console.error("Relayer failed:", error);
  process.exit(1);
});

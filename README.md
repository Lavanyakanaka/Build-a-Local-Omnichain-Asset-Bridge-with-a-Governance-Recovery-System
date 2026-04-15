# Local Omnichain Asset Bridge with Governance Recovery

Two-chain bridge simulation with replay-protected contracts, a persistent Node.js relayer, and cross-chain emergency governance.

## What This Repository Includes

- Two independent local EVM chains
  - Chain A (settlement): port 8545, chainId 1111
  - Chain B (execution): port 9545, chainId 2222
- Chain A contracts
  - `VaultToken.sol`
  - `BridgeLock.sol`
  - `GovernanceEmergency.sol`
- Chain B contracts
  - `WrappedVaultToken.sol`
  - `BridgeMint.sol`
  - `GovernanceVoting.sol`
- Node.js relayer with:
  - confirmation-depth waiting
  - retry logic for RPC/tx failures
  - persistent replay-protection state in JSON
  - startup catch-up logic for missed events
- Docker Compose stack that starts:
  - `chain-a`
  - `chain-b`
  - `deployer` (auto deploy contracts)
  - `relayer`

## Submission Checklist Mapping

- `contracts/`: all required contracts for Chain A and Chain B.
- `scripts/`: deployment scripts for both chains plus combined deploy script.
- `relayer/`: relayer service and Dockerfile.
- `tests/`: unit + integration + failure simulation tests.
- `docker-compose.yml`: orchestrates chains, deployer, relayer with health checks/dependencies.
- `.env.example`: documented required env vars.
- `README.md`: this file.
- `architecture.md`: architecture and data-flow diagram.

## Prerequisites

- Node.js 20+
- npm 10+
- Docker + Docker Compose plugin

## Environment Setup

1. Copy environment template.

```bash
cp .env.example .env
```

2. Install root dependencies.

```bash
npm install
```

3. Install relayer dependencies (only needed for non-docker relayer run).

```bash
cd relayer && npm install
```

## One-Command Docker Startup

```bash
docker compose up --build
```

Startup behavior:

1. `chain-a` and `chain-b` start and become healthy.
2. `deployer` runs `npm run deploy:all` against the chain containers and writes deployment files to `./deployments`.
3. `relayer` starts only after deployer exits successfully.

## Local (Non-Docker) Workflow

1. Start two local nodes with chain IDs 1111 and 2222.
2. Deploy contracts:

```bash
npm run deploy:all
```

3. Start relayer:

```bash
npm run relayer
```

## Contract Design Notes

### Chain A

- `VaultToken`: mintable ERC20 for local settlement asset.
- `BridgeLock`:
  - `lock(uint256 amount)` transfers `VaultToken` into custody and emits `Locked(user, amount, nonce)`.
  - `unlock(address user, uint256 amount, uint256 nonce)` is relayer-only and nonce-replay protected.
  - pausable via emergency role.
- `GovernanceEmergency`:
  - relayer-only `pauseBridge()` action.
  - calls `BridgeLock.emergencyPause()`.

### Chain B

- `WrappedVaultToken`: mint/burn gated by `MINTER_BURNER_ROLE`.
- `BridgeMint`:
  - relayer-only `mintWrapped(user, amount, nonce)` with replay protection.
  - user `burn(amount)` emits `Burned(user, amount, nonce)`.
- `GovernanceVoting`:
  - token-weighted vote by wrapped-token holders.
  - emits `ProposalPassed(proposalId, data)` on successful finalize.

## Relayer Behavior

Relayer listens to:

- Chain A `Locked` -> Chain B `mintWrapped`
- Chain B `Burned` -> Chain A `unlock`
- Chain B `ProposalPassed` -> Chain A `pauseBridge`

Safety/reliability:

- waits `CONFIRMATION_DEPTH` blocks before processing.
- stores processed IDs in `DB_PATH` JSON file.
- uses atomic write (`.tmp` + rename) for persistence.
- catches up from last scanned blocks on restart.
- retries failed RPC/transactions with backoff.

## Tests

### Unit tests

```bash
npm test
```

Covers:

- lock/unlock access control and nonce replay checks
- mint/burn access control and nonce replay checks
- governance pause behavior

### Integration tests

Run after stack is up and relayer is running.

```bash
npm run test:integration
```

Includes:

- lock->mint and burn->unlock full flow
- invariant check:
  - `VaultToken.balanceOf(BridgeLock) == WrappedVaultToken.totalSupply()`
- replay attack simulation
- governance cross-chain emergency pause
- relayer crash/restart recovery test

## Useful Commands

- Compile contracts:

```bash
npm run compile
```

- Deploy Chain A only:

```bash
npm run deploy:chain-a
```

- Deploy Chain B only:

```bash
npm run deploy:chain-b
```

- Start relayer outside Docker:

```bash
npm run relayer
```

## Notes

- If ports 8545/9545 are already used by other local services, stop those services before running this stack.
- `DEPLOYER_PRIVATE_KEY` in `.env.example` is a public local development key from deterministic test accounts.

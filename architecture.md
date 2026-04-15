# Architecture

## System Components

- Chain A (Settlement): `VaultToken`, `BridgeLock`, `GovernanceEmergency`
- Chain B (Execution): `WrappedVaultToken`, `BridgeMint`, `GovernanceVoting`
- Relayer: off-chain service that listens and relays confirmed events
- Persistence: JSON store for processed event IDs and last scanned blocks

## Event and Action Flow

```mermaid
flowchart LR
  U[User] -->|lock(amount)| BL[BridgeLock - Chain A]
  BL -->|Locked(user, amount, nonce)| R[Relayer]
  R -->|mintWrapped(user, amount, nonce)| BM[BridgeMint - Chain B]
  BM -->|mint| WVT[WrappedVaultToken]

  U -->|burn(amount)| BM
  BM -->|Burned(user, amount, nonce)| R
  R -->|unlock(user, amount, nonce)| BL
  BL -->|transfer VaultToken| U

  U -->|vote proposal| GV[GovernanceVoting - Chain B]
  GV -->|ProposalPassed(proposalId, data)| R
  R -->|pauseBridge()| GE[GovernanceEmergency - Chain A]
  GE -->|emergencyPause()| BL

  R <--> DB[(processed_nonces.json)]
```

## Security and Reliability Controls

- Replay protection on-chain:
  - `BridgeMint.processedMintNonces[nonce]`
  - `BridgeLock.processedUnlockNonces[nonce]`
- Privileged relayer access:
  - `RELAYER_ROLE` enforced for mint/unlock/pause relay actions
- Emergency controls:
  - cross-chain governance event can pause new lock operations
- Confirmation policy:
  - relayer waits `CONFIRMATION_DEPTH` before action
- Crash recovery:
  - relayer stores processed IDs and last scanned blocks, then catches up on restart

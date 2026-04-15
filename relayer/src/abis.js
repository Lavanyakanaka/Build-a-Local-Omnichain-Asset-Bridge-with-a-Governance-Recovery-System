const bridgeLockAbi = [
  "event Locked(address indexed user, uint256 amount, uint256 nonce)",
  "function unlock(address user, uint256 amount, uint256 nonce)",
  "function lockNonce() view returns (uint256)"
];

const bridgeMintAbi = [
  "event Burned(address indexed user, uint256 amount, uint256 nonce)",
  "function mintWrapped(address user, uint256 amount, uint256 nonce)",
  "function burnNonce() view returns (uint256)"
];

const governanceVotingAbi = [
  "event ProposalPassed(uint256 indexed proposalId, bytes data)"
];

const governanceEmergencyAbi = [
  "function pauseBridge()"
];

module.exports = {
  bridgeLockAbi,
  bridgeMintAbi,
  governanceVotingAbi,
  governanceEmergencyAbi
};

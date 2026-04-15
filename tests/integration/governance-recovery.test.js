const { expect } = require("chai");
const { ethers } = require("ethers");
const {
  loadDeployments,
  providersAndWallet,
  mine,
  waitForBalance
} = require("./helpers");

async function expectRevert(txPromise) {
  let reverted = false;
  try {
    const tx = await txPromise;
    await tx.wait();
  } catch (_error) {
    reverted = true;
  }
  expect(reverted).to.equal(true);
}

describe("Integration - governance cross-chain pause", function () {
  this.timeout(180000);

  it("ProposalPassed on chain B pauses BridgeLock on chain A", async function () {
    const { env, chainA, chainB } = loadDeployments();
    const { providerB, wallet, walletB } = providersAndWallet(env);

    const amount = ethers.parseEther("20");

    const mint = new ethers.Contract(
      chainB.bridgeMint,
      ["function mintWrapped(address,uint256,uint256)"],
      walletB
    );

    const governance = new ethers.Contract(
      chainB.governanceVoting,
      [
        "function createProposal(bytes) returns (uint256)",
        "function vote(uint256,bool)",
        "function finalize(uint256)"
      ],
      walletB
    );

    const lock = new ethers.Contract(
      chainA.bridgeLock,
      ["function paused() view returns (bool)", "function lock(uint256)"],
      wallet
    );

    const vault = new ethers.Contract(
      chainA.vaultToken,
      ["function mint(address,uint256)", "function approve(address,uint256) returns (bool)"],
      wallet
    );

    await (await mint.mintWrapped(wallet.address, amount, 712345)).wait();

    const data = ethers.hexlify(ethers.toUtf8Bytes("pauseBridge"));
    await (await governance.createProposal(data)).wait();
    await (await governance.vote(1, true)).wait();

    await mine(providerB, 60);
    await (await governance.finalize(1)).wait();

    await mine(providerB, Number(env.CONFIRMATION_DEPTH || 3) + 1);

    await waitForBalance(async () => ((await lock.paused()) ? 1n : 0n), 1n);

    await (await vault.mint(wallet.address, ethers.parseEther("1"))).wait();
    await (await vault.approve(chainA.bridgeLock, ethers.parseEther("1"))).wait();
    await expectRevert(lock.lock(ethers.parseEther("1")));
  });
});

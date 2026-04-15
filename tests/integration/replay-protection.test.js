const { expect } = require("chai");
const { ethers } = require("ethers");
const { loadDeployments, providersAndWallet } = require("./helpers");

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

describe("Integration - replay protection", function () {
  this.timeout(120000);

  it("reverts duplicate mintWrapped and duplicate unlock", async function () {
    const { env, chainA, chainB } = loadDeployments();
    const { wallet, walletB } = providersAndWallet(env);

    const lock = new ethers.Contract(
      chainA.bridgeLock,
      ["function unlock(address,uint256,uint256)"],
      wallet
    );

    const mint = new ethers.Contract(
      chainB.bridgeMint,
      ["function mintWrapped(address,uint256,uint256)"],
      walletB
    );

    const amount = ethers.parseEther("1");
    const nonce = 99991;

    await (await mint.mintWrapped(wallet.address, amount, nonce)).wait();
    await expectRevert(mint.mintWrapped(wallet.address, amount, nonce));

    // Ensure BridgeLock is funded first using a fresh lock.
    const vault = new ethers.Contract(
      chainA.vaultToken,
      [
        "function mint(address,uint256)",
        "function approve(address,uint256) returns (bool)",
        "function balanceOf(address) view returns (uint256)"
      ],
      wallet
    );
    await (await vault.mint(wallet.address, amount)).wait();
    await (await vault.approve(chainA.bridgeLock, amount)).wait();
    const lockUser = new ethers.Contract(chainA.bridgeLock, ["function lock(uint256)"], wallet);
    await (await lockUser.lock(amount)).wait();

    const unlockNonce = 88881;
    await (await lock.unlock(wallet.address, amount, unlockNonce)).wait();
    await expectRevert(lock.unlock(wallet.address, amount, unlockNonce));
  });
});

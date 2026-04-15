const { expect } = require("chai");
const { ethers } = require("ethers");
const {
  loadDeployments,
  providersAndWallet,
  mine,
  waitForBalance
} = require("./helpers");

const vaultAbi = [
  "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)"
];
const lockAbi = [
  "function lock(uint256)",
  "function unlock(address,uint256,uint256)",
  "function processedUnlockNonces(uint256) view returns (bool)",
  "function paused() view returns (bool)"
];
const wrappedAbi = [
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)"
];
const mintAbi = [
  "function burn(uint256)",
  "function mintWrapped(address,uint256,uint256)",
  "event Burned(address indexed user, uint256 amount, uint256 nonce)"
];

describe("Integration - lock/mint burn/unlock and invariant", function () {
  this.timeout(180000);

  it("bridges in and out with invariant checks", async function () {
    const { env, chainA, chainB } = loadDeployments();
    const { providerA, providerB, wallet, walletB } = providersAndWallet(env);

    const user = wallet.address;

    const vault = new ethers.Contract(chainA.vaultToken, vaultAbi, wallet);
    const lock = new ethers.Contract(chainA.bridgeLock, lockAbi, wallet);
    const wrapped = new ethers.Contract(chainB.wrappedVaultToken, wrappedAbi, walletB);
    const bridgeMint = new ethers.Contract(chainB.bridgeMint, mintAbi, walletB);

    const amount = ethers.parseEther("100");

    await (await vault.mint(user, amount)).wait();

    const beforeA = await vault.balanceOf(user);
    await (await vault.approve(chainA.bridgeLock, amount)).wait();
    await (await lock.lock(amount)).wait();

    await mine(providerA, Number(env.CONFIRMATION_DEPTH || 3) + 1);

    await waitForBalance(async () => await wrapped.balanceOf(user), amount);

    const afterA = await vault.balanceOf(user);
    expect(beforeA - afterA).to.equal(amount);

    const lockedBalance = await vault.balanceOf(chainA.bridgeLock);
    const wrappedSupply = await wrapped.totalSupply();
    expect(lockedBalance).to.equal(wrappedSupply);

    await (await bridgeMint.burn(amount)).wait();
    await mine(providerB, Number(env.CONFIRMATION_DEPTH || 3) + 1);

    await waitForBalance(async () => await vault.balanceOf(user), beforeA);

    const wrappedAfterBurn = await wrapped.balanceOf(user);
    expect(wrappedAfterBurn).to.equal(0n);

    const lockedBalanceAfter = await vault.balanceOf(chainA.bridgeLock);
    const wrappedSupplyAfter = await wrapped.totalSupply();
    expect(lockedBalanceAfter).to.equal(wrappedSupplyAfter);
  });
});

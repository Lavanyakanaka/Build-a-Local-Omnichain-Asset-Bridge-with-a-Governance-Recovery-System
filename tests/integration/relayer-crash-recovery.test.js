const { expect } = require("chai");
const { ethers } = require("ethers");
const { spawnSync } = require("child_process");
const {
  loadDeployments,
  providersAndWallet,
  mine,
  waitForBalance,
  ROOT
} = require("./helpers");

function runDockerCompose(args) {
  let result = spawnSync("docker", ["compose", ...args], {
    cwd: ROOT,
    stdio: "inherit",
    shell: true
  });

  if (result.status === 0) {
    return;
  }

  result = spawnSync("docker-compose", args, {
    cwd: ROOT,
    stdio: "inherit",
    shell: true
  });

  if (result.status !== 0) {
    throw new Error(`docker compose command failed for args: ${args.join(" ")}`);
  }
}

describe("Integration - relayer crash recovery", function () {
  this.timeout(240000);

  it("processes missed lock event after relayer restart", async function () {
    const { env, chainA, chainB } = loadDeployments();
    const { providerA, wallet, walletB } = providersAndWallet(env);

    const vault = new ethers.Contract(
      chainA.vaultToken,
      [
        "function mint(address,uint256)",
        "function approve(address,uint256) returns (bool)",
        "function balanceOf(address) view returns (uint256)"
      ],
      wallet
    );

    const lock = new ethers.Contract(chainA.bridgeLock, ["function lock(uint256)"], wallet);
    const wrapped = new ethers.Contract(
      chainB.wrappedVaultToken,
      ["function balanceOf(address) view returns (uint256)"],
      walletB
    );

    const amount = ethers.parseEther("33");

    runDockerCompose(["stop", "relayer"]);

    await (await vault.mint(wallet.address, amount)).wait();
    await (await vault.approve(chainA.bridgeLock, amount)).wait();
    await (await lock.lock(amount)).wait();

    await mine(providerA, Number(env.CONFIRMATION_DEPTH || 3) + 2);

    expect(await wrapped.balanceOf(wallet.address)).to.equal(0n);

    runDockerCompose(["start", "relayer"]);

    await waitForBalance(async () => await wrapped.balanceOf(wallet.address), amount);
  });
});

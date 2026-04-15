const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Chain A Contracts", function () {
  async function fixture() {
    const [admin, relayer, user, stranger] = await ethers.getSigners();

    const VaultToken = await ethers.getContractFactory("VaultToken");
    const vaultToken = await VaultToken.deploy(admin.address);
    await vaultToken.waitForDeployment();

    const BridgeLock = await ethers.getContractFactory("BridgeLock");
    const bridgeLock = await BridgeLock.deploy(admin.address, await vaultToken.getAddress());
    await bridgeLock.waitForDeployment();

    const GovernanceEmergency = await ethers.getContractFactory("GovernanceEmergency");
    const governanceEmergency = await GovernanceEmergency.deploy(
      admin.address,
      await bridgeLock.getAddress()
    );
    await governanceEmergency.waitForDeployment();

    const relayerRole = ethers.keccak256(ethers.toUtf8Bytes("RELAYER_ROLE"));
    const emergencyRole = ethers.keccak256(ethers.toUtf8Bytes("EMERGENCY_ROLE"));

    await (await bridgeLock.grantRole(relayerRole, relayer.address)).wait();
    await (await bridgeLock.grantRole(emergencyRole, await governanceEmergency.getAddress())).wait();
    await (await governanceEmergency.grantRole(relayerRole, relayer.address)).wait();

    await (await vaultToken.mint(user.address, ethers.parseEther("1000"))).wait();

    return { admin, relayer, user, stranger, vaultToken, bridgeLock, governanceEmergency };
  }

  it("locks tokens and emits Locked", async function () {
    const { user, vaultToken, bridgeLock } = await fixture();
    const amount = ethers.parseEther("100");

    await (await vaultToken.connect(user).approve(await bridgeLock.getAddress(), amount)).wait();

    await expect(bridgeLock.connect(user).lock(amount)).to.emit(bridgeLock, "Locked");

    expect(await vaultToken.balanceOf(await bridgeLock.getAddress())).to.equal(amount);
  });

  it("unlocks tokens only by relayer and blocks replay nonce", async function () {
    const { relayer, user, stranger, vaultToken, bridgeLock } = await fixture();
    const amount = ethers.parseEther("10");

    await (await vaultToken.connect(user).approve(await bridgeLock.getAddress(), amount)).wait();
    await (await bridgeLock.connect(user).lock(amount)).wait();

    await expect(bridgeLock.connect(stranger).unlock(user.address, amount, 1)).to.be.reverted;

    await (await bridgeLock.connect(relayer).unlock(user.address, amount, 1)).wait();
    await expect(bridgeLock.connect(relayer).unlock(user.address, amount, 1)).to.be.revertedWith(
      "unlock nonce used"
    );
  });

  it("governance pause halts lock", async function () {
    const { relayer, user, vaultToken, bridgeLock, governanceEmergency } = await fixture();
    const amount = ethers.parseEther("1");

    await (await governanceEmergency.connect(relayer).pauseBridge()).wait();

    await (await vaultToken.connect(user).approve(await bridgeLock.getAddress(), amount)).wait();
    await expect(bridgeLock.connect(user).lock(amount)).to.be.reverted;
  });
});

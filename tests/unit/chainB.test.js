const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Chain B Contracts", function () {
  async function fixture() {
    const [admin, relayer, user, other] = await ethers.getSigners();

    const WrappedVaultToken = await ethers.getContractFactory("WrappedVaultToken");
    const wrapped = await WrappedVaultToken.deploy(admin.address);
    await wrapped.waitForDeployment();

    const BridgeMint = await ethers.getContractFactory("BridgeMint");
    const bridgeMint = await BridgeMint.deploy(admin.address, await wrapped.getAddress());
    await bridgeMint.waitForDeployment();

    const GovernanceVoting = await ethers.getContractFactory("GovernanceVoting");
    const governance = await GovernanceVoting.deploy(admin.address, await wrapped.getAddress());
    await governance.waitForDeployment();

    const relayerRole = ethers.keccak256(ethers.toUtf8Bytes("RELAYER_ROLE"));
    const minterRole = ethers.keccak256(ethers.toUtf8Bytes("MINTER_BURNER_ROLE"));

    await (await bridgeMint.grantRole(relayerRole, relayer.address)).wait();
    await (await wrapped.grantRole(minterRole, await bridgeMint.getAddress())).wait();

    return { admin, relayer, user, other, wrapped, bridgeMint, governance };
  }

  it("mintWrapped only relayer and replay-protected", async function () {
    const { relayer, user, other, wrapped, bridgeMint } = await fixture();
    const amount = ethers.parseEther("5");

    await expect(bridgeMint.connect(other).mintWrapped(user.address, amount, 99)).to.be.reverted;

    await (await bridgeMint.connect(relayer).mintWrapped(user.address, amount, 99)).wait();
    expect(await wrapped.balanceOf(user.address)).to.equal(amount);

    await expect(
      bridgeMint.connect(relayer).mintWrapped(user.address, amount, 99)
    ).to.be.revertedWith("mint nonce used");
  });

  it("burn emits Burned with unique nonce", async function () {
    const { relayer, user, bridgeMint, wrapped } = await fixture();
    const amount = ethers.parseEther("7");

    await (await bridgeMint.connect(relayer).mintWrapped(user.address, amount, 1)).wait();

    await expect(bridgeMint.connect(user).burn(amount)).to.emit(bridgeMint, "Burned");
    expect(await wrapped.balanceOf(user.address)).to.equal(0n);
  });

  it("governance proposal passes and emits ProposalPassed", async function () {
    const { relayer, user, wrapped, bridgeMint, governance } = await fixture();
    const votingPower = ethers.parseEther("100");

    await (await bridgeMint.connect(relayer).mintWrapped(user.address, votingPower, 2)).wait();

    const proposalData = ethers.hexlify(ethers.toUtf8Bytes("pauseBridge"));
    await (await governance.connect(user).createProposal(proposalData)).wait();
    await (await governance.connect(user).vote(1, true)).wait();

    for (let i = 0; i < 60; i += 1) {
      await ethers.provider.send("evm_mine", []);
    }

    await expect(governance.finalize(1)).to.emit(governance, "ProposalPassed");
    expect(await wrapped.balanceOf(user.address)).to.equal(votingPower);
  });
});

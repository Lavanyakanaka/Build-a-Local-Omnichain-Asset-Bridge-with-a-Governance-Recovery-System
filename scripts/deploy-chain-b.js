const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying Chain B contracts with:", deployer.address);

  const WrappedVaultToken = await hre.ethers.getContractFactory("WrappedVaultToken");
  const wrappedVaultToken = await WrappedVaultToken.deploy(deployer.address);
  await wrappedVaultToken.waitForDeployment();

  const BridgeMint = await hre.ethers.getContractFactory("BridgeMint");
  const bridgeMint = await BridgeMint.deploy(deployer.address, await wrappedVaultToken.getAddress());
  await bridgeMint.waitForDeployment();

  const GovernanceVoting = await hre.ethers.getContractFactory("GovernanceVoting");
  const governanceVoting = await GovernanceVoting.deploy(
    deployer.address,
    await wrappedVaultToken.getAddress()
  );
  await governanceVoting.waitForDeployment();

  const relayerRole = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("RELAYER_ROLE"));
  const minterBurnerRole = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("MINTER_BURNER_ROLE"));

  await (await bridgeMint.grantRole(relayerRole, deployer.address)).wait();
  await (await wrappedVaultToken.grantRole(minterBurnerRole, await bridgeMint.getAddress())).wait();

  const out = {
    chainId: (await hre.ethers.provider.getNetwork()).chainId.toString(),
    deployer: deployer.address,
    wrappedVaultToken: await wrappedVaultToken.getAddress(),
    bridgeMint: await bridgeMint.getAddress(),
    governanceVoting: await governanceVoting.getAddress(),
    deployedAtBlock: await hre.ethers.provider.getBlockNumber()
  };

  const outPath = process.env.CHAIN_B_DEPLOYMENT_FILE || "./deployments/chain-b.json";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));

  console.log("Chain B deployed:", out);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

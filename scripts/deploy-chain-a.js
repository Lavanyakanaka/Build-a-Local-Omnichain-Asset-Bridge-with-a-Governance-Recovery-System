const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying Chain A contracts with:", deployer.address);

  const VaultToken = await hre.ethers.getContractFactory("VaultToken");
  const vaultToken = await VaultToken.deploy(deployer.address);
  await vaultToken.waitForDeployment();

  const BridgeLock = await hre.ethers.getContractFactory("BridgeLock");
  const bridgeLock = await BridgeLock.deploy(deployer.address, await vaultToken.getAddress());
  await bridgeLock.waitForDeployment();

  const GovernanceEmergency = await hre.ethers.getContractFactory("GovernanceEmergency");
  const governanceEmergency = await GovernanceEmergency.deploy(
    deployer.address,
    await bridgeLock.getAddress()
  );
  await governanceEmergency.waitForDeployment();

  const relayerRole = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("RELAYER_ROLE"));
  const emergencyRole = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("EMERGENCY_ROLE"));

  await (await bridgeLock.grantRole(relayerRole, deployer.address)).wait();
  await (await bridgeLock.grantRole(emergencyRole, await governanceEmergency.getAddress())).wait();
  await (await governanceEmergency.grantRole(relayerRole, deployer.address)).wait();

  const out = {
    chainId: (await hre.ethers.provider.getNetwork()).chainId.toString(),
    deployer: deployer.address,
    vaultToken: await vaultToken.getAddress(),
    bridgeLock: await bridgeLock.getAddress(),
    governanceEmergency: await governanceEmergency.getAddress(),
    deployedAtBlock: await hre.ethers.provider.getBlockNumber()
  };

  const outPath = process.env.CHAIN_A_DEPLOYMENT_FILE || "./deployments/chain-a.json";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));

  console.log("Chain A deployed:", out);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

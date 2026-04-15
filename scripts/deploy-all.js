const { spawnSync } = require("child_process");

function run(cmd, args) {
  const result = spawnSync(cmd, args, { stdio: "inherit", shell: true });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

run("npx", ["hardhat", "run", "scripts/deploy-chain-a.js", "--network", "chainA"]);
run("npx", ["hardhat", "run", "scripts/deploy-chain-b.js", "--network", "chainB"]);

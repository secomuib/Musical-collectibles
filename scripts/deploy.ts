const hre = require("hardhat");

async function main() {
  // Use first signer as deployer
  const [deployer] = await hre.ethers.getSigners();
  console.log("*** Deploying contracts with:", deployer.address);

  // Detect if running on a local chain (Hardhat/Anvil)
  const network = await hre.ethers.provider.getNetwork();
  const localChainIds = [31337n, 1337n];
  const isLocal = localChainIds.includes(network.chainId);

  // On local, skip initial supply (use faucet instead); on others, mint 1M EPIS
  const initialSupply = isLocal ? 0n : hre.ethers.parseUnits("1000000", 18);
  // Deploy EPIS token
  const EpisodeCoin = await hre.ethers.getContractFactory("EpisodeCoin");
  const epis = await EpisodeCoin.deploy(initialSupply);
  await epis.waitForDeployment();
  console.log("*** EpisodeCoin deployed to:", await epis.getAddress());

  // Deploy NFT collection (uses EPIS token for minting)
  const MusicNFTs = await hre.ethers.getContractFactory("MusicNFTs");
  const nfts = await MusicNFTs.deploy(await epis.getAddress());
  await nfts.waitForDeployment();
  console.log("*** MusicNFTs deployed to:", await nfts.getAddress());
  await epis.setTrustedSpender(await nfts.getAddress(), true);
  console.log("*** MusicNFTs set as trusted spender for EPIS");

  // Deploy rewards contract funded with EPIS
  const EPISRewards = await hre.ethers.getContractFactory("EPISRewards");
  const rewards = await EPISRewards.deploy(await epis.getAddress());
  await rewards.waitForDeployment();
  console.log("*** EPISRewards deployed to:", await rewards.getAddress());

  // Deploy swap contract linked to MusicNFTs
  const NFTSwap = await hre.ethers.getContractFactory("NFTSwap");
  const swap = await NFTSwap.deploy(await nfts.getAddress(), await rewards.getAddress());
  await swap.waitForDeployment();
  console.log("*** NFTSwap deployed to:", await swap.getAddress());

  // Initial EPIS grant target
  const initialGrantTargets = [
    "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  ];
  const initialGrantAmount = hre.ethers.parseUnits("100", 18);

  // Wire the rewards contract to the swap hub
  await rewards.setSwapContract(await swap.getAddress());
  console.log("*** Rewards swap contract set to:", await swap.getAddress());

  // Deploy username registry
  const UserRegistry = await hre.ethers.getContractFactory("UserRegistry");
  const registry = await UserRegistry.deploy();
  await registry.waitForDeployment();
  console.log("*** UserRegistry deployed to:", await registry.getAddress());

  const accounts = await hre.ethers.getSigners();
  if (isLocal) {
    // Seed the rewards contract with 200 EPIS for testing
    const rewardsSeed = hre.ethers.parseUnits("200", 18);
    await epis.connect(accounts[0]).faucetAndApprove(await rewards.getAddress(), rewardsSeed);
    await rewards.deposit(rewardsSeed);
    console.log("*** Seeded rewards with 200 EPIS");
    // Mint and transfer 100 EPIS to the requested local accounts
    for (const target of initialGrantTargets) {
      await epis.connect(accounts[0]).faucetAndApprove(target, initialGrantAmount);
      await epis.transfer(target, initialGrantAmount);
      console.log(`*** Sent 100 EPIS to ${target} (local)`);
    }
  } else {
    // On non-local: send some EPIS to a test account
    await epis.transfer(accounts[1].address, hre.ethers.parseUnits("1000", 18));
    console.log("*** Transferred 1000 EPIS to test account:", accounts[1].address);
    for (const target of initialGrantTargets) {
      await epis.transfer(target, initialGrantAmount);
      console.log(`*** Sent 100 EPIS to ${target}`);
    }
  }

  console.log("\n=== Deployment summary ===");
  console.log("EPIS:", await epis.getAddress());
  console.log("MusicNFTs:", await nfts.getAddress());
  console.log("EPISRewards:", await rewards.getAddress());
  console.log("NFTSwap:", await swap.getAddress());
  console.log("UserRegistry:", await registry.getAddress());
  console.log("Remember to update your frontend env (VITE_*_ADDRESS) variables.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Error during deployment:", error);
    process.exit(1);
  });

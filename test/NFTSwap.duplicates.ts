import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { expect } from "chai";
import { ethers } from "hardhat";
import {
  EPISRewards,
  EPISRewards__factory,
  EpisodeCoin,
  EpisodeCoin__factory,
  MusicNFTs,
  MusicNFTs__factory,
  NFTSwap,
  NFTSwap__factory,
} from "../typechain-types/index";

describe("NFTSwap duplicate proposals", function () {
  async function deploySwapFixture() {
    const [owner, alice, bob] = await ethers.getSigners();

    const token: EpisodeCoin = await new EpisodeCoin__factory(owner).deploy(ethers.parseEther("1000"));
    await token.waitForDeployment();

    const rewards: EPISRewards = await new EPISRewards__factory(owner).deploy(await token.getAddress());
    await rewards.waitForDeployment();

    const nfts: MusicNFTs = await new MusicNFTs__factory(owner).deploy(await token.getAddress());
    await nfts.waitForDeployment();

    const rewardFunding = ethers.parseEther("50");
    await token.approve(await rewards.getAddress(), rewardFunding);
    await rewards.deposit(rewardFunding);

    const mintPrice = await nfts.mintPrice();
    await token.transfer(alice.address, mintPrice);
    await token.transfer(bob.address, mintPrice);
    await token.connect(alice).approve(await nfts.getAddress(), mintPrice);
    await token.connect(bob).approve(await nfts.getAddress(), mintPrice);

    await nfts.connect(alice).mintWithToken(0);
    await nfts.connect(bob).mintWithToken(0);

    const swap: NFTSwap = await new NFTSwap__factory(owner).deploy(await nfts.getAddress(), await rewards.getAddress());
    await swap.waitForDeployment();

    await rewards.setSwapContract(await swap.getAddress());

    return {
      swap,
      alice,
      bob,
      aliceTokenId: 1n,
      bobTokenId: 2n,
    };
  }

  it("only allows a unique proposal per direction between two NFTs", async function () {
    const { swap, alice, bob, aliceTokenId, bobTokenId } = await loadFixture(deploySwapFixture);

    await expect(
      swap.connect(alice).createProposal(aliceTokenId, bob.address, bobTokenId)
    ).to.emit(swap, "ProposalCreated");

    await expect(
      swap.connect(alice).createProposal(aliceTokenId, bob.address, bobTokenId)
    ).to.be.revertedWith("Duplicate proposal");

    await expect(
      swap.connect(bob).createProposal(bobTokenId, alice.address, aliceTokenId)
    ).to.emit(swap, "ProposalCreated");
  });
});

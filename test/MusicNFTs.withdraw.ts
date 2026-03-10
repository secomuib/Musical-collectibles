import { expect } from "chai";
import { ethers } from "hardhat";

describe("MusicNFTs withdraw", function () {
  it("allows the owner to withdraw accumulated EPIS", async function () {
    const [owner] = await ethers.getSigners();

    const Token = await ethers.getContractFactory("EpisodeCoin");
    const initialSupply = ethers.parseEther("1000");
    const token = await Token.deploy(initialSupply);
    await token.waitForDeployment();

    const NFTs = await ethers.getContractFactory("MusicNFTs");
    const nfts = await NFTs.deploy(await token.getAddress());
    await nfts.waitForDeployment();

    const depositAmount = ethers.parseEther("100");
    await token.transfer(await nfts.getAddress(), depositAmount);

    const before = await token.balanceOf(owner.address);

    await expect(nfts.withdraw(owner.address, depositAmount))
      .to.emit(nfts, "Withdraw")
      .withArgs(owner.address, depositAmount);

    const after = await token.balanceOf(owner.address);
    expect(after - before).to.equal(depositAmount);
    expect(await token.balanceOf(await nfts.getAddress())).to.equal(0n);

    console.log("Before:", before.toString());
    console.log("After :", after.toString());

  });
});

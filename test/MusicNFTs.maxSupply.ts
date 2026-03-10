import { expect } from "chai";
import { ethers } from "hardhat";
import { EpisodeCoin__factory, MusicNFTs, MusicNFTs__factory } from "../typechain-types/index";

describe("MusicNFTs maxSupply", function () {
  it("caps mints at maxSupply and allows owner to raise it", async function () {
    const [owner, user] = await ethers.getSigners();

    const token = await new EpisodeCoin__factory(owner).deploy(ethers.parseEther("1000"));
    await token.waitForDeployment();

    const nfts: MusicNFTs = await new MusicNFTs__factory(owner).deploy(await token.getAddress());
    await nfts.waitForDeployment();

    const price = await nfts.mintPrice();
    const fundAmount = price * 3n;
    await token.transfer(user.address, fundAmount);
    await token.connect(user).approve(await nfts.getAddress(), fundAmount);

    // Lower max supply for the test, then mint up to the cap.
    await expect(nfts.connect(owner).setMaxSupply(2)).to.not.be.reverted;
    expect(await nfts.maxSupply()).to.equal(2);

    await nfts.connect(user).mintWithToken(0);
    await nfts.connect(user).mintWithToken(0);

    await expect(nfts.connect(user).mintWithToken(0)).to.be.revertedWith("Max supply reached");

    // Raise max supply and mint again.
    await nfts.connect(owner).setMaxSupply(3);
    await nfts.connect(user).mintWithToken(0);
    expect(await nfts.totalSupply()).to.equal(3);
  });
});

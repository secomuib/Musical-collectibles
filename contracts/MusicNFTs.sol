// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import "./EpisodeCoin.sol";
import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MusicNFTs
 * @notice Rarity-weighted ERC-721 collection purchasable with EpisodeCoin.
 */
contract MusicNFTs is ERC721Enumerable, ERC721URIStorage, Ownable, ReentrancyGuard {
    /// @notice Rarity tiers available in the collection ordered from common to legendary.
    enum Rarity {
        Common,
        Rare,
        Epic,
        Legendary
    }

    /// @notice Pack options when minting.
    enum PackType {
        Standard,
        Premium
    }

    /// @notice Static metadata config describing each mintable token.
    struct NFTConfig {
        string metadataURI;
        Rarity rarity;
    }

    /// @notice EpisodeCoin payment token accepted for minting.
    EpisodeCoin public immutable token;

    /// @notice Price per mint denominated in EPIS (defaults to 10 tokens).
    uint256 public mintPrice = 10 * 10 ** 18;

    /// @notice Price for the premium pack (better rarity odds).
    uint256 public premiumMintPrice = 30 * 10 ** 18;

    /// @notice Maximum number of NFTs that can be minted. Can be raised by the owner.
    uint256 public maxSupply = 9999;

    /// @dev All configured NFTs keyed by index.
    NFTConfig[] private _nftConfigs;
    /// @dev Buckets storing config indices split by rarity.
    uint256[][4] private _rarityBuckets;
    /// @dev Maps token ids to their config index for quick metadata lookup.
    mapping(uint256 => uint256) private _tokenToConfigIndex;
    /// @dev Tracks which pack type minted a given token id.
    mapping(uint256 => PackType) private _tokenPackType;

    /// @dev Total probability weight used when rolling rarities.
    uint256 private constant TOTAL_WEIGHT = 100;

    /**
     * @notice Emitted whenever a new NFT is minted.
     * @param to Receiver of the token.
     * @param tokenId Newly minted token id.
     * @param configIndex Index of the metadata config assigned.
     * @param rarity Rarity classification of the minted token.
     * @param metadataURI Token metadata URI stored on-chain.
     * @param packType Pack type used for the mint.
     */
    event NFTMinted(
        address indexed to,
        uint256 indexed tokenId,
        uint256 indexed configIndex,
        Rarity rarity,
        string metadataURI,
        PackType packType
    );

    /// @notice Emitted when accumulated EPIS are withdrawn from the contract.
    event Withdraw(address indexed to, uint256 amount);

    /**
     * @notice Initializes the collection and seeds configs.
     * @param tokenAddress Address of the EpisodeCoin contract used for payments.
     */
    constructor(address tokenAddress) ERC721("MusicNFTs", "MUSIC") Ownable(msg.sender) {
        require(tokenAddress != address(0), "Token addr required");
        token = EpisodeCoin(tokenAddress);

        _seedCollection();
    }

    /* -------------------------------------------------------------------------- */
    /*                                Minting logic                               */
    /* -------------------------------------------------------------------------- */

    /**
     * @notice Mints an NFT to the caller in exchange for EPIS using pack-specific rarity weighting.
     * @param packType Pack option to use (Standard or Premium).
     * @return tokenId Newly minted token identifier.
     */
    function mintWithToken(PackType packType) external nonReentrant returns (uint256) {
        require(_nftConfigs.length > 0, "Collection not initialized");
        require(totalSupply() < maxSupply, "Max supply reached");

        uint256 requiredPrice = _priceForPack(packType);
        require(token.allowance(msg.sender, address(this)) >= requiredPrice, "Approve tokens first");
        require(token.balanceOf(msg.sender) >= requiredPrice, "Not enough EPIS");

        token.transferFrom(msg.sender, address(this), requiredPrice);

        uint256 tokenId = totalSupply() + 1;
        uint256 randomness = _generateRandomness(msg.sender, tokenId);
        uint256 configIndex = _selectConfigIndex(randomness, packType);

        NFTConfig memory config = _nftConfigs[configIndex];

        _tokenToConfigIndex[tokenId] = configIndex;
        _tokenPackType[tokenId] = packType;
        _safeMint(msg.sender, tokenId);
        _setTokenURI(tokenId, config.metadataURI);

        emit NFTMinted(msg.sender, tokenId, configIndex, config.rarity, config.metadataURI, packType);
        return tokenId;
    }

    /* -------------------------------------------------------------------------- */
    /*                                View Helpers                                */
    /* -------------------------------------------------------------------------- */
    
    /// @notice Total number of configured NFTs available for minting.
    function totalNFTConfigs() external view returns (uint256) {
        return _nftConfigs.length;
    }

    /// @notice Returns config data for a given index.
    /// @param index Position inside the config array.
    function getNFTConfig(uint256 index) external view returns (NFTConfig memory) {
        require(index < _nftConfigs.length, "Out of range");
        return _nftConfigs[index];
    }

    /// @notice Counts how many NFTs are configured for the specified rarity bucket.
    /// @param rarity Target rarity enum value.
    function getConfiguredCountByRarity(Rarity rarity) external view returns (uint256) {
        return _rarityBuckets[uint8(rarity)].length;
    }

    /// @notice Retrieves the metadata config tied to an already minted token.
    /// @param tokenId Token id to inspect.
    function tokenConfig(uint256 tokenId) external view returns (NFTConfig memory) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        uint256 configIndex = _tokenToConfigIndex[tokenId];
        return _nftConfigs[configIndex];
    }

    /// @notice Returns the config index assigned to a token id.
    /// @param tokenId Token id to inspect.
    function tokenConfigIndex(uint256 tokenId) external view returns (uint256) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return _tokenToConfigIndex[tokenId];
    }

    /// @notice Returns the pack type that minted the token.
    /// @param tokenId Token id to inspect.
    function tokenPackType(uint256 tokenId) external view returns (PackType) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return _tokenPackType[tokenId];
    }

    /* -------------------------------------------------------------------------- */
    /*                            Internal Helpers                                */
    /* -------------------------------------------------------------------------- */

    /// @dev Chooses a config index according to rarity distribution and availability.
    /// @param randomness Pseudo-random seed derived from minter context.
    function _selectConfigIndex(uint256 randomness, PackType packType) internal view returns (uint256) {
        Rarity selected = _rollRarity(randomness, packType);

        uint8[4] memory fallbackOrder = _buildFallbackOrder(selected);
        for (uint256 i = 0; i < fallbackOrder.length; i++) {
            uint8 rarityIndex = fallbackOrder[i];
            uint256 available = _rarityBuckets[rarityIndex].length;
            if (available == 0) continue;

            uint256 pick = randomness % available;
            uint256 configIndex = _rarityBuckets[rarityIndex][pick];
            return configIndex;
        }

        revert("No NFTs remaining");
    }

    /// @dev Converts random input into a rarity roll using pack-specific weights.
    /// @param randomness Seed that determines the rarity tier.
    function _rollRarity(uint256 randomness, PackType packType) internal pure returns (Rarity) {
        uint256[4] memory weights = _weightsForPack(packType);

        uint256 roll = randomness % TOTAL_WEIGHT;
        for (uint8 i = 0; i < weights.length; i++) {
            if (roll < weights[i]) {
                return Rarity(i);
            }
            roll -= weights[i];
        }
        return Rarity.Legendary;
    }

    /// @dev Builds deterministic order for trying other rarities when the first choice is empty.
    /// @param selected Primary rarity result.
    function _buildFallbackOrder(Rarity selected) internal pure returns (uint8[4] memory order) {
        uint8 pointer = 0;
        order[pointer] = uint8(selected);
        pointer++;

        for (uint8 rarityIndex = 0; rarityIndex < 4; rarityIndex++) {
            if (rarityIndex == uint8(selected)) continue;
            order[pointer] = rarityIndex;
            pointer++;
        }
    }

    /// @dev Produces a pseudo-random seed based on block values and mint context.
    function _generateRandomness(address minter, uint256 tokenId) internal view returns (uint256) {
        return uint256(
            keccak256(abi.encodePacked(block.prevrandao, block.timestamp, minter, tokenId, totalSupply()))
        );
    }

    /// @dev Returns the EPIS price for the selected pack.
    function _priceForPack(PackType packType) internal view returns (uint256) {
        return packType == PackType.Premium ? premiumMintPrice : mintPrice;
    }

    /// @dev Returns rarity weights for the chosen pack type.
    function _weightsForPack(PackType packType) private pure returns (uint256[4] memory weights) {
        if (packType == PackType.Premium) {
            return [uint256(40), 30, 20, 10];
        }
        return [uint256(70), 20, 8, 2];
    }

    /// @dev Registers a config in storage and pushes it to the rarity bucket.
    function _addNFT(string memory metadataURI, Rarity rarity) internal {
        _nftConfigs.push(NFTConfig({metadataURI: metadataURI, rarity: rarity}));
        _rarityBuckets[uint8(rarity)].push(_nftConfigs.length - 1);
    }

    /// @dev Hardcodes the initial collection metadata URIs split by rarity.
    function _seedCollection() internal {
        string memory baseMetadata = "ipfs://bafybeigh4r5va5cmec5v5ufvspx2toigqouohmlirkqirjxzuc4jwj6gey/";

        _addNFT(string.concat(baseMetadata, "1.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "2.json"), Rarity.Epic);
        _addNFT(string.concat(baseMetadata, "3.json"), Rarity.Legendary);
        _addNFT(string.concat(baseMetadata, "4.json"), Rarity.Legendary);
        _addNFT(string.concat(baseMetadata, "5.json"), Rarity.Epic);
        _addNFT(string.concat(baseMetadata, "6.json"), Rarity.Legendary);
        _addNFT(string.concat(baseMetadata, "7.json"), Rarity.Epic);
        _addNFT(string.concat(baseMetadata, "8.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "9.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "10.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "11.json"), Rarity.Epic);
        _addNFT(string.concat(baseMetadata, "12.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "13.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "14.json"), Rarity.Rare);
        _addNFT(string.concat(baseMetadata, "15.json"), Rarity.Epic);
        _addNFT(string.concat(baseMetadata, "16.json"), Rarity.Rare);
        _addNFT(string.concat(baseMetadata, "17.json"), Rarity.Rare);
        _addNFT(string.concat(baseMetadata, "18.json"), Rarity.Legendary);
        _addNFT(string.concat(baseMetadata, "19.json"), Rarity.Legendary);
        _addNFT(string.concat(baseMetadata, "20.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "21.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "22.json"), Rarity.Rare);
        _addNFT(string.concat(baseMetadata, "23.json"), Rarity.Rare);
        _addNFT(string.concat(baseMetadata, "24.json"), Rarity.Common);
        _addNFT(string.concat(baseMetadata, "25.json"), Rarity.Common);
    }

    /* -------------------------------------------------------------------------- */
    /*                               Administrative                               */
    /* -------------------------------------------------------------------------- */

    /**
     * @notice Withdraws accumulated EPIS from the contract to a recipient.
     * @param to Address receiving the withdrawn tokens.
     * @param amount Amount of EPIS to withdraw.
     */
    function withdraw(address to, uint256 amount) external onlyOwner {
        require(to != address(0), "Invalid recipient");
        uint256 contractBalance = token.balanceOf(address(this));
        require(amount <= contractBalance, "Insufficient EPIS");
        token.transfer(to, amount);
        emit Withdraw(to, amount);
    }

    /**
     * @notice Adjust the maximum supply of NFTs that can be minted.
     * @dev Cannot be set below the current total supply.
     * @param newMaxSupply New maximum supply value.
     */
    function setMaxSupply(uint256 newMaxSupply) external onlyOwner {
        require(newMaxSupply >= totalSupply(), "Below current supply");
        require(newMaxSupply != maxSupply, "No change");
        maxSupply = newMaxSupply;
    }

    /* -------------------------------------------------------------------------- */
    /*                                Overrrides                                  */
    /* -------------------------------------------------------------------------- */
    
    /// @inheritdoc ERC721Enumerable
    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721Enumerable, ERC721URIStorage)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    /// @inheritdoc ERC721Enumerable
    function _increaseBalance(address account, uint128 amount)
        internal
        override(ERC721, ERC721Enumerable)
    {
        super._increaseBalance(account, amount);
    }

    /// @inheritdoc ERC721Enumerable
    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721, ERC721Enumerable)
        returns (address)
    {
        return super._update(to, tokenId, auth);
    }

    /// @inheritdoc ERC721URIStorage
    function tokenURI(uint256 tokenId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (string memory)
    {
        return super.tokenURI(tokenId);
    }
}

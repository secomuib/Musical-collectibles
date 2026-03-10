// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import "./EpisodeCoin.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title EPISRewards
 * @notice Distributes EpisodeCoin rewards for platform activity with instant payouts.
 * @dev Owner deposits EPIS and rewards are transferred immediately when earned.
 */
contract EPISRewards is Ownable, ReentrancyGuard {
    /// @notice EPIS token distributed as rewards.
    EpisodeCoin public immutable token;

    /// @notice Swap contract authorized to trigger swap-related rewards.
    address public swapContract;

    /// @notice Tracks whether a wallet already claimed a full-rarity reward.
    mapping(address => mapping(uint8 => bool)) public hasClaimedFullRarity;

    /// @notice Last timestamp a wallet claimed the daily login reward.
    mapping(address => uint256) public lastDaily;

    uint256 public constant SWAP_PROPOSAL_REWARD = 1 ether;
    uint256 public constant SWAP_ACCEPTANCE_REWARD = 3 ether;
    uint256 public constant FULL_RARITY_REWARD = 15 ether;
    uint256 public constant LEGENDARY_FULL_RARITY_REWARD = 30 ether;
    uint256 public constant DAILY_REWARD = 10 ether;
    uint256 public constant MAX_SWAP_PROPOSAL_REWARDS = 10;
    uint256 public constant MAX_SWAP_ACCEPTANCE_REWARDS = 5;
    mapping(address => uint256) public swapProposalRewardsClaimed;
    mapping(address => uint256) public swapAcceptanceRewardsClaimed;
    mapping(address => uint256) public swapProposalNextReset;
    mapping(address => uint256) public swapAcceptanceNextReset;
    uint256 private constant DAY_IN_SECONDS = 1 days;

    /// @notice Emitted when the owner deposits EPIS to fund rewards.
    event RewardsDeposited(address indexed depositor, uint256 amount);

    /// @notice Emitted when a user receives a reward for creating a swap proposal.
    event SwapProposalRewarded(address indexed user, uint256 amount);

    /// @notice Emitted when a user receives a reward for accepting a swap proposal.
    event SwapAcceptanceRewarded(address indexed user, uint256 amount);

    /// @notice Emitted when a user claims a full-rarity completion reward.
    event FullRarityRewarded(address indexed user, uint8 indexed rarityId, uint256 amount);

    /// @notice Emitted when a user claims their daily login reward.
    event DailyLoginRewarded(address indexed user, uint256 amount, uint256 nextEligibleAt);

    /// @notice Emitted when the authorized swap contract is updated.
    event SwapContractUpdated(address indexed newSwapContract);

    /**
     * @param tokenAddress Address of the EpisodeCoin contract.
     */
    constructor(address tokenAddress) Ownable(msg.sender) {
        require(tokenAddress != address(0), "Token address required");
        token = EpisodeCoin(tokenAddress);
    }

    /* -------------------------------------------------------------------------- */
    /*                              Access modifiers                              */
    /* -------------------------------------------------------------------------- */

    /// @dev Restricts swap reward functions to the configured swap contract or the owner.
    modifier onlySwapOrOwner() {
        require(msg.sender == swapContract || msg.sender == owner(), "Not authorized");
        _;
    }

    /* -------------------------------------------------------------------------- */
    /*                               Admin functions                              */
    /* -------------------------------------------------------------------------- */

    /**
     * @notice Deposit EPIS to fund future reward claims.
     * @param amount Quantity of EPIS to transfer from the owner.
     */
    function deposit(uint256 amount) external onlyOwner {
        require(amount > 0, "Amount must be greater than zero");
        bool success = token.transferFrom(msg.sender, address(this), amount);
        require(success, "EPIS transfer failed");
        emit RewardsDeposited(msg.sender, amount);
    }

    /**
     * @notice Update the swap contract authorized to trigger swap rewards.
     * @param newSwapContract Address of the NFTSwap contract.
     */
    function setSwapContract(address newSwapContract) external onlyOwner {
        require(newSwapContract != address(0), "Swap contract required");
        swapContract = newSwapContract;
        emit SwapContractUpdated(newSwapContract);
    }

    /* -------------------------------------------------------------------------- */
    /*                            Rewarding functions                             */
    /* -------------------------------------------------------------------------- */

    /**
     * @notice Grant a reward when a user creates a swap proposal.
     * @param user Address of the proposer.
     */
    function rewardSwapProposal(address user) external onlySwapOrOwner {
        require(user != address(0), "User required");
        _maybeResetProposal(user);
        require(swapProposalRewardsClaimed[user] < MAX_SWAP_PROPOSAL_REWARDS, "Swap proposal rewards on cooldown");
        swapProposalRewardsClaimed[user] += 1;
        _payout(user, SWAP_PROPOSAL_REWARD);
        emit SwapProposalRewarded(user, SWAP_PROPOSAL_REWARD);
    }

    /**
     * @notice Grant a reward when a user accepts a swap proposal.
     * @param user Address of the accepting wallet.
     */
    function rewardSwapAcceptance(address user) external onlySwapOrOwner {
        require(user != address(0), "User required");
        _maybeResetAcceptance(user);
        require(swapAcceptanceRewardsClaimed[user] < MAX_SWAP_ACCEPTANCE_REWARDS, "Swap acceptance rewards on cooldown");
        swapAcceptanceRewardsClaimed[user] += 1;
        _payout(user, SWAP_ACCEPTANCE_REWARD);
        emit SwapAcceptanceRewarded(user, SWAP_ACCEPTANCE_REWARD);
    }

    /**
     * @notice Grant a reward when a wallet completes a rarity set.
     * @dev Each rarityId can only be claimed once per wallet.
     * @param user Wallet that completed the rarity set.
     * @param rarityId Numeric rarity identifier (0-3).
     */
    function rewardFullRarity(address user, uint8 rarityId) external {
        require(user == msg.sender, "Can only claim for self");
        require(!hasClaimedFullRarity[user][rarityId], "Rarity already rewarded");

        hasClaimedFullRarity[user][rarityId] = true;
        uint256 rewardAmount = rarityId == 3 ? LEGENDARY_FULL_RARITY_REWARD : FULL_RARITY_REWARD;
        _payout(user, rewardAmount);
        emit FullRarityRewarded(user, rarityId, rewardAmount);
    }

    /**
     * @notice Claim a daily reward once every 24 hours.
     * @param user Wallet claiming the daily reward.
     */
    function rewardDailyLogin(address user) external {
        require(user == msg.sender, "Can only claim for self");
        uint256 lastClaimed = lastDaily[user];
        require(block.timestamp >= lastClaimed + DAY_IN_SECONDS, "Daily reward already claimed");

        lastDaily[user] = block.timestamp;
        uint256 nextEligibleAt = block.timestamp + DAY_IN_SECONDS;
        _payout(user, DAILY_REWARD);
        emit DailyLoginRewarded(user, DAILY_REWARD, nextEligibleAt);
    }

    /// @dev Sends EPIS directly to a user.
    function _payout(address to, uint256 amount) private {
        uint256 contractBalance = token.balanceOf(address(this));
        require(amount <= contractBalance, "Insufficient rewards balance");
        bool success = token.transfer(to, amount);
        require(success, "Reward transfer failed");
    }

    function _maybeResetProposal(address user) private {
        if (block.timestamp >= swapProposalNextReset[user]) {
            swapProposalRewardsClaimed[user] = 0;
            swapProposalNextReset[user] = block.timestamp + DAY_IN_SECONDS;
        }
    }

    function _maybeResetAcceptance(address user) private {
        if (block.timestamp >= swapAcceptanceNextReset[user]) {
            swapAcceptanceRewardsClaimed[user] = 0;
            swapAcceptanceNextReset[user] = block.timestamp + DAY_IN_SECONDS;
        }
    }
}

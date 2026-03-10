// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./MusicNFTs.sol";
import "./EPISRewards.sol";

/**
 * @title NFTSwap
 * @notice Trustless swap hub for MusicNFTs tokens where owners can negotiate peer-to-peer trades.
 * @dev Handles proposal lifecycle, ownership validation, and conflict invalidation.
 */
contract NFTSwap is ReentrancyGuard {
    /// @notice MusicNFTs collection traded through this swap hub.
    MusicNFTs public immutable nftContract;

    /// @notice Rewards contract used to incentivize swap activity.
    EPISRewards public immutable rewardsContract;

    /**
     * @notice Details of a swap proposal between two NFT owners.
     * @param proposer Address creating the proposal.
     * @param proposerTokenId Token offered by the proposer.
     * @param offeree Address that can accept or reject the proposal.
     * @param offereeTokenId Token requested from the offeree.
     * @param active True while the proposal is open.
     */
    struct SwapProposal {
        address proposer;
        uint256 proposerTokenId;
        address offeree;
        uint256 offereeTokenId;
        bool active;
    }

    /// @notice Total proposals ever created.
    uint256 public proposalCount;

    /// @notice Stores every proposal by id.
    mapping(uint256 => SwapProposal) public proposals;

    /// @dev Tracks proposal ids created by a given address.
    mapping(address => uint256[]) private creatorProposals;

    /// @dev Tracks proposal ids received by a given address.
    mapping(address => uint256[]) private recipientProposals;

    /// @dev Tracks proposal ids referencing a particular NFT token id.
    mapping(uint256 => uint256[]) private tokenProposals;

    /// @notice Stores whether a wallet currently blocks incoming swap proposals.
    mapping(address => bool) private swapBlocks;

    /// @dev Prevents identical active proposals between the same parties for the same tokens.
    mapping(bytes32 => bool) private activeProposalKeys;

    /**
     * @notice Emitted when a new proposal is created.
     * @param proposalId Identifier of the proposal.
     * @param proposer Wallet offering their NFT.
     * @param proposerTokenId Token the proposer offers.
     * @param offeree Wallet targeted by the proposal.
     * @param offereeTokenId Token requested from the offeree.
     */
    event ProposalCreated(
        uint256 indexed proposalId,
        address indexed proposer,
        uint256 proposerTokenId,
        address indexed offeree,
        uint256 offereeTokenId
    );

    /// @notice Emitted when a proposal is accepted and the swap executed.
    event ProposalAccepted(uint256 indexed proposalId);

    /// @notice Emitted when a proposal is rejected by the offeree.
    event ProposalRejected(uint256 indexed proposalId);

    /// @notice Emitted when a proposal is cancelled by its proposer.
    event ProposalCancelled(uint256 indexed proposalId);

    /// @notice Emitted when a proposal auto-declines due to conflicting swaps.
    event ProposalAutoDeclined(uint256 indexed proposalId, uint256 indexed conflictedTokenId);

    /// @notice Emitted after a successful swap transfers both NFTs.
    event SwapExecuted(
        uint256 indexed proposalId,
        address indexed proposer,
        uint256 proposerTokenId,
        address indexed offeree,
        uint256 offereeTokenId
    );

    /// @notice Emitted when a collector updates their swap blocking preference.
    event SwapBlockStatusChanged(address indexed owner, bool blocked);

    /**
     * @notice Sets the MusicNFTs collection managed by this contract.
     * @param _nftContract Address of the deployed MusicNFTs contract.
     * @param _rewardsContract Address of the rewards contract used for EPIS incentives.
     */
    constructor(address _nftContract, address _rewardsContract) {
        require(_nftContract != address(0), "NFT address required");
        require(_rewardsContract != address(0), "Rewards address required");
        nftContract = MusicNFTs(_nftContract);
        rewardsContract = EPISRewards(_rewardsContract);
    }

    /* -------------------------------------------------------------------------- */
    /*                                  Modifiers                                 */
    /* -------------------------------------------------------------------------- */

    modifier proposalExists(uint256 proposalId) {
        require(proposalId < proposalCount, "Proposal does not exist");
        _;
    }

    modifier onlyActive(uint256 proposalId) {
        require(proposals[proposalId].active, "Proposal inactive");
        _;
    }

    /* -------------------------------------------------------------------------- */
    /*                               Core Functions                               */
    /* -------------------------------------------------------------------------- */

    /**
     * @notice Create a swap proposal offering `proposerTokenId` in exchange for `offereeTokenId`.
     * @param proposerTokenId Token id owned by the caller to offer.
     * @param offeree Address targeted by the proposal.
     * @param offereeTokenId Token id requested from the offeree.
     */
    function createProposal(
        uint256 proposerTokenId,
        address offeree,
        uint256 offereeTokenId
    ) external {
        require(offeree != address(0), "Offeree required");
        require(offeree != msg.sender, "Cannot target yourself");
        require(nftContract.ownerOf(proposerTokenId) == msg.sender, "Caller must own offered token");
        require(nftContract.ownerOf(offereeTokenId) == offeree, "Offeree must own requested token");
        require(!swapBlocks[offeree], "Offeree blocks swaps");

        bytes32 proposalKey = _proposalKey(msg.sender, proposerTokenId, offeree, offereeTokenId);
        require(!activeProposalKeys[proposalKey], "Duplicate proposal");

        uint256 proposalId = proposalCount;
        proposals[proposalId] = SwapProposal({
            proposer: msg.sender,
            proposerTokenId: proposerTokenId,
            offeree: offeree,
            offereeTokenId: offereeTokenId,
            active: true
        });

        creatorProposals[msg.sender].push(proposalId);
        recipientProposals[offeree].push(proposalId);
        tokenProposals[proposerTokenId].push(proposalId);
        tokenProposals[offereeTokenId].push(proposalId);
        activeProposalKeys[proposalKey] = true;

        proposalCount++;

        emit ProposalCreated(proposalId, msg.sender, proposerTokenId, offeree, offereeTokenId);
        rewardsContract.rewardSwapProposal(msg.sender);
    }

    /**
     * @notice Accept an active proposal and atomically swap the NFTs.
     * @param proposalId Identifier of the proposal to accept.
     */
    function acceptProposal(uint256 proposalId)
        external
        nonReentrant
        proposalExists(proposalId)
        onlyActive(proposalId)
    {
        SwapProposal storage proposal = proposals[proposalId];
        require(msg.sender == proposal.offeree, "Only offeree can accept");

        _ensureOwnerships(proposal);
        _ensureApprovals(proposal);

        _deactivateProposal(proposalId);
        _invalidateRelatedProposals(proposalId, proposal.proposerTokenId, proposal.offereeTokenId);

        nftContract.safeTransferFrom(proposal.proposer, proposal.offeree, proposal.proposerTokenId);
        nftContract.safeTransferFrom(proposal.offeree, proposal.proposer, proposal.offereeTokenId);

        emit ProposalAccepted(proposalId);
        emit SwapExecuted(
            proposalId,
            proposal.proposer,
            proposal.proposerTokenId,
            proposal.offeree,
            proposal.offereeTokenId
        );
        rewardsContract.rewardSwapAcceptance(msg.sender);
        rewardsContract.rewardSwapAcceptance(proposal.proposer);
    }

    /**
     * @notice Reject an active proposal without transferring any NFTs.
     * @param proposalId Identifier of the proposal to reject.
     */
    function rejectProposal(uint256 proposalId)
        external
        proposalExists(proposalId)
        onlyActive(proposalId)
    {
        SwapProposal storage proposal = proposals[proposalId];
        require(msg.sender == proposal.offeree, "Only offeree can reject");
        _deactivateProposal(proposalId);
        emit ProposalRejected(proposalId);
    }

    /**
     * @notice Cancel an active proposal (only callable by the proposer).
     * @param proposalId Identifier of the proposal to cancel.
     */
    function cancelProposal(uint256 proposalId)
        external
        proposalExists(proposalId)
        onlyActive(proposalId)
    {
        SwapProposal storage proposal = proposals[proposalId];
        require(msg.sender == proposal.proposer, "Only proposer can cancel");
        _deactivateProposal(proposalId);
        emit ProposalCancelled(proposalId);
    }

    /**
     * @notice Enable or disable incoming swap proposals for the caller.
     * @param blocked True to block swap proposals; false to allow them.
     */
    function setSwapBlock(bool blocked) external {
        swapBlocks[msg.sender] = blocked;
        emit SwapBlockStatusChanged(msg.sender, blocked);
    }

    /**
     * @notice Check whether a wallet currently blocks incoming swap proposals.
     * @param owner Address to inspect.
     * @return True when swaps are blocked for the address.
     */
    function isSwapBlocked(address owner) external view returns (bool) {
        return swapBlocks[owner];
    }

    /* -------------------------------------------------------------------------- */
    /*                                View Helpers                                */
    /* -------------------------------------------------------------------------- */

    /**
     * @notice Checks whether an identical proposal is currently active.
     * @param proposer Address offering their NFT.
     * @param proposerTokenId Token id the proposer offers.
     * @param offeree Address targeted by the proposal.
     * @param offereeTokenId Token id requested from the offeree.
     * @return True when an active identical proposal already exists.
     */
    function hasActiveProposal(
        address proposer,
        uint256 proposerTokenId,
        address offeree,
        uint256 offereeTokenId
    ) external view returns (bool) {
        return activeProposalKeys[_proposalKey(proposer, proposerTokenId, offeree, offereeTokenId)];
    }

    /**
     * @notice Returns every currently active swap proposal.
     * @return list Array of active proposals.
     */
    function getActiveProposals() external view returns (SwapProposal[] memory list) {
        uint256 activeCount;
        for (uint256 i = 0; i < proposalCount; i++) {
            if (proposals[i].active) activeCount++;
        }

        list = new SwapProposal[](activeCount);
        uint256 cursor;
        for (uint256 i = 0; i < proposalCount; i++) {
            if (proposals[i].active) {
                list[cursor] = proposals[i];
                cursor++;
            }
        }
    }

    /**
     * @notice Returns proposals created or received by a wallet.
     * @param user Address to inspect.
     * @return created IDs initiated by the user.
     * @return received IDs targeting the user.
     */
    function getProposalsByUser(address user)
        external
        view
        returns (uint256[] memory created, uint256[] memory received)
    {
        created = creatorProposals[user];
        received = recipientProposals[user];
    }

    /**
     * @notice Retrieve a proposal by id with explicit return values.
     * @param proposalId Proposal identifier.
     * @return proposer Address that created the proposal.
     * @return proposerTokenId Offered token id.
     * @return offeree Targeted wallet.
     * @return offereeTokenId Requested token id.
     * @return active Whether the proposal remains active.
     */
    function getProposal(uint256 proposalId)
        external
        view
        proposalExists(proposalId)
        returns (
            address proposer,
            uint256 proposerTokenId,
            address offeree,
            uint256 offereeTokenId,
            bool active
        )
    {
        SwapProposal memory proposal = proposals[proposalId];
        return (
            proposal.proposer,
            proposal.proposerTokenId,
            proposal.offeree,
            proposal.offereeTokenId,
            proposal.active
        );
    }

    /* -------------------------------------------------------------------------- */
    /*                               Internal Helpers                             */
    /* -------------------------------------------------------------------------- */

    /// @dev Ensures both proposer and offeree still own the referenced tokens.
    function _ensureOwnerships(SwapProposal memory proposal) private view {
        require(
            nftContract.ownerOf(proposal.proposerTokenId) == proposal.proposer,
            "Proposer no longer owns token"
        );
        require(
            nftContract.ownerOf(proposal.offereeTokenId) == proposal.offeree,
            "Offeree no longer owns token"
        );
    }

    /// @dev Validates that both parties granted approval to the swap contract.
    function _ensureApprovals(SwapProposal memory proposal) private view {
        bool proposerApproved = (
            nftContract.getApproved(proposal.proposerTokenId) == address(this) ||
            nftContract.isApprovedForAll(proposal.proposer, address(this))
        );
        bool offereeApproved = (
            nftContract.getApproved(proposal.offereeTokenId) == address(this) ||
            nftContract.isApprovedForAll(proposal.offeree, address(this))
        );

        require(proposerApproved, "Proposer token not approved");
        require(offereeApproved, "Offeree token not approved");
    }

    /// @dev Cancels proposals that touch the swapped tokens to avoid stale trades.
    function _invalidateRelatedProposals(
        uint256 acceptedProposalId,
        uint256 proposerTokenId,
        uint256 offereeTokenId
    ) private {
        _invalidateByToken(acceptedProposalId, proposerTokenId);
        if (offereeTokenId != proposerTokenId) {
            _invalidateByToken(acceptedProposalId, offereeTokenId);
        }
    }

    /// @dev Iterates linked proposals for a token and marks them inactive.
    function _invalidateByToken(uint256 acceptedProposalId, uint256 tokenId) private {
        uint256[] storage linked = tokenProposals[tokenId];
        for (uint256 i = 0; i < linked.length; i++) {
            uint256 relatedId = linked[i];
            if (relatedId == acceptedProposalId) continue;

            SwapProposal storage related = proposals[relatedId];
            if (!related.active) continue;

            _deactivateProposal(relatedId);
            emit ProposalAutoDeclined(relatedId, tokenId);
        }
    }

    /// @dev Marks a proposal inactive and frees its duplicate guard.
    function _deactivateProposal(uint256 proposalId) private {
        SwapProposal storage proposal = proposals[proposalId];
        if (!proposal.active) return;

        proposal.active = false;
        bytes32 proposalKey = _proposalKey(
            proposal.proposer,
            proposal.proposerTokenId,
            proposal.offeree,
            proposal.offereeTokenId
        );
        activeProposalKeys[proposalKey] = false;
    }

    /// @dev Generates a unique key for a proposal direction.
    function _proposalKey(
        address proposer,
        uint256 proposerTokenId,
        address offeree,
        uint256 offereeTokenId
    ) private pure returns (bytes32) {
        return keccak256(abi.encodePacked(proposer, proposerTokenId, offeree, offereeTokenId));
    }
}

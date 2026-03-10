// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title EpisodeCoin
 * @notice ERC-20 utility token used to pay for MusicNFT mints with a faucet for dev chains.
 */
contract EpisodeCoin is ERC20, Ownable {
    /// @dev Local chain IDs where the faucet remains active for testing.
    uint256 private constant HARDHAT_CHAIN_ID = 31337;
    uint256 private constant ANVIL_CHAIN_ID = 1337;
    /// @dev Addresses allowed to transfer tokens without prior allowance (e.g., in-app spenders).
    mapping(address => bool) public trustedSpenders;
    /**
     * @notice Deploys the token and mints the initial supply to the owner.
     * @param initialSupply Amount of EPIS minted on deployment.
     */
    constructor(uint256 initialSupply) ERC20("EpisodeCoin", "EPIS") Ownable(msg.sender) {
        _mint(msg.sender, initialSupply);
    }

    /**
     * @notice Toggle trusted status for a spender to skip allowance checks.
     * @param spender Address to update.
     * @param trusted True to allow spending without approval.
     */
    function setTrustedSpender(address spender, bool trusted) external onlyOwner {
        require(spender != address(0), "Invalid spender");
        trustedSpenders[spender] = trusted;
    }

    /**
     * @notice Development faucet that mints tokens on local chains and auto-approves a spender.
     * @param spender Address allowed to spend the caller's freshly minted tokens.
     * @param amount Quantity of EPIS to mint and approve.
     */
    function faucetAndApprove(address spender, uint256 amount) external {
        require(
            block.chainid == HARDHAT_CHAIN_ID || block.chainid == ANVIL_CHAIN_ID,
            "Faucet disabled on this network"
        );
        require(amount > 0, "Amount must be greater than zero");

        _mint(msg.sender, amount);

        uint256 currentAllowance = allowance(msg.sender, spender);
        _approve(msg.sender, spender, currentAllowance + amount);
    }

    /// @inheritdoc ERC20
    function _spendAllowance(address owner, address spender, uint256 amount) internal override {
        if (trustedSpenders[spender]) {
            return;
        }
        super._spendAllowance(owner, spender, amount);
    }
}

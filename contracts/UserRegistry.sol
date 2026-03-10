// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

/**
 * @title UserRegistry
 * @notice Minimal username registry that lets each wallet claim a short, human-readable name.
 * @dev Enforces uniqueness by hashing names and tracking the owning wallet.
 */
contract UserRegistry {
    /// @notice Stores the username chosen by each wallet.
    mapping(address => string) public usernames;

    /// @dev Tracks which wallet owns a particular username hash to enforce uniqueness.
    mapping(bytes32 => address) private nameOwners;

    /**
     * @notice Emitted whenever a wallet registers or updates its username.
     * @param user Wallet that set the username.
     * @param name Username stored for the wallet.
     */
    event UsernameRegistered(address indexed user, string name);

    /**
     * @notice Resolve an active username to its current owner.
     * @param name Username to look up (1-31 characters).
     * @return owner Wallet that currently owns the username, or address(0) if unassigned.
     */
    function getAddressForUsername(string calldata name) external view returns (address owner) {
        string memory trimmed = _trim(name);
        bytes memory nameBytes = bytes(trimmed);
        if (nameBytes.length == 0 || nameBytes.length >= 32) {
            return address(0);
        }

        bytes32 nameHash = keccak256(nameBytes);
        owner = nameOwners[nameHash];
        // Guard against stale mappings by confirming the stored username still matches this hash.
        if (owner != address(0)) {
            bytes32 currentHash = keccak256(bytes(usernames[owner]));
            if (currentHash != nameHash) {
                return address(0);
            }
        }
    }

    /**
     * @notice Register or update the caller's username.
     * @param name The desired username (1-31 characters).
     */
    function setUsername(string calldata name) external {
        string memory trimmed = _trim(name);
        bytes memory nameBytes = bytes(trimmed);
        require(nameBytes.length > 0, "Name required");
        require(nameBytes.length < 32, "Name too long");

        bytes32 nameHash = keccak256(nameBytes);
        address currentOwner = nameOwners[nameHash];
        require(
            currentOwner == address(0) || currentOwner == msg.sender,
            "That username already exists. Please use another."
        );

        string memory currentName = usernames[msg.sender];
        if (bytes(currentName).length > 0) {
            bytes32 currentHash = keccak256(bytes(currentName));
            if (currentHash != nameHash) {
                delete nameOwners[currentHash];
            }
        }

        usernames[msg.sender] = trimmed;
        nameOwners[nameHash] = msg.sender;
        emit UsernameRegistered(msg.sender, trimmed);
    }

    /**
     * @notice Returns the stored username for a wallet.
     * @param user The wallet to query.
     */
    function getUsername(address user) external view returns (string memory) {
        return usernames[user];
    }

    /// @dev Removes leading/trailing spaces from calldata strings.
    function _trim(string calldata value) private pure returns (string memory) {
        bytes memory raw = bytes(value);
        uint256 start = 0;
        uint256 end = raw.length;
        while (start < raw.length && raw[start] == 0x20) {
            start++;
        }
        while (end > start && raw[end - 1] == 0x20) {
            end--;
        }

        bytes memory result = new bytes(end > start ? end - start : 0);
        for (uint256 i = 0; i < result.length; i++) {
            result[i] = raw[start + i];
        }
        return string(result);
    }
}

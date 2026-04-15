// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

interface IWrappedVaultToken {
    function mint(address to, uint256 amount) external;
    function burn(address from, uint256 amount) external;
}

contract BridgeMint is AccessControl {
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    IWrappedVaultToken public immutable wrappedToken;

    uint256 public burnNonce;
    mapping(uint256 => bool) public processedMintNonces;

    event Minted(address indexed user, uint256 amount, uint256 nonce);
    event Burned(address indexed user, uint256 amount, uint256 nonce);

    constructor(address admin, address wrappedTokenAddress) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        wrappedToken = IWrappedVaultToken(wrappedTokenAddress);
    }

    function mintWrapped(address user, uint256 amount, uint256 nonce) external onlyRole(RELAYER_ROLE) {
        require(!processedMintNonces[nonce], "mint nonce used");
        processedMintNonces[nonce] = true;

        wrappedToken.mint(user, amount);
        emit Minted(user, amount, nonce);
    }

    function burn(uint256 amount) external {
        require(amount > 0, "amount=0");
        uint256 nonce = ++burnNonce;
        wrappedToken.burn(msg.sender, amount);
        emit Burned(msg.sender, amount, nonce);
    }
}

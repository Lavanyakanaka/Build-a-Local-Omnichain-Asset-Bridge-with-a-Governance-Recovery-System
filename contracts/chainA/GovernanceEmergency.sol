// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

interface IBridgeLockEmergency {
    function emergencyPause() external;
}

contract GovernanceEmergency is AccessControl {
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    IBridgeLockEmergency public immutable bridgeLock;

    event BridgePausedByGovernance(address indexed caller);

    constructor(address admin, address bridgeLockAddress) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        bridgeLock = IBridgeLockEmergency(bridgeLockAddress);
    }

    function pauseBridge() external onlyRole(RELAYER_ROLE) {
        bridgeLock.emergencyPause();
        emit BridgePausedByGovernance(msg.sender);
    }
}

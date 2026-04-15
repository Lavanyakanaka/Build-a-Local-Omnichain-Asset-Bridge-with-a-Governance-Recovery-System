// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

interface IWrappedTokenVotes {
    function balanceOf(address account) external view returns (uint256);
}

contract GovernanceVoting is AccessControl {
    struct Proposal {
        bytes data;
        uint256 yesVotes;
        uint256 noVotes;
        uint256 deadline;
        bool executed;
    }

    uint256 public constant VOTING_PERIOD = 50;
    uint256 public proposalCount;

    IWrappedTokenVotes public immutable wrappedToken;
    mapping(uint256 => Proposal) public proposals;
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    event ProposalCreated(uint256 indexed proposalId, bytes data, uint256 deadline);
    event Voted(uint256 indexed proposalId, address indexed voter, bool support, uint256 weight);
    event ProposalPassed(uint256 indexed proposalId, bytes data);

    constructor(address admin, address wrappedTokenAddress) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        wrappedToken = IWrappedTokenVotes(wrappedTokenAddress);
    }

    function createProposal(bytes calldata data) external returns (uint256) {
        proposalCount += 1;
        uint256 proposalId = proposalCount;

        proposals[proposalId] = Proposal({
            data: data,
            yesVotes: 0,
            noVotes: 0,
            deadline: block.number + VOTING_PERIOD,
            executed: false
        });

        emit ProposalCreated(proposalId, data, block.number + VOTING_PERIOD);
        return proposalId;
    }

    function vote(uint256 proposalId, bool support) external {
        Proposal storage proposal = proposals[proposalId];
        require(proposal.deadline != 0, "invalid proposal");
        require(block.number <= proposal.deadline, "voting ended");
        require(!hasVoted[proposalId][msg.sender], "already voted");

        uint256 weight = wrappedToken.balanceOf(msg.sender);
        require(weight > 0, "no voting power");

        hasVoted[proposalId][msg.sender] = true;
        if (support) {
            proposal.yesVotes += weight;
        } else {
            proposal.noVotes += weight;
        }

        emit Voted(proposalId, msg.sender, support, weight);
    }

    function finalize(uint256 proposalId) external {
        Proposal storage proposal = proposals[proposalId];
        require(proposal.deadline != 0, "invalid proposal");
        require(block.number > proposal.deadline, "voting not ended");
        require(!proposal.executed, "already finalized");

        proposal.executed = true;

        if (proposal.yesVotes > proposal.noVotes) {
            emit ProposalPassed(proposalId, proposal.data);
        }
    }
}

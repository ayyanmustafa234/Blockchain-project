// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract LSCoin is ERC20 {
    uint256 public constant CLAIM_AMOUNT = 1_000 ether;
    uint256 public constant COOLDOWN = 1 days;
    mapping(address => uint256) public nextClaimAt;

    event Claimed(address indexed player, uint256 amount, uint256 nextClaimAt);

    constructor() ERC20("Los Santos Coin", "LSCOIN") {}

    function claim() external {
        require(block.timestamp >= nextClaimAt[msg.sender], "Faucet cooling down");
        uint256 next = block.timestamp + COOLDOWN;
        nextClaimAt[msg.sender] = next;
        _mint(msg.sender, CLAIM_AMOUNT);
        emit Claimed(msg.sender, CLAIM_AMOUNT, next);
    }
}

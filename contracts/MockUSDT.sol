// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title Test USDT for KUB Testnet (6 decimals, like real USDT). Never deploy to mainnet.
contract MockUSDT is ERC20 {
    mapping(address => uint256) public lastDrip;
    constructor() ERC20("Test USDT", "tUSDT") {}
    function decimals() public pure override returns (uint8) { return 6; }

    /// @notice 25 tUSDT once per hour per wallet.
    function faucet() external {
        require(block.timestamp >= lastDrip[msg.sender] + 1 hours, "wait 1 hour");
        lastDrip[msg.sender] = block.timestamp;
        _mint(msg.sender, 25 * 10 ** 6);
    }
}

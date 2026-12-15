// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title Records which Solana wallet belongs to which KUB wallet.
/// @notice The player signs a message with their Solana wallet; the game server checks the
///         ed25519 signature off-chain (the EVM can't cheaply) and writes the link here.
///         The game reads `solanaOf` / `perk` to unlock the Solana bonus.
contract SolanaLink is AccessControl {
    bytes32 public constant LINKER_ROLE = keccak256("LINKER_ROLE");

    mapping(address => string) public solanaOf;
    mapping(bytes32 => address) public kubOf;    // keccak(solana pubkey) => KUB address
    mapping(address => uint8) public perk;       // 0 none, 1 linked, 2 holds USDT on Solana

    event Linked(address indexed kub, string solana, uint8 perk);

    constructor(address admin) { _grantRole(DEFAULT_ADMIN_ROLE, admin); }

    function link(address kub, string calldata solana, uint8 perkLevel) external onlyRole(LINKER_ROLE) {
        require(perkLevel >= 1 && perkLevel <= 2, "perk");
        bytes32 h = keccak256(bytes(solana));
        address prev = kubOf[h];
        require(prev == address(0) || prev == kub, "Solana wallet linked to another player");
        if (bytes(solanaOf[kub]).length > 0) delete kubOf[keccak256(bytes(solanaOf[kub]))];
        solanaOf[kub] = solana;
        kubOf[h] = kub;
        perk[kub] = perkLevel;
        emit Linked(kub, solana, perkLevel);
    }
}

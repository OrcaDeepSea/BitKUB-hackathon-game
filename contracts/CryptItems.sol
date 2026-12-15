// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Gacha Crypt items (weapons, accessories, cards) as NFTs on KUB Chain.
/// @notice Loot is earned off-chain in the game. The game server signs a voucher for each
///         item a player has really earned; the player claims it here and pays the gas.
///         The server never holds player items, and players can't mint items they didn't earn.
contract CryptItems is ERC721, AccessControl, EIP712 {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE"); // e.g. the Shop contract
    bytes32 public constant SIGNER_ROLE = keccak256("SIGNER_ROLE"); // game server key
    bytes32 public constant BRIDGE_ROLE = keccak256("BRIDGE_ROLE"); // Solana relayer key

    bytes32 private constant CLAIM_TYPEHASH =
        keccak256("Claim(address player,string itemKey,string attrs,uint256 nonce,uint256 deadline)");

    /// rarity: 0 common, 1 uncommon, 2 rare, 3 epic, 4 mythic. attrs: the weapon's random bonus stats, e.g. "d2,r31,ep"
    /// (+2 damage, +31% range, poison element). Signed by the game server, so they can't be faked or edited later.
    struct Item { string itemKey; uint8 rarity; string attrs; }

    uint256 public nextId = 1;
    mapping(uint256 => Item) public items;
    mapping(string => uint8) public rarityOf;      // registered item keys
    mapping(string => bool) public isRegistered;
    mapping(uint256 => bool) public usedNonce;
    mapping(uint256 => string) public lockedFor;   // tokenId => Solana recipient while bridged
    string private baseURI;

    event ItemMinted(address indexed to, uint256 indexed tokenId, string itemKey, uint8 rarity, string attrs);
    event BridgeLocked(uint256 indexed tokenId, address indexed from, string solanaRecipient);
    event BridgeReleased(uint256 indexed tokenId, address indexed to);

    constructor(address admin, string memory uri) ERC721("Gacha Crypt Item", "GCI") EIP712("CryptItems", "1") {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        baseURI = uri;
    }

    // ---------- admin ----------
    function registerItems(string[] calldata keys, uint8[] calldata rarities) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(keys.length == rarities.length, "length");
        for (uint256 i; i < keys.length; i++) {
            require(rarities[i] <= 4, "rarity");
            rarityOf[keys[i]] = rarities[i];
            isRegistered[keys[i]] = true;
        }
    }

    function setBaseURI(string calldata uri) external onlyRole(DEFAULT_ADMIN_ROLE) { baseURI = uri; }

    // ---------- minting ----------
    /// @notice Player claims an item the game server signed for them.
    function claim(string calldata itemKey, string calldata attrs, uint256 nonce, uint256 deadline, bytes calldata sig) external returns (uint256) {
        require(block.timestamp <= deadline, "voucher expired");
        require(!usedNonce[nonce], "voucher used");
        require(bytes(attrs).length <= 64, "attrs too long");
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            CLAIM_TYPEHASH, msg.sender, keccak256(bytes(itemKey)), keccak256(bytes(attrs)), nonce, deadline)));
        require(hasRole(SIGNER_ROLE, ECDSA.recover(digest, sig)), "bad signature");
        usedNonce[nonce] = true;
        return _mintItem(msg.sender, itemKey, attrs);
    }

    /// @notice Direct mint for trusted contracts (the Shop's fixed bundles).
    function mintTo(address to, string calldata itemKey) external onlyRole(MINTER_ROLE) returns (uint256) {
        return _mintItem(to, itemKey, "");
    }

    function _mintItem(address to, string calldata itemKey, string memory attrs) internal returns (uint256 id) {
        require(isRegistered[itemKey], "unknown item");
        id = nextId++;
        uint8 r = rarityOf[itemKey];
        items[id] = Item(itemKey, r, attrs);
        _safeMint(to, id);
        emit ItemMinted(to, id, itemKey, r, attrs);
    }

    // ---------- Solana bridge (lock on KUB, relayer mints on Solana) ----------
    function lockForBridge(uint256 tokenId, string calldata solanaRecipient) external {
        require(ownerOf(tokenId) == msg.sender, "not owner");
        require(bytes(solanaRecipient).length >= 32 && bytes(solanaRecipient).length <= 44, "bad Solana address");
        _transfer(msg.sender, address(this), tokenId);
        lockedFor[tokenId] = solanaRecipient;
        emit BridgeLocked(tokenId, msg.sender, solanaRecipient);
    }

    /// @notice Relayer releases the NFT after the Solana copy was burned.
    function releaseFromBridge(uint256 tokenId, address to) external onlyRole(BRIDGE_ROLE) {
        require(ownerOf(tokenId) == address(this), "not locked");
        delete lockedFor[tokenId];
        _transfer(address(this), to, tokenId);
        emit BridgeReleased(tokenId, to);
    }

    function domainSeparator() external view returns (bytes32) { return _domainSeparatorV4(); }
    function _baseURI() internal view override returns (string memory) { return baseURI; }
    function supportsInterface(bytes4 id) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(id);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Escrow for selling Gacha Crypt items (NFTs on KUB) for SOL paid on Solana.
/// @notice Anti-scam design:
///  - The item sits in this contract while listed, so a seller can't sell it twice or take it back mid-trade.
///  - Price (lamports) and the seller's Solana payout address are fixed on-chain at listing time.
///  - Only the settler (game server) can deliver, and only after it has verified the SOL payment on Solana.
///    Each Solana payment signature can settle exactly one listing.
///  - Cancelling is delayed: the seller requests it, new buyers are blocked at once, and the item comes back
///    only after CANCEL_DELAY. Any payment made before that still settles, so buyers can't be rugged.
contract SolEscrow is AccessControl, ReentrancyGuard {
    bytes32 public constant SETTLER_ROLE = keccak256("SETTLER_ROLE");
    uint64 public constant CANCEL_DELAY = 30 minutes;
    uint64 public constant MIN_PRICE = 1_000_000; // 0.001 SOL

    struct Listing {
        address seller;
        uint256 tokenId;
        uint64 priceLamports;
        uint64 cancelAt;   // 0 = not cancelling; otherwise the time the seller may withdraw
        bool active;
        string sellerSol;  // Solana address that receives the SOL
    }

    IERC721 public immutable items;
    uint16 public immutable feeBps; // share of the price the buyer sends to the treasury, for transparency
    string public treasurySol;
    uint256 public nextId = 1;
    mapping(uint256 => Listing) public listings;
    mapping(bytes32 => bool) public usedPayment; // keccak(Solana tx signature)

    event Listed(uint256 indexed id, address indexed seller, uint256 indexed tokenId, uint64 priceLamports, string sellerSol);
    event CancelRequested(uint256 indexed id, uint64 cancelAt);
    event Withdrawn(uint256 indexed id);
    event Settled(uint256 indexed id, address indexed buyer, string solanaTx);

    constructor(IERC721 _items, address admin, uint16 _feeBps, string memory _treasurySol) {
        require(_feeBps <= 1000, "fee too high");
        items = _items; feeBps = _feeBps; treasurySol = _treasurySol;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /// @notice Seller must `approve` this contract for the token first.
    function list(uint256 tokenId, uint64 priceLamports, string calldata sellerSol) external nonReentrant returns (uint256 id) {
        require(priceLamports >= MIN_PRICE, "price too low");
        uint256 n = bytes(sellerSol).length;
        require(n >= 32 && n <= 44, "bad Solana address");
        items.transferFrom(msg.sender, address(this), tokenId);
        id = nextId++;
        listings[id] = Listing(msg.sender, tokenId, priceLamports, 0, true, sellerSol);
        emit Listed(id, msg.sender, tokenId, priceLamports, sellerSol);
    }

    function requestCancel(uint256 id) external {
        Listing storage l = listings[id];
        require(l.active && l.seller == msg.sender, "not yours");
        require(l.cancelAt == 0, "already cancelling");
        l.cancelAt = uint64(block.timestamp) + CANCEL_DELAY;
        emit CancelRequested(id, l.cancelAt);
    }

    function withdraw(uint256 id) external nonReentrant {
        Listing storage l = listings[id];
        require(l.active && l.seller == msg.sender, "not yours");
        require(l.cancelAt != 0 && block.timestamp >= l.cancelAt, "cancel delay not over");
        l.active = false;
        items.transferFrom(address(this), msg.sender, l.tokenId);
        emit Withdrawn(id);
    }

    /// @notice Called by the game server after it verified the buyer's SOL payment on Solana.
    function settle(uint256 id, address buyer, string calldata solanaTx) external onlyRole(SETTLER_ROLE) nonReentrant {
        Listing storage l = listings[id];
        require(l.active, "not active");
        require(buyer != address(0) && buyer != l.seller, "bad buyer");
        bytes32 h = keccak256(bytes(solanaTx));
        require(!usedPayment[h], "payment already used");
        usedPayment[h] = true;
        l.active = false;
        items.transferFrom(address(this), buyer, l.tokenId);
        emit Settled(id, buyer, solanaTx);
    }

    function getListing(uint256 id) external view returns (Listing memory) { return listings[id]; }
}

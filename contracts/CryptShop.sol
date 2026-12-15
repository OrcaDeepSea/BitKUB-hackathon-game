// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface ICryptItems { function mintTo(address to, string calldata itemKey) external returns (uint256); }

/// @title Fixed-price USDT shop: Season Pass and item bundles.
/// @notice Every product has fixed, published contents. Nothing sold for USDT is random:
///         card packs stay coin-only inside the game.
contract CryptShop is Ownable {
    using SafeERC20 for IERC20;

    struct Product { uint256 price; bool active; bool oncePerWallet; bool grantsPass; string[] itemKeys; }

    IERC20 public immutable usdt;
    ICryptItems public immutable items;
    address public treasury;
    uint256 public productCount;
    mapping(uint256 => Product) private products;
    mapping(uint256 => mapping(address => bool)) public bought;
    mapping(address => bool) public hasSeasonPass;

    event ProductSet(uint256 indexed id, uint256 price, bool active);
    event Purchased(address indexed buyer, uint256 indexed productId, uint256 price);

    constructor(IERC20 _usdt, ICryptItems _items, address _treasury, address owner_) Ownable(owner_) {
        usdt = _usdt; items = _items; treasury = _treasury;
    }

    function setProduct(uint256 id, uint256 price, bool active, bool once, bool pass, string[] calldata keys) external onlyOwner {
        if (id >= productCount) { require(id == productCount, "next id only"); productCount++; }
        Product storage p = products[id];
        p.price = price; p.active = active; p.oncePerWallet = once; p.grantsPass = pass;
        delete p.itemKeys;
        for (uint256 i; i < keys.length; i++) p.itemKeys.push(keys[i]);
        emit ProductSet(id, price, active);
    }

    function product(uint256 id) external view returns (Product memory) { return products[id]; }

    /// @notice Buyer must first approve this contract for the product price.
    function buy(uint256 id) external {
        Product storage p = products[id];
        require(p.active, "not on sale");
        if (p.oncePerWallet) { require(!bought[id][msg.sender], "already bought"); bought[id][msg.sender] = true; }
        usdt.safeTransferFrom(msg.sender, treasury, p.price);
        if (p.grantsPass) hasSeasonPass[msg.sender] = true;
        for (uint256 i; i < p.itemKeys.length; i++) items.mintTo(msg.sender, p.itemKeys[i]);
        emit Purchased(msg.sender, id, p.price);
    }
}

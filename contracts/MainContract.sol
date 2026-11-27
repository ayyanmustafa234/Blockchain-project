// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

contract MainContract is ERC721, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Strings for uint256;

    struct Deed {
        string name;
        string district;
        uint256 cityPrice;
    }
    struct Quote {
        uint256 id;
        string name;
        string district;
        uint256 cityPrice;
        uint256 askingPrice;
        address owner;
        string image;
    }

    IERC20 public immutable paymentToken;
    address private immutable treasury;
    Deed[] private deeds;
    mapping(uint256 => uint256) private asks;

    event Listed(uint256 indexed id, address indexed seller, uint256 price);
    event ListingCancelled(uint256 indexed id, address indexed seller);
    event Purchased(uint256 indexed id, address indexed buyer, address indexed seller, uint256 price);

    constructor(address coin) ERC721("Los Santos Property", "LSPROP") {
        require(coin.code.length > 0, "Token must be a contract");
        paymentToken = IERC20(coin);
        treasury = msg.sender;
        _seed("Sandy Shores Trailer", "Grand Senora Desert", 250);
        _seed("Paleto Bay Cabin", "Paleto Forest", 375);
        _seed("Downtown Loft", "Pillbox Hill", 550);
        _seed("Vespucci Beach House", "Vespucci Beach", 650);
        _seed("Vinewood Residence", "West Vinewood", 800);
        _seed("Del Perro Penthouse", "Del Perro", 950);
        _seed("Vinewood Hills Villa", "Vinewood Hills", 1250);
        _seed("Rockford Hills Mansion", "Rockford Hills", 1600);
    }

    function _seed(string memory name_, string memory district, uint256 coins) private {
        uint256 price = coins * 1 ether; // LSCOIN has 18 decimal places.
        deeds.push(Deed(name_, district, price));
        uint256 id = deeds.length;
        _mint(address(this), id);
        asks[id] = price;
    }

    function catalog() external view returns (Quote[] memory rows) {
        rows = new Quote[](deeds.length);
        for (uint256 i = 0; i < rows.length; i++) {
            Deed storage d = deeds[i];
            uint256 id = i + 1;
            rows[i] = Quote(id, d.name, d.district, d.cityPrice, asks[id], ownerOf(id), _image(id));
        }
    }

    function list(uint256 id, uint256 price) external {
        require(ownerOf(id) == msg.sender, "Owner only");
        require(price > 0, "Price must be positive");
        asks[id] = price;
        emit Listed(id, msg.sender, price);
    }

    function cancelListing(uint256 id) external {
        require(ownerOf(id) == msg.sender, "Owner only");
        require(asks[id] > 0, "Not listed");
        delete asks[id];
        emit ListingCancelled(id, msg.sender);
    }

    // Bind the order to both values shown on the buyer's screen.
    function buy(uint256 id, address expectedSeller, uint256 expectedPrice) external nonReentrant {
        address seller = ownerOf(id);
        uint256 price = asks[id];
        require(price != 0, "Not listed");
        require(seller == expectedSeller && price == expectedPrice, "Quote changed");
        require(msg.sender != seller, "Already yours");
        address payee = seller == address(this) ? treasury : seller;
        require(msg.sender != payee, "Treasury cannot buy city stock");
        require(paymentToken.balanceOf(msg.sender) >= price, "Insufficient LSCOIN");
        require(paymentToken.allowance(msg.sender, address(this)) >= price, "Approve LSCOIN first");

        delete asks[id];
        paymentToken.safeTransferFrom(msg.sender, payee, price);
        _safeTransfer(seller, msg.sender, id);
        emit Purchased(id, msg.sender, seller, price);
    }

    // Every transfer route passes here, including transfers by approved operators.
    function _update(address to, uint256 id, address auth) internal override returns (address from) {
        from = super._update(to, id, auth);
        require(from == address(0) || to != address(this), "Cannot return to city stock");
        if (asks[id] != 0) {
            delete asks[id];
            emit ListingCancelled(id, from);
        }
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        Deed storage d = deeds[id - 1];
        bytes memory json = abi.encodePacked(
            '{"name":"', d.name, '","description":"A numbered virtual deed from Los Santos Exchange.",',
            '"attributes":[{"trait_type":"District","value":"', d.district,
            '"},{"trait_type":"City price (LSCOIN)","value":', (d.cityPrice / 1 ether).toString(),
            '}],"image":"', _image(id), '"}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    // Original screen-print illustrations. Every deed carries its art on chain.
    function _image(uint256 id) private pure returns (string memory) {
        string[8] memory ink = [string("fb996d"), "9ee2c7", "bc97fc", "87d6ef",
            "ec92bc", "e6b36f", "a9b5ff", "f18c84"];
        string[8] memory roofs = [
            string("M26 124h16V87h96v37h25V98h55v26h40v25H26z"),
            "M26 145l72-78 46 49 34-40 64 69z",
            "M46 146V78h40v68h13V49h54v97h12V86h53v60z",
            "M30 135l59-49 51 36 44-51 67 52v23H30z",
            "M38 146V91l51-28 45 28v55h8V91h76v55z",
            "M58 146V96h27V78h30V60h26V42h40v104z",
            "M34 146V99l48-33 50 27h81v18h29v35z",
            "M34 146V86h32v19h37V63l27-17 28 17v42h36V86h31v60z"
        ];
        bytes memory scene = abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160">',
            '<rect width="280" height="160" fill="#26203b"/><circle cx="202" cy="59" r="39" fill="#',
            ink[id-1], '"/><path d="M0 111l54-34 41 20 53-30 72 36 60-26v83H0z" fill="#55425f"/>',
            '<path d="', roofs[id-1], '" fill="#171420"/><path d="M0 145h280v15H0z" fill="#171420"/>',
            '<path d="M0 151h280M20 156h90" stroke="#', ink[id-1], '"/></svg>'
        );
        return string.concat("data:image/svg+xml;base64,", Base64.encode(scene));
    }
}

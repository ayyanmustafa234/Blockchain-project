# Los Santos Exchange

A virtual property market for MG3012 Blockchain Technology for Business, BSFT semester 5, Fall 2026. Eight illustrated deeds represent different corners of Los Santos. Players claim a daily allowance, buy from the city, resell a deed or give it to another wallet. The skyline, property silhouettes and deed metadata were created for this project. The project has no affiliation with Rockstar Games.

## How to play

1. Connect MetaMask and approve the switch to Ethereum Sepolia. The header shows your account, network and LSCOIN balance. Before connection the storefront shows the eight launch properties as a labelled preview.
2. Select **Claim coins** to receive 1,000 LSCOIN. The next claim opens 86,400 seconds after that wallet's last successful claim.
3. Choose **Buy property**. The first confirmation grants the exchange an allowance for the displayed price. After the approval is mined, confirm the purchase. An existing sufficient allowance skips the approval step.
4. In **My portfolio**, select **List for sale** and enter a positive price. A listed deed also appears in **Player listings**. Use **Edit price** or **Cancel listing** before it sells.
5. A second player can buy the listing. **Transfer** gifts a deed to another address and automatically clears its listing. The portfolio follows the NFT's current owner.

## Tools and contract design

Solidity 0.8.26 compiles the `^0.8.20` sources. The stack uses OpenZeppelin Contracts 5.4.0, Hardhat 2.29.1, ethers 6.17.0, MetaMask, Etherscan API V2 and a plain HTML/CSS/JavaScript frontend. Google Fonts supplies Archivo Black, Barlow Condensed and DM Sans. The app uses Sepolia ETH for gas and LSCOIN for property prices. There is no backend or frontend build step.

**MainContract function count.** Five new public/external entry points, including the compiler-generated payment-token getter. Counting the ERC-721 metadata override gives six. The constructor and internal helpers have no callable public selectors.

| Entry point | Purpose |
|---|---|
| `paymentToken()` | Returns the immutable LSCOIN address. |
| `catalog()` | Returns all eight IDs, names, districts, city prices, current asks, owners and SVG images in one read. The portfolio filters this bounded result by owner. |
| `buy(id, expectedSeller, expectedPrice)` | Checks both quote values, balance and allowance. Settles the token payment and transfers the deed atomically. |
| `list(id, price)` | The owner opens or reprices a listing. Prices use 18-decimal token units. |
| `cancelListing(id)` | The owner withdraws a live listing. |
| `tokenURI(id)` | ERC-721 override returning Base64 JSON with embedded SVG, district and original city price. |

ERC-721 supplies `ownerOf`, `balanceOf`, `safeTransferFrom` and standard NFT approval methods. The exchange holds the initial stock. The deployment wallet receives initial-sale proceeds and cannot buy that stock from itself. Resale proceeds go directly to the seller. The fixed supply and small catalog make a single portfolio read practical. The marketplace uses OpenZeppelin's reentrancy guard and safe token operations. Any transfer passes through the ownership-update hook, which clears outstanding offers. A failed purchase reverts the payment, listing change and NFT transfer together.

**LSCoin** is a separate ERC-20 contract named Los Santos Coin. Its custom faucet method is `claim()`. The getters `CLAIM_AMOUNT()`, `COOLDOWN()` and `nextClaimAt(wallet)` expose its rules. Normal ERC-20 methods include `balanceOf`, `approve`, `allowance` and `transferFrom`. The cooldown applies independently to each address, so one person can use additional wallets. This is a game currency on a test network.

**Events.** The faucet emits `Claimed`. The exchange emits `Listed`, `ListingCancelled` and `Purchased`. Standard token transfers also emit `Transfer`. For a city purchase, the seller field in `Purchased` is the inventory contract and the LSCOIN transfer shows the treasury as payee.

## Launch properties

| ID | Deed | District | City price in LSCOIN |
|---|---|---|---:|
| 1 | Sandy Shores Trailer | Grand Senora Desert | 250 |
| 2 | Paleto Bay Cabin | Paleto Forest | 375 |
| 3 | Downtown Loft | Pillbox Hill | 550 |
| 4 | Vespucci Beach House | Vespucci Beach | 650 |
| 5 | Vinewood Residence | West Vinewood | 800 |
| 6 | Del Perro Penthouse | Del Perro | 950 |
| 7 | Vinewood Hills Villa | Vinewood Hills | 1,250 |
| 8 | Rockford Hills Mansion | Rockford Hills | 1,600 |

## Local setup and tests

Install Node.js 22 LTS (22.10 or later within 22.x) or 24 LTS and Git. In PowerShell, open the folder containing `package.json` and run the following. Use `npm.cmd` if PowerShell blocks `npm.ps1`.

```powershell
npm.cmd install
npm.cmd run compile
npm.cmd test
```

The 12 tests deploy fresh contracts to Hardhat's in-memory network. They check the faucet at its exact time boundary, initial inventory, metadata, spending permissions, initial and secondary payments, re-pricing, cancellation, transfers by owners and operators, and rejection of invalid transfers and stale quotes. Local tests work without any wallet secret. The compiler comes from the pinned npm dependency.

## Sepolia deployment

Use a dedicated test wallet. Never commit a private key, send anyone a recovery phrase, or use an account holding real funds. Fund the deployer and demonstration wallets with Sepolia ETH. Use different accounts for the treasury and the first buyer.

```powershell
Copy-Item .env.example .env
notepad .env
```

Fill `SEPOLIA_RPC_URL` with your complete Ethereum Sepolia HTTPS endpoint, `DEPLOYER_PRIVATE_KEY` with the test deployer's account key and `ETHERSCAN_API_KEY` with your Etherscan key. Keep `.env` local. Then run:

```powershell
npm.cmd run deploy:sepolia
npm.cmd run verify:sepolia
npm.cmd start
```

Open **http://localhost:5500**. The deploy script prints both addresses and transaction hashes and writes the public addresses into the top of `frontend/script.js` and the table below. Verification reads those same addresses and passes the LSCOIN address as the exchange constructor argument. If Etherscan has not indexed the deployment, wait and rerun **verification only**. First-time installation, CDN loading, wallet services and verification need internet access. In VS Code, another serving option is **Open Folder → frontend/index.html → right-click → Open with Live Server** with the Live Server extension installed.

**Network:** Ethereum Sepolia, chain ID 11155111. The deployment table is filled automatically on a successful public deployment.

<!-- deployment:start -->
| Contract | Sepolia address | Source | Transaction |
|---|---|---|---|
| LSCoin | 0x0BFaA10FF98DddBce44d7c610721C66fd5795C68 | [Contract](https://sepolia.etherscan.io/address/0x0BFaA10FF98DddBce44d7c610721C66fd5795C68#code) | [Deployment](https://sepolia.etherscan.io/tx/0xaa0d78ccd5e384f73546f4c136705c350e6a6bbde8cc2786c663c5e308755744) |
| MainContract | 0x29e0993cF70574529D9776aDd9f8f227A5DA73C5 | [Contract](https://sepolia.etherscan.io/address/0x29e0993cF70574529D9776aDd9f8f227A5DA73C5#code) | [Deployment](https://sepolia.etherscan.io/tx/0x9f44c5db01a2682254ad8bdecfe1857447d3edc387bb473c4a0938bde6f1338c) |
<!-- deployment:end -->

## Project files and art

- `contracts/LSCoin.sol` and `contracts/MainContract.sol` implement the currency, property deeds and exchange.
- `frontend/index.html`, `script.js` and `style.css` implement the storefront and original skyline.
- `scripts/deploy.js` and `hardhat.config.js` handle deployments, compilation and verification.
- `test/exchange.js` contains the contract suite. `screenshots/` holds your actual demo evidence.
- To use your own licensed photos on the website, create `frontend/images/`, add your file and change the top-level setting to e.g. `localArt: { "1": "images/trailer.webp" }` in `frontend/script.js`. The built-in art is the fallback. The on-chain NFT keeps its original SVG.

## Screenshots and demo evidence

Save evidence from the actual Sepolia deployment in `screenshots/`. Keep private keys, recovery phrases and RPC URLs out of all screenshots and recordings.

| Suggested file | What to capture |
|---|---|
| `01-tests.png` | Terminal showing compile success and all 12 passing tests. |
| `02-verified.png` | Verified source and address for the exchange. Use a second image for LSCOIN. |
| `03-wallet-faucet.png` | Sepolia badge, player address, 1,000 LSCOIN and the active countdown immediately after claiming. |
| `04-purchase.png` | City purchase confirmed, the buyer's balance and the deed under My portfolio. Keep the approval and purchase transaction links. |
| `05-player-market.png` | The player's listing and asking price, followed by the second player's purchase or a cancellation. |
| `06-transfer.png` | Transfer transaction and recipient's portfolio after the gift. |
| `07-mobile.png` | Narrow layout showing the wallet header and property cards. |

## Team

| Member | Roll number |
|---|---|
| Ayyan Mustafa | 24i-5587 |

Add confirmed collaborators here before submission if applicable. The course allows up to three students.

## Submission

Submit the final ZIP on Google Classroom with the GitHub repository URL and both Sepolia contract addresses. Include screenshots or an accessible demo-video link. Bring the deployed app, verified contract tabs and a funded player wallet to the 2–3 minute live demonstration. Deadline **29 November 2026, 23:59 PKT**.

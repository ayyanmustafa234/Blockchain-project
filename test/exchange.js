const assert = require("node:assert/strict");
const { ethers, network } = require("hardhat");
const units = n => ethers.parseUnits(String(n), 18);

describe("Los Santos Exchange", function () {
  let bank, alice, bob, carol, coin, market, city, trailer;
  const first = 1n;
  const price = units(250);

  beforeEach(async function () {
    [bank, alice, bob, carol] = await ethers.getSigners();
    coin = await ethers.deployContract("LSCoin");
    await coin.waitForDeployment();
    market = await ethers.deployContract("MainContract", [await coin.getAddress()]);
    await market.waitForDeployment();
    city = await market.getAddress();
    trailer = market.connect(alice);
  });

  async function fund(wallet) {
    await (await coin.connect(wallet).claim()).wait();
  }
  async function approve(wallet, amount) {
    await (await coin.connect(wallet).approve(city, amount)).wait();
  }
  async function acquire() {
    await fund(alice); await approve(alice, price);
    return (await trailer.buy(first, city, price)).wait();
  }
  async function row() { return (await market.catalog())[0]; }
  function event(receipt, contract, name) {
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== contract.target.toLowerCase()) continue;
      const parsed = contract.interface.parseLog(log);
      if (parsed?.name === name) return Array.from(parsed.args);
    }
    assert.fail(name + " event missing");
  }
  const rejects = (call, pattern) => assert.rejects(call, pattern);

  it("pairs the currency and seeds eight unique, purchasable deeds", async function () {
    assert.equal(await market.paymentToken(), coin.target);
    assert.equal(await coin.name(), "Los Santos Coin");
    assert.equal(await coin.symbol(), "LSCOIN");
    assert.equal(await coin.decimals(), 18n);
    assert.equal(await market.name(), "Los Santos Property");
    const rows = await market.catalog();
    assert.equal(rows.length, 8);
    assert.equal(await market.balanceOf(city), 8n);
    assert.equal(new Set(rows.map(r => r.image)).size, 8);
    assert.equal(new Set(rows.map(r => r.cityPrice)).size, 8);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      assert.equal(r.id, BigInt(i + 1)); assert.equal(r.owner, city);
      assert.equal(r.askingPrice, r.cityPrice); assert.ok(r.cityPrice > 0n);
    }
  });
  it("rejects a non-contract token address", async function () {
    await rejects(ethers.deployContract("MainContract",[alice.address]), /Token must be a contract/);
  });
  it("returns standard metadata with a decodable original image", async function () {
    const r = await row(), uri = await market.tokenURI(first);
    assert.ok(uri.startsWith("data:application/json;base64,"));
    const meta = JSON.parse(Buffer.from(uri.split(",")[1],"base64"));
    assert.equal(meta.name,r.name); assert.equal(meta.attributes[0].value,r.district);
    assert.equal(meta.attributes[1].value,250); assert.equal(meta.image,r.image);
    assert.match(Buffer.from(meta.image.split(",")[1],"base64").toString(), /^<svg.*<\/svg>$/);
    await rejects(market.tokenURI(9), /ERC721NonexistentToken/);
  });
  it("mints independently and unlocks at exactly the next 24-hour boundary", async function () {
    const receipt = await (await coin.connect(alice).claim()).wait();
    const at = BigInt((await ethers.provider.getBlock(receipt.blockNumber)).timestamp);
    const next = at + 86400n;
    assert.deepEqual(event(receipt,coin,"Claimed"),[alice.address,units(1000),next]);
    assert.equal(await coin.nextClaimAt(alice.address),next);
    await fund(bob);
    await network.provider.send("evm_setNextBlockTimestamp",[Number(next - 1n)]);
    await rejects(coin.connect(alice).claim(),/Faucet cooling down/);
    await network.provider.send("evm_setNextBlockTimestamp",[Number(next)]);
    await fund(alice); assert.equal(await coin.balanceOf(alice.address),units(2000));
    assert.equal(await coin.totalSupply(),units(3000));
  });
  it("settles a city purchase, consumes allowance and updates the portfolio", async function () {
    const receipt = await acquire();
    assert.deepEqual(event(receipt,market,"Purchased"),[first,alice.address,city,price]);
    assert.equal(await coin.balanceOf(bank.address),price);
    assert.equal(await coin.balanceOf(alice.address),units(750));
    assert.equal(await coin.allowance(alice.address,city),0n);
    assert.equal(await market.ownerOf(first),alice.address);
    assert.equal(await market.balanceOf(alice.address),1n);
    assert.equal((await row()).askingPrice,0n);
  });
  it("rejects insufficient funds, missing allowance, treasury self-payment and ETH", async function () {
    await rejects(trailer.buy(first,city,price),/Insufficient LSCOIN/);
    await fund(alice); await approve(alice,price-1n);
    await rejects(trailer.buy(first,city,price),/Approve LSCOIN first/);
    await rejects(market.buy(first,city,price),/Treasury cannot buy city stock/);
    await approve(alice,price);
    await rejects(trailer.buy(first,city,price,{value:1n}),/non-payable|nonpayable|revert/i);
    assert.equal((await row()).askingPrice,price);
    assert.equal(await market.ownerOf(first),city);
  });
  it("allows only the owner to list, reprice or cancel a positive ask", async function () {
    await acquire();
    await rejects(market.connect(bob).list(first,price),/Owner only/);
    await rejects(trailer.list(first,0),/Price must be positive/);
    const listed = await (await trailer.list(first,units("400.5"))).wait();
    assert.deepEqual(event(listed,market,"Listed"),[first,alice.address,units("400.5")]);
    await (await trailer.list(first,units(420))).wait();
    assert.equal((await row()).askingPrice,units(420));
    await rejects(market.connect(bob).cancelListing(first),/Owner only/);
    const cancelled = await (await trailer.cancelListing(first)).wait();
    assert.deepEqual(event(cancelled,market,"ListingCancelled"),[first,alice.address]);
    await rejects(trailer.cancelListing(first),/Not listed/);
    await rejects(market.connect(bob).buy(first,alice.address,units(420)),/Not listed/);
  });
  it("pays a player directly on resale and rejects an owner's self-purchase", async function () {
    await acquire(); const sale = units(400);
    await (await trailer.list(first,sale)).wait();
    await rejects(trailer.buy(first,alice.address,sale),/Already yours/);
    await fund(bob); await approve(bob,sale);
    await (await market.connect(bob).buy(first,alice.address,sale)).wait();
    assert.equal(await coin.balanceOf(alice.address),units(1150));
    assert.equal(await coin.balanceOf(bob.address),units(600));
    assert.equal(await coin.balanceOf(bank.address),price);
    assert.equal(await market.ownerOf(first),bob.address);
    assert.equal((await row()).askingPrice,0n);
  });
  it("honours the exact seller and price the buyer saw", async function () {
    await acquire(); await fund(carol); await approve(carol,units(700));
    await (await trailer.list(first,units(400))).wait();
    await (await trailer.list(first,units(450))).wait();
    await rejects(market.connect(carol).buy(first,alice.address,units(400)),/Quote changed/);
    await (await trailer.safeTransferFrom(alice.address,bob.address,first)).wait();
    await (await market.connect(bob).list(first,units(450))).wait();
    await rejects(market.connect(carol).buy(first,alice.address,units(450)),/Quote changed/);
    assert.equal(await coin.balanceOf(carol.address),units(1000));
  });
  it("transfers a listed deed as a gift and clears both the listing and old portfolio", async function () {
    await acquire(); await (await trailer.list(first,price)).wait();
    await (await trailer.safeTransferFrom(alice.address,bob.address,first)).wait();
    assert.equal((await row()).owner,bob.address); assert.equal((await row()).askingPrice,0n);
    assert.equal(await market.balanceOf(alice.address),0n);
    assert.equal(await coin.balanceOf(alice.address),units(750));
  });
  it("clears offers after an approved operator uses inherited transferFrom", async function () {
    await acquire(); await (await trailer.list(first,price)).wait();
    await (await trailer.approve(carol.address,first)).wait();
    await (await market.connect(carol).transferFrom(alice.address,bob.address,first)).wait();
    assert.equal(await market.ownerOf(first),bob.address); assert.equal((await row()).askingPrice,0n);
    assert.equal(await market.getApproved(first),ethers.ZeroAddress);
  });
  it("preserves ownership and ask when an invalid transfer reverts", async function () {
    await acquire(); await (await trailer.list(first,price)).wait();
    await rejects(market.connect(bob).transferFrom(alice.address,bob.address,first),/ERC721InsufficientApproval/);
    await rejects(trailer.transferFrom(alice.address,city,first),/Cannot return to city stock/);
    await rejects(trailer.safeTransferFrom(alice.address,coin.target,first),/ERC721InvalidReceiver/);
    await rejects(trailer.safeTransferFrom(alice.address,ethers.ZeroAddress,first),/ERC721InvalidReceiver/);
    assert.equal((await row()).askingPrice,price); assert.equal(await market.ownerOf(first),alice.address);
  });
});

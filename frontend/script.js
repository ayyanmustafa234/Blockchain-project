// deploy.js fills these public addresses after a successful Sepolia deployment.
const CONFIG = {
  coinAddress: "0x0BFaA10FF98DddBce44d7c610721C66fd5795C68",
  exchangeAddress: "0x29e0993cF70574529D9776aDd9f8f227A5DA73C5",
  localArt: {},
  chainId: "0xaa36a7",
  rpc: "https://ethereum-sepolia-rpc.publicnode.com",
  explorer: "https://sepolia.etherscan.io"
};

const COIN_ABI = [
  "function claim()", "function nextClaimAt(address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)"
];
const MARKET_ABI = [
  "function paymentToken() view returns (address)",
  "function catalog() view returns (tuple(uint256 id,string name,string district,uint256 cityPrice,uint256 askingPrice,address owner,string image)[])",
  "function buy(uint256,address,uint256)", "function list(uint256,uint256)", "function cancelListing(uint256)",
  "function safeTransferFrom(address,address,uint256)",
  "error ERC721InvalidReceiver(address)", "error ERC721NonexistentToken(uint256)"
];

// The disconnected catalogue is labelled as a preview. Connected quotes always come from the chain.
const preview = [
  ["Sandy Shores Trailer", "Grand Senora Desert", 250, "#fb996d", "M32 143V92h106v31h18V98h61v45z"],
  ["Paleto Bay Cabin", "Paleto Forest", 375, "#9ee2c7", "M24 145l70-77 49 50 36-39 64 66z"],
  ["Downtown Loft", "Pillbox Hill", 550, "#bc97fc", "M42 145V81h43v64h15V49h53v96h14V85h54v60z"],
  ["Vespucci Beach House", "Vespucci Beach", 650, "#87d6ef", "M26 145v-12l61-50 56 37 42-49 63 49v25z"],
  ["Vinewood Residence", "West Vinewood", 800, "#ec92bc", "M31 145V94l56-34 51 34v51h10V91h76v54z"],
  ["Del Perro Penthouse", "Del Perro", 950, "#e6b36f", "M56 145V96h31V77h27V59h29V42h36v103z"],
  ["Vinewood Hills Villa", "Vinewood Hills", 1250, "#a9b5ff", "M31 145v-44l50-38 53 29h83v15h26v38z"],
  ["Rockford Hills Mansion", "Rockford Hills", 1600, "#f18c84", "M31 145V84h33v17h40V62l28-17 27 17v39h37V84h30v61z"]
].map(([name, district, price, color, roof], i) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160"><rect width="280" height="160" fill="#26203b"/><circle cx="202" cy="59" r="39" fill="'+color+'"/><path d="M0 111l54-34 41 20 53-30 72 36 60-26v83H0z" fill="#55425f"/><path d="'+roof+'M0 145h280v15H0z" fill="#171420"/><path d="M0 151h280" stroke="'+color+'"/></svg>';
  return { id: i + 1, name, district, askingPrice: BigInt(price) * 10n ** 18n, image: "data:image/svg+xml," + encodeURIComponent(svg) };
});

const $ = id => document.getElementById(id);
const injected = window.ethereum?.providers?.find(p => p.isMetaMask) || window.ethereum;
let session = null, generation = 0, connecting = false, busy = false, reading = false;
let deeds = [], nextClaim = 0, blockClock = 0, observedAt = 0, chosen = null;
const same = (a,b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const short = a => a.slice(0,6) + "…" + a.slice(-4);
function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function coins(value) {
  const n = BigInt(value), unit = 10n ** 18n;
  const fraction = (n % unit).toString().padStart(18,"0").replace(/0+$/,"");
  return (n / unit).toLocaleString("en-US") + (fraction ? "." + fraction : "");
}
function toast(message, type, hash) {
  const el = element("div", message, "toast " + type);
  if (hash && /^0x[0-9a-f]{64}$/i.test(hash)) {
    const a = element("a", "Etherscan ↗");
    a.href = CONFIG.explorer + "/tx/" + hash;
    a.target = "_blank"; a.rel = "noopener noreferrer"; el.append(a);
  }
  $("toasts").append(el);
  if (type !== "pending") setTimeout(() => el.remove(), 14000);
  return el;
}
function friendly(e) {
  const message = [e.reason, e.shortMessage, e.info?.error?.message, e.message].filter(Boolean).join(" ");
  if (e.code === 4001 || e.code === "ACTION_REJECTED" || /user (denied|rejected)/i.test(message)) return "Request declined in the wallet.";
  if (/insufficient funds|intrinsic transaction cost/i.test(message)) return "You need Sepolia ETH for gas.";
  if (/ERC721InvalidReceiver/.test(message)) return "That contract cannot receive this NFT.";
  if (/cooling down/i.test(message)) return "The faucet is cooling down. Check the countdown.";
  if (/network changed|wrong network/i.test(message)) return "Switch MetaMask to Ethereum Sepolia and reconnect.";
  return e.reason || e.shortMessage || e.info?.error?.message || e.message || "Request failed. Try again.";
}
function actionButton(label, fn, disabled = false, quiet = false) {
  const b = element("button", label, quiet ? "quiet" : "");
  b.type = "button"; b.disabled = disabled; b.onclick = fn; return b;
}
function card(d, kind) {
  const el = element("article", undefined, "card"), art = element("div", undefined, "art");
  const image = element("img"); image.alt = ""; image.loading = "lazy";
  image.onerror = () => { image.onerror = null; image.src = d.image; };
  image.src = CONFIG.localArt[String(d.id)] || d.image;
  art.append(image, element("span", "Deed " + String(d.id).padStart(2,"0"), "lot"));
  const info = element("div", undefined, "details");
  info.append(element("p", d.district, "district"), element("h3", d.name));
  const price = element("p", d.askingPrice > 0n ? coins(d.askingPrice) + " " : "Unlisted", "price");
  if (d.askingPrice > 0n) price.append(element("small", "LSCOIN"));
  info.append(price);
  const actions = element("div", undefined, "actions");
  if (kind === "portfolio") {
    actions.append(actionButton(d.askingPrice ? "Edit price" : "List for sale", () => openDialog("list",d), busy));
    if (d.askingPrice) actions.append(actionButton("Cancel listing", () => openDialog("cancel",d), busy, true));
    actions.append(actionButton("Transfer", () => openDialog("transfer",d), busy, true));
  } else if (!session) {
    actions.append(actionButton("Connect to buy", () => connect(true), connecting));
  } else {
    const mine = same(d.owner,session.account);
    actions.append(actionButton(mine ? "Your listing" : "Buy property", () => openDialog("buy",d), busy || mine));
  }
  info.append(actions); el.append(art,info); return el;
}
function section(key, rows, empty) {
  const previewLabel = key === "market" && !session ? " · preview" : "";
  $(key+"Count").textContent = rows.length + (rows.length === 1 ? " deed" : " deeds") + previewLabel;
  $(key+"Grid").replaceChildren(...(rows.length ? rows.map(d => card(d,key)) : [element("p", empty, "empty")]));
}
function render() {
  section("market", session ? deeds.filter(d => same(d.owner, CONFIG.exchangeAddress)) : preview, "All city deeds have sold. Check player listings.");
  section("resale", deeds.filter(d => !same(d.owner, CONFIG.exchangeAddress) && d.askingPrice > 0n), session ? "No player listings at this block." : "Connect to see live player listings.");
  section("portfolio", deeds.filter(d => same(d.owner, session?.account)), session ? "Your wallet owns no deeds yet." : "Connect your wallet to see your deeds.");
  tick();
}
function tick() {
  const now = blockClock + Math.floor((Date.now() - observedAt) / 1000);
  const left = Math.max(0, nextClaim - now);
  $("claim").disabled = !session || busy || left > 0;
  const clock = [Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n => String(n).padStart(2,"0")).join(":");
  $("clock").textContent = !session ? "Connect to check eligibility" : left ? "Next claim in " + clock : "Ready to claim";
}
function reset() {
  generation++; session = null; deeds = []; nextClaim = 0;
  if ($("actionDialog").open) $("actionDialog").close();
  $("balance").textContent = "—"; $("address").textContent = "Wallet disconnected";
  $("connect").textContent = "Connect wallet"; $("network").textContent = "Offline";
  $("notice").textContent = "Browsing the original eight deeds. Connect for live ownership and prices.";
  render();
}
async function snapshot(s) {
  const block = await s.provider.getBlock("latest");
  const at = {blockTag:block.number};
  const [rows,balance,next] = await Promise.all([s.market.catalog(at),s.coin.balanceOf(s.account,at),s.coin.nextClaimAt(s.account,at)]);
  return {rows,balance,next,block};
}
function paint(data) {
  deeds = Array.from(data.rows); nextClaim = Number(data.next);
  blockClock = data.block.timestamp; observedAt = Date.now();
  $("balance").textContent = coins(data.balance);
  $("notice").textContent = "Live on Sepolia · block " + data.block.number.toLocaleString("en-US");
  render();
}
async function refresh() {
  if (!session || reading) return;
  const s = session; reading = true;
  try { const data = await snapshot(s); if (session === s) paint(data); }
  catch (e) { if (session === s) $("notice").textContent = "Refresh failed. Showing last confirmed block. " + friendly(e); }
  finally { reading = false; }
}
async function connect(prompt) {
  if (connecting) return;
  if (!window.ethers || !injected) {
    const msg = !window.ethers ? "ethers.js could not load. Check your internet connection and refresh." : "Install MetaMask or open this site in the MetaMask mobile browser.";
    $("notice").textContent = msg; if (prompt) toast(msg,"error"); return;
  }
  connecting = true; reset(); const version = generation;
  $("connect").disabled = true;
  try {
    const accounts = await injected.request({method:prompt ? "eth_requestAccounts" : "eth_accounts"});
    if (!accounts.length) return;
    const getChain = () => injected.request({method:"eth_chainId"});
    if ((await getChain()).toLowerCase() !== CONFIG.chainId) {
      $("network").textContent = "Wrong network";
      if (!prompt) { $("notice").textContent = "Click Connect wallet to switch to Ethereum Sepolia."; return; }
      const switchRequest = {method:"wallet_switchEthereumChain",params:[{chainId:CONFIG.chainId}]};
      try { await injected.request(switchRequest); }
      catch (e) {
        if (Number(e.code) !== 4902 && Number(e.data?.originalError?.code) !== 4902) throw e;
        await injected.request({method:"wallet_addEthereumChain",params:[{chainId:CONFIG.chainId,chainName:"Sepolia",nativeCurrency:{name:"Sepolia Ether",symbol:"ETH",decimals:18},rpcUrls:[CONFIG.rpc],blockExplorerUrls:[CONFIG.explorer]}]});
        await injected.request(switchRequest);
      }
    }
    if ((await getChain()).toLowerCase() !== CONFIG.chainId) throw Error("Wrong network");
    const provider = new ethers.BrowserProvider(injected, undefined, {cacheTimeout:-1});
    const signer = await provider.getSigner();
    const account = await signer.getAddress();
    $("network").textContent = "Sepolia"; $("address").textContent = account; $("connect").textContent = short(account);
    if (![CONFIG.coinAddress,CONFIG.exchangeAddress].every(a => ethers.isAddress(a) && !same(a,ethers.ZeroAddress))) throw Error("Sepolia addresses are missing. Run npm run deploy:sepolia, then reload this page.");
    const codes = await Promise.all([provider.getCode(CONFIG.coinAddress), provider.getCode(CONFIG.exchangeAddress)]);
    if (codes.includes("0x")) throw Error("No contract at a configured Sepolia address. Check CONFIG.");
    const market = new ethers.Contract(CONFIG.exchangeAddress,MARKET_ABI,signer), coin = new ethers.Contract(CONFIG.coinAddress,COIN_ABI,signer);
    if (!same(await market.paymentToken(),CONFIG.coinAddress)) throw Error("The configured contracts are not paired.");
    const s = {provider,signer,account,market,coin};
    const data = await snapshot(s);
    const currentAccounts = await injected.request({method:"eth_accounts"});
    if (version !== generation || !same(currentAccounts[0],account) || (await getChain()).toLowerCase() !== CONFIG.chainId) throw Error("Wallet changed. Reconnect.");
    session = s; paint(data);
  } catch (e) {
    $("notice").textContent = friendly(e);
    if (prompt) toast(friendly(e),"error");
  } finally { connecting = false; $("connect").disabled = busy; render(); }
}
function openDialog(type,d) {
  if (!session || busy) return;
  chosen = {type,d,session};
  const titles = {buy:"Buy property",list:"List for sale",cancel:"Cancel listing",transfer:"Transfer deed"};
  const notes = {buy:"Price: " + coins(d.askingPrice) + " LSCOIN. Approve the exact price if prompted, then confirm the purchase.",list:"Choose the price a buyer will pay in LSCOIN.",cancel:"The deed stays in your portfolio.",transfer:"The recipient receives the deed for free. An existing listing closes automatically."};
  $("dialogTitle").textContent = titles[type]; $("dialogNote").textContent = notes[type]; $("dialogLot").textContent = d.name;
  const input = $("entry"), needsInput = type === "list" || type === "transfer";
  input.hidden = !needsInput; $("fieldLabel").hidden = !needsInput;
  $("fieldLabel").textContent = type === "list" ? "Asking price (LSCOIN)" : "Recipient address";
  input.inputMode = type === "list" ? "decimal" : "text";
  input.value = type === "list" && d.askingPrice ? ethers.formatUnits(d.askingPrice,18) : "";
  $("formError").textContent = ""; $("confirm").textContent = titles[type];
  $("actionDialog").showModal();
}
async function checkWallet(s) {
  const [chain, accounts] = await Promise.all([injected.request({method:"eth_chainId"}),injected.request({method:"eth_accounts"})]);
  if (s !== session || chain.toLowerCase() !== CONFIG.chainId || !same(accounts[0],s.account)) throw Error("Wallet changed. Reconnect.");
}
async function send(s, label, submit) {
  await checkWallet(s);
  const notice = toast(label + " · confirm in wallet","pending");
  let tx;
  try {
    tx = await submit(); notice.remove();
    const pending = toast(label + " · pending","pending",tx.hash);
    try {
      let receipt;
      try { receipt = await tx.wait(); }
      catch (e) {
        if (e.code !== "TRANSACTION_REPLACED" || e.cancelled) throw e;
        receipt = e.receipt;
      }
      if (!receipt || receipt.status !== 1) throw Error("Transaction did not succeed.");
      toast(label + " · confirmed","success",receipt.hash);
    } finally { pending.remove(); }
  } catch (e) { e.txHash = e.receipt?.hash || tx?.hash; throw e; }
  finally { notice.remove(); }
}
async function run(s, action) {
  if (!s || busy) return;
  busy = true; $("connect").disabled = true; render();
  try { await action(); }
  catch (e) { toast(friendly(e),"error",e.txHash); }
  finally { busy = false; $("connect").disabled = connecting; await refresh(); render(); }
}
$("actionForm").onsubmit = event => {
  event.preventDefault();
  const {type,d,session:s} = chosen;
  let value;
  try {
    const raw = $("entry").value.trim();
    if (type === "list") {
      if (!/^\d+(?:\.\d{1,18})?$/.test(raw)) throw Error("Enter a positive price with up to 18 decimal places.");
      value = ethers.parseUnits(raw,18);
      if (value === 0n || value > ethers.MaxUint256) throw Error("Price is outside the supported range.");
    }
    if (type === "transfer") {
      if (!ethers.isAddress(raw)) throw Error("Enter a valid Ethereum address.");
      value = ethers.getAddress(raw);
      if ([ethers.ZeroAddress,s.account,CONFIG.exchangeAddress].some(a => same(a,value))) throw Error("Choose a different recipient wallet.");
    }
  } catch(e) { $("formError").textContent = friendly(e); return; }
  $("actionDialog").close();
  run(s, async () => {
    if (type === "buy") {
      if (await s.coin.balanceOf(s.account) < d.askingPrice) throw Error("Insufficient LSCOIN. Claim coins or choose a cheaper deed.");
      if (await s.coin.allowance(s.account,CONFIG.exchangeAddress) < d.askingPrice) {
        await send(s,"Approve LSCOIN",() => s.coin.approve(CONFIG.exchangeAddress,d.askingPrice));
      }
      await send(s,"Buy deed",() => s.market.buy(d.id,d.owner,d.askingPrice));
    } else if (type === "list") await send(s,"Set listing",() => s.market.list(d.id,value));
    else if (type === "cancel") await send(s,"Cancel listing",() => s.market.cancelListing(d.id));
    else await send(s,"Transfer deed",() => s.market.safeTransferFrom(s.account,value,d.id));
  });
};
$("claim").onclick = () => {
  const s = session;
  run(s,async () => {
    await send(s,"Claim LSCOIN",() => s.coin.claim());
    $("claim").classList.add("celebrate"); setTimeout(() => $("claim").classList.remove("celebrate"),850);
  });
};
$("dismiss").onclick = () => $("actionDialog").close();
$("connect").onclick = () => connect(true);
function walletChanged() {
  if (!connecting) { reset(); connect(false); }
}
injected?.on?.("accountsChanged",walletChanged);
injected?.on?.("chainChanged",walletChanged);
injected?.on?.("disconnect",() => { reset(); $("notice").textContent = "Wallet disconnected. Reconnect to trade."; });
setInterval(tick,1000);
setInterval(() => { if (!busy && !document.hidden) refresh(); },15000);
render();
connect(false);

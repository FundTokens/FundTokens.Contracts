# Atomic buy and mint for fixed-basket v1

This reference client composes Guanaco v1 and Cauldron v0 purchases with a fixed-basket
inflow. The published builders and contracts are unchanged. Run from fund-tokens-contracts
with Yarn 4.

```sh
yarn vitest run atomicMint atomicWallet atomicQuote atomicDiscovery builders.test.ts
yarn tsx scripts/atomic-mint/demo.ts
```

Open http://127.0.0.1:4297/ for six synthetic scenarios. The simulator uses an isolated
MockNetworkProvider and disposable keys. It caches only the results shown on screen.
It never connects to a wallet or submits a mainnet transaction.

To inspect live GUA liquidity without a wallet, run the read-only preview.

```sh
yarn tsx scripts/atomic-mint/preview.ts 742a7585d0d5cb35b2a45d26425e23b059b72e82d7036dd97e85da5ab57a8d6c 100 10000
```

## Client integration

Use the existing trusted network provider, approved fund definition and connected
wallet. Pass a single token-aware P2PKH address and selected inputs for that address.
Only plain BCH and fungible basket assets are supported. Amounts are bigint satoshis
or token base units. The client keeps custody of wallet keys and manages the session.

```ts
const plan = await compareMints({
    provider, system, fund, units, address, inputs, maxDebit, maxNetworkFee,
});
// Show plan.debit, feeSats, treasury, purchases, split and expires before requesting approval.
// Call only after the user approves this specific preview and the wallet session is unchanged.
const signedHex = await requestVerifiedSignature(plan, wc => wallet.signTransaction(wc));
```

The callback receives the CashScript WalletConnect object with broadcast disabled.
Use the client's BCH serialization for bch_signTransaction. The callback must return
signedTransaction as raw transaction hex. Wallet inputs require compressed P2PKH
keys and Schnorr signatures committing to all outputs (0x41 or 0x61). A pending
or successful request blocks a second prompt for the same plan. Discovery errors
abort the comparison so a retry starts with new snapshots.
Verification compares all bytes except the
wallet unlocking scripts, runs the BCH 2026 VM and rechecks unspent inputs. The host
retains its final review and broadcast controls. Discard the plan on errors, account
or network changes, cancellation or expiry (60 seconds). Never submit an unchecked
wallet response. The transport and actual wallet support for custom pool unlockers
still need testing in the production client.

The adapter buys only missing quantities and returns token change. Guanaco inputs
come first, followed by Cauldron. Each pool keeps its output index. The inflow and
wallet outputs precede the reversed Guanaco treasury tail. The network fee targets
1 sat/B with Schnorr placeholders. A dust remainder increases the network fee. The
wallet debit is selected input BCH less BCH returned to the wallet, including BCH
on token outputs. The split counts pool deposits only.

## Scope and limits

Discovery reads mainnet category data from api.guanaco.fi without sending wallet
addresses. It checks snapshot continuity and pool locks, retries a changed snapshot
once and fails on incomplete data after ten pages. The provider independently checks
selected UTXOs. Quotes compare individual pools, pairs sampled within their feasible
ranges among six large pools per protocol, and proportional allocations across up to
64 pools ordered by price or capacity. These are bounded estimates. The final selection
compares actual unsigned transaction debits across successful combined and single-venue
plans. It does not guarantee a global optimum. No private routing service is needed.

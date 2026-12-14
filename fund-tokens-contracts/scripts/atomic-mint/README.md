# Atomic purchases for fixed-basket v1

Local integration example for the FundTokens client. It does not change a contract, the
published builders or wallet signing. Run from fund-tokens-contracts with Yarn 4.

```sh
yarn vitest run atomicMint atomicQuote builders.test.ts
yarn tsx scripts/atomic-mint/preview.ts 742a7585d0d5cb35b2a45d26425e23b059b72e82d7036dd97e85da5ab57a8d6c 100 10000
```

The preview reads public mainnet data only. Amounts are base units. It rejects partial
snapshots (over 1,000 pools per category), unsupported versions and mismatched locks.
The indexer sees the requested category. No wallet addresses are sent to it.

1. Calculate each missing asset after accounting for wallet token inputs. Compare exact
   output purchases per category. This sample checks single pools and two-pool splits
   in 1% steps among the six largest BCH reserves per protocol. It estimates marginal
   byte fees at 1 sat/B. It is not an optimizer or a final wallet quote.
2. Pass the selected purchases and a pool cost cap (including treasury payments) to
   compose with an empty builder. The provider must support locking-bytecode UTXO
   lookup. The adapter checks live reserves and adds matching pool inputs and outputs.
3. In the callback add the inflow, user funding inputs, fund receipt and any token
   change. Do not add BCH change or sign. The adapter adds mirrored treasury outputs
   and places BCH change before them. Discard the builder after any error.
4. Before production use the host must compare complete serialized transactions,
   validate asset deficits, wallet outputs, total debit, fee limits and network, simulate
   final bytes and require explicit wallet approval. Refresh after a spent input.
   Test the wallet signing flow with custom unlockers. The mock tests exercise BCH
   consensus with disposable keys only. See atomicMint.test.ts for the complete example.

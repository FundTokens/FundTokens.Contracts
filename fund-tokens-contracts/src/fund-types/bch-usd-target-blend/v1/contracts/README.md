# BCH/USD Target Blend v1 contracts

In design: these are drafts, and fund creation and the remaining system contracts are not
written yet ([design](../../../../../../docs/agents/bch-usd-target-blend/v1/DESIGN.md)).
`yarn build:contracts` compiles the sources (`*.cash`) into `../artifacts/` (JSON plus a typed
`as const` module and an index). The published package leaves those artifacts out.

Once released, these contracts are frozen. A contract change ships as a new version
directory (`../../v2/`) with its own contracts, builders and tests.

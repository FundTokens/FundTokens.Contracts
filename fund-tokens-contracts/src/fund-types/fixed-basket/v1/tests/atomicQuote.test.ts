import { expect, it } from 'vitest';
import { generateWallet } from '@test-utils/wallet.js';
import { randomCategory, randomUtxo } from '@test-utils/random.js';
import { compare } from '../../../../../scripts/atomic-mint/compare.js';
import { poolLock, type Terms } from '../../../../../scripts/atomic-mint/pools.js';

it('uses both protocols only when the sampled split beats single pools', () => {
    const category = randomCategory();
    const owner = generateWallet().pubKeyHashHex;
    const make = (t: Terms) => ({ ...t, utxo: randomUtxo({
        lockingBytecode: poolLock(t), satoshis: 10000000n, token: { category, amount: 10000n },
    }) });
    const pools = [make({ owner, protocol: 'guanaco', version: 'v1', feeLevel: 2 }),
        make({ owner, protocol: 'cauldron', version: 'v0', feeLevel: null })];
    const result = compare(pools, category, 5000n)!;
    expect(result.purchases.map(p => p.pool.protocol)).toEqual(['guanaco', 'cauldron']);
    expect(result.purchases.reduce((n,p) => n + p.units, 0n)).toBe(5000n);
    for (const pool of pools) expect(result.estimatedSats).toBeLessThan(compare([pool], category, 5000n)!.estimatedSats);
    expect(compare(pools, category, 1n)?.purchases).toHaveLength(1);
    expect(compare(pools, category, 20000n)).toBeUndefined();
});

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

function fixture(amount: bigint, satoshis = 100000n) {
    const terms: Terms = { owner: generateWallet().pubKeyHashHex, protocol: 'guanaco', version: 'v1', feeLevel: 0 };
    return { ...terms, utxo: randomUtxo({ lockingBytecode: poolLock(terms), satoshis,
        token: { category: randomCategory(), amount } }) };
}

it('finds the only possible split between percentage samples', () => {
    const a = fixture(4n), b = fixture(998n);
    const category = b.utxo.token.category = a.utxo.token.category;
    expect(compare([a, b], category, 1000n)?.purchases.map(p => p.units)).toEqual([3n, 997n]);
});

it('continues past an unaffordable pool without ignoring invalid locks', () => {
    const a = fixture(101n, 100000000000000n), b = fixture(200n);
    const category = b.utxo.token.category = a.utxo.token.category;
    expect(compare([a, b], category, 100n)?.purchases[0].pool).toBe(b);
    expect(() => compare([b, b], category, 100n)).toThrow('Duplicate pool');
    a.utxo.lockingBytecode = b.utxo.lockingBytecode;
    expect(() => compare([a, b], category, 100n)).toThrow('Invalid pool');
});

it('covers a deficit requiring three pools', () => {
    const pools = [fixture(10n), fixture(10n), fixture(10n)];
    const category = randomCategory();
    for (const p of pools) p.utxo.token.category = category;
    const plan = compare(pools, category, 27n);
    expect(plan?.purchases.map(p => p.units)).toEqual([9n, 9n, 9n]);
});

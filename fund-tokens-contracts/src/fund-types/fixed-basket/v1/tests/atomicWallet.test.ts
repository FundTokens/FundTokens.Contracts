import { expect, it, beforeAll, vi } from 'vitest';
import { randomUtxo } from '@test-utils/random.js';
import { compareMints, prepareMint, requestVerifiedSignature } from '../../../../../scripts/atomic-mint/mint.js';
import { sandbox } from '../../../../../scripts/atomic-mint/mock.js';

let demo: Awaited<ReturnType<typeof sandbox>>;
beforeAll(async () => { demo = await sandbox(); });

it('verifies the signed bytes and rejects changes to the approved outputs', async () => {
    const plan = await prepareMint(demo.request);
    expect(plan.split.guanaco).toBeGreaterThan(0n);
    expect(plan.split.cauldron).toBeGreaterThan(0n);
    const signed = await demo.sign(plan);
    expect(await plan.verifySigned(signed)).toBe(true);
    await expect(requestVerifiedSignature(plan, async () => { throw Error('Cancelled'); })).rejects.toThrow('Cancelled');
    expect(await requestVerifiedSignature(plan, async request => {
        expect(request.broadcast).toBe(false);
        return { signedTransaction: signed };
    })).toBe(signed);
    await expect(plan.verifySigned(signed.slice(0,-8) + '01000000')).rejects.toThrow(/differs/);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(plan.expires);
    try { await expect(plan.signingRequest()).rejects.toThrow(/expired/); }
    finally { clock.mockRestore(); }
});

it('uses partial balances, returns excess and skips discovery for covered assets', async () => {
    const { a, b, provider, request } = demo;
    const funds = (category: string, amount: bigint) => provider.addUtxo(request.address,
        randomUtxo({ satoshis: 1000n, token: { category, amount } }));
    const loadPools = vi.fn(request.loadPools!);
    const inputs = [...request.inputs, funds(a, 1100n), funds(b, 300n)];
    const plan = await prepareMint({ ...request, inputs, loadPools });
    expect(loadPools.mock.calls).toEqual([[b]]);
    expect(plan.purchases.reduce((n,p) => n + p.units, 0n)).toBe(200n);
    expect(await plan.verifySigned(await demo.sign(plan))).toBe(true);
    const covered = await prepareMint({ ...request, inputs: [...inputs, funds(b, 200n)], loadPools });
    expect(covered.purchases).toHaveLength(0);
    expect(loadPools).toHaveBeenCalledTimes(1);
    expect(await covered.verifySigned(await demo.sign(covered))).toBe(true);
});

it('enforces wallet-wide fees and debit independently of the pool budget', async () => {
    await expect(prepareMint({ ...demo.request, maxDebit: 200000n })).rejects.toThrow(/debit/);
    await expect(prepareMint({ ...demo.request, maxNetworkFee: 1n })).rejects.toThrow(/fee/i);
});

it('compares complete debit against both venues from one discovery per category', async () => {
    const loadPools = vi.fn(demo.request.loadPools!);
    const best = await compareMints({ ...demo.request, loadPools });
    expect(loadPools).toHaveBeenCalledTimes(2);
    for (const protocol of ['guanaco', 'cauldron']) {
        const single = await prepareMint({ ...demo.request,
            loadPools: async c => demo.pools.filter(p => p.protocol === protocol && p.utxo.token?.category === c) });
        expect(best.debit).toBeLessThan(single.debit);
    }
    expect(await best.verifySigned(await demo.sign(best))).toBe(true);
});

it('does not start a second wallet prompt while the first is pending', async () => {
    const plan = await prepareMint(demo.request);
    const signedTransaction = await demo.sign(plan);
    const sign = vi.fn(async () => ({ signedTransaction }));
    const results = await Promise.allSettled([requestVerifiedSignature(plan, sign), requestVerifiedSignature(plan, sign)]);
    expect(sign).toHaveBeenCalledTimes(1);
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
});

it('does not mix snapshots when discovery fails during comparison', async () => {
    const loadPools = vi.fn(demo.request.loadPools!).mockRejectedValueOnce(Error('Stale index'));
    await expect(compareMints({ ...demo.request, loadPools })).rejects.toThrow('Stale index');
    expect(loadPools).toHaveBeenCalledTimes(1);
});

it('does not present a stale quote after switching networks', async () => {
    const plan = await prepareMint(demo.request);
    const previous = demo.provider.network;
    try {
        demo.provider.network = 'mainnet';
        await expect(plan.signingRequest()).rejects.toThrow(/network/i);
    } finally { demo.provider.network = previous; }
});

it('rejects a wallet response without a commitment to all outputs', async () => {
    const plan = await prepareMint(demo.request);
    const signed = await demo.sign(plan);
    const { binToHex, hexToBin, decodeTransactionUnsafe, encodeTransaction } = await import('@bitauth/libauth');
    const tx = decodeTransactionUnsafe(hexToBin(signed));
    tx.inputs.at(-1)!.unlockingBytecode[65] = 0x42;
    await expect(plan.verifySigned(binToHex(encodeTransaction(tx)))).rejects.toThrow('Unsupported wallet signature');
});

it('rejects a spent pool after approval and protects the preview from mutation', async () => {
    const plan = await prepareMint(demo.request);
    const signed = await demo.sign(plan);
    const spent = plan.purchases[0].pool.utxo;
    expect(() => { plan.purchases[0].units = 1n; }).toThrow();
    const read = demo.provider.getUtxosForLockingBytecode.bind(demo.provider);
    const spy = vi.spyOn(demo.provider, 'getUtxosForLockingBytecode').mockImplementation(async lock =>
        (await read(lock)).filter(u => u.txid !== spent.txid || u.vout !== spent.vout));
    try { await expect(plan.verifySigned(signed)).rejects.toThrow('Inputs changed'); }
    finally { spy.mockRestore(); }
});

import { expect, it, vi } from 'vitest';
import { generateWallet } from '@test-utils/wallet.js';
import { randomCategory } from '@test-utils/random.js';
import { discover } from '../../../../../scripts/atomic-mint/discovery.js';
import { poolLock } from '../../../../../scripts/atomic-mint/pools.js';

it('checks a complete snapshot and rejects bad data before comparing prices', async () => {
    const category = randomCategory();
    const terms = { owner: generateWallet().pubKeyHashHex, protocol: 'guanaco', version: 'v1', feeLevel: 2 } as const;
    const row = { ...terms, category, txid: randomCategory(), vout: 1, satoshis: '10000',
        tokenAmount: '100', lockingBytecode: poolLock(terms) };
    const page = { network: 'mainnet', state: 'live', offset: 0, total: 1, pools: [row] };
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    try {
        fetchMock.mockResolvedValueOnce(Response.json(page));
        expect((await discover(category))[0].utxo.token?.amount).toBe(100n);
        const first = { ...page, total: 2, snapshot: randomCategory() };
        const second = { ...first, offset: 1, pools: [{ ...row, txid: randomCategory() }] };
        fetchMock.mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(new Response(null, { status: 409 }))
            .mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(second));
        expect(await discover(category)).toHaveLength(2);
        expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain('offset=1&snapshot=' + first.snapshot);
        fetchMock.mockResolvedValueOnce(Response.json(first))
            .mockResolvedValueOnce(Response.json({ ...second, snapshot: randomCategory() }));
        await expect(discover(category)).rejects.toThrow(/snapshot/);
        for (const bad of [
            { network: 'chipnet' }, { state: 'stale' }, { total: 2 }, { pools: [row, row], total: 2 },
            { pools: [{ ...row, tokenAmount: '9223372036854775808' }] },
            { pools: [{ ...row, category: randomCategory() }] }, { pools: [{ ...row, feeLevel: 1 }] },
        ]) {
            fetchMock.mockResolvedValueOnce(Response.json({ ...page, ...bad }));
            await expect(discover(category)).rejects.toThrow(/snapshot|Invalid pool/);
        }
    } finally {
        fetchMock.mockRestore();
    }
});

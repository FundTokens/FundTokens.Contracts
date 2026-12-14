import { validatePool, type Pool, type Terms } from './pools.js';

type Row = Terms & {
    category: string; txid: string; vout: number; lockingBytecode: string;
    satoshis: string; tokenAmount: string;
};
const id = /^[a-f0-9]{64}$/;
const amount = /^[1-9][0-9]{0,18}$/;

// Bounded one-page prototype. Never silently return partial liquidity.
export async function discover(category: string): Promise<Pool[]> {
    if (typeof category !== 'string' || !id.test(category)) throw Error('Invalid category');
    const response = await fetch('https://api.guanaco.fi/v1/pools?category=' + category + '&limit=1000',
        { signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (!response.ok) throw Error('Pool data unavailable');
    const page = await response.json() as Record<string, unknown>;
    if (!page || page.network !== 'mainnet' || page.state !== 'live' || page.offset !== 0 ||
        !Array.isArray(page.pools) || page.pools.length !== page.total || page.total > 1000) {
        throw Error('Incomplete or stale pool snapshot');
    }
    const seen = new Set<string>();
    return page.pools.map((r: Row) => {
        if (!r || typeof r !== 'object') throw Error('Invalid pool snapshot');
        const key = r.txid + ':' + r.vout;
        if (r.category !== category || typeof r.txid !== 'string' || !id.test(r.txid) ||
            !Number.isInteger(r.vout) || r.vout < 0 || r.vout > 0xffffffff || seen.has(key) ||
            typeof r.satoshis !== 'string' || typeof r.tokenAmount !== 'string' ||
            !amount.test(r.satoshis) || !amount.test(r.tokenAmount)) {
            throw Error('Invalid pool snapshot');
        }
        seen.add(key);
        const terms: Terms = r.protocol === 'guanaco'
            ? { protocol: r.protocol, version: r.version, feeLevel: r.feeLevel, owner: r.owner }
            : { protocol: r.protocol, version: r.version, feeLevel: r.feeLevel, owner: r.owner };
        const pool: Pool = { ...terms, utxo: {
            txid: r.txid, vout: r.vout, lockingBytecode: r.lockingBytecode,
            satoshis: BigInt(r.satoshis), token: { category, amount: BigInt(r.tokenAmount) },
        } };
        validatePool(pool);
        return pool;
    });
}

import { validatePool, type Pool, type Terms } from './pools.js';

type Row = Terms & {
    category: string; txid: string; vout: number; lockingBytecode: string;
    satoshis: string; tokenAmount: string;
};
const id = /^[a-f0-9]{64}$/;
const amount = /^[1-9][0-9]{0,18}$/;

// Never mix pages from different snapshots. Retry once if the snapshot changes.
export async function discover(category: string): Promise<Pool[]> {
    if (typeof category !== 'string' || !id.test(category)) throw Error('Invalid category');
    const url = 'https://api.guanaco.fi/v1/pools?category=' + category + '&limit=1000';
    const signal = AbortSignal.timeout(15000);
    for (let attempt = 0; attempt < 2; attempt++) {
        const rows: Row[] = [];
        let snapshot: string | undefined;
        let total: number | undefined;
        for (let i = 0; i < 10; i++) {
            const suffix = snapshot ? '&offset=' + rows.length + '&snapshot=' + snapshot : '';
            const response = await fetch(url + suffix, { signal, redirect: 'error', cache: 'no-store' });
            if (response.status === 409) break;
            if (!response.ok) throw Error('Pool data unavailable');
            const page = await response.json() as Record<string, unknown>;
            if (!page || page.network !== 'mainnet' || page.state !== 'live' || page.offset !== rows.length ||
                !Array.isArray(page.pools) || page.pools.length > 1000 ||
                typeof page.total !== 'number' || !Number.isSafeInteger(page.total) || page.total > 10000 ||
                (total !== undefined && total !== page.total) || (snapshot && page.snapshot !== snapshot)) {
                throw Error('Invalid pool snapshot');
            }
            total = page.total;
            rows.push(...page.pools);
            if (rows.length === total) return parseRows(rows, category);
            if (!page.pools.length || rows.length > total || typeof page.snapshot !== 'string' || !id.test(page.snapshot)) {
                throw Error('Incomplete pool snapshot');
            }
            snapshot = page.snapshot;
        }
    }
    throw Error('Unstable or incomplete pool snapshot');
}

function parseRows(rows: Row[], category: string): Pool[] {
    const seen = new Set<string>();
    return rows.map((r: Row) => {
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

import { quote, Unfillable, validatePool, type Pool, type Purchase } from './pools.js';

// Compare single pools, pairs and capacity-weighted baskets. This is a bounded heuristic.
// The host should compare final serialized costs including change and wallet inputs.
export function compare(pools: Pool[], category: string, demand: bigint) {
    if (typeof demand !== 'bigint' || demand <= 0n) throw Error('Expected positive amount');
    const candidates = pools.filter(p => p.utxo.token?.category === category && p.utxo.token.amount > 1n);
    const seen = new Set<string>();
    for (const pool of candidates) {
        validatePool(pool);
        const key = pool.utxo.txid + ':' + pool.utxo.vout;
        if (seen.has(key)) throw Error('Duplicate pool');
        seen.add(key);
    }
    let best: { purchases: Purchase[]; estimatedSats: bigint } | undefined;
    const cache = new Map<Pool, Map<bigint, bigint>>();
    function consider(purchases: Purchase[]) {
        let estimatedSats = 0n;
        for (const p of purchases) {
            if (p.units <= 0n || p.units >= p.pool.utxo.token!.amount) return;
            try {
                const amounts = cache.get(p.pool) ?? new Map<bigint, bigint>();
                let sats = amounts.get(p.units);
                if (sats === undefined) {
                    const { cost, bytes } = quote(p);
                    sats = cost + BigInt(bytes);
                    amounts.set(p.units, sats);
                    cache.set(p.pool, amounts);
                }
                estimatedSats += sats;
            } catch (error) {
                if (error instanceof Unfillable) return;
                throw error;
            }
        }
        if (!best || estimatedSats < best.estimatedSats) best = { purchases, estimatedSats };
    }
    for (const pool of candidates) consider([{ pool, units: demand }]);
    const largest = (protocol: Pool['protocol']) => candidates.filter(p => p.protocol === protocol)
        .sort((a, b) => Number(b.utxo.satoshis - a.utxo.satoshis)).slice(0, 6);
    const shortlist = [...largest('guanaco'), ...largest('cauldron')];
    for (const [index, g] of shortlist.entries()) for (const c of shortlist.slice(index + 1)) {
        // The only feasible split may lie between percentage samples.
        const low = demand >= c.utxo.token!.amount ? demand - c.utxo.token!.amount + 1n : 1n;
        const high = demand < g.utxo.token!.amount ? demand - 1n : g.utxo.token!.amount - 1n;
        if (low > high) continue;
        const samples = new Set([low, high]);
        for (let i = 1n; i < 100n; i++) samples.add(low + (high - low) * i / 100n);
        for (const units of samples) {
            consider([{ pool: g, units }, { pool: c, units: demand - units }]);
        }
    }
    // Include every venue in price order. Try progressively deeper baskets so
    // a purchase can succeed even if no pair has enough token inventory.
    const sorted = [...candidates].sort((a, b) => {
        const delta = a.utxo.satoshis * b.utxo.token!.amount - b.utxo.satoshis * a.utxo.token!.amount;
        return delta < 0n ? -1 : delta > 0n ? 1 : 0;
    });
    const deepest = [...sorted].sort((a,b) => Number(b.utxo.token!.amount - a.utxo.token!.amount));
    for (const list of [sorted, deepest]) {
        let capacity = 0n;
        for (const [i, pool] of list.slice(0, 64).entries()) {
            capacity += pool.utxo.token!.amount - 1n;
            if (capacity < demand || i < 1) continue;
            let left = demand;
            let available = capacity;
            const basket: Purchase[] = [];
            for (const p of list.slice(0, i + 1)) {
                const reserve = p.utxo.token!.amount - 1n;
                const units = (left * reserve + available / 2n) / available;
                if (units) basket.push({ pool: p, units });
                left -= units;
                available -= reserve;
            }
            if (!left) consider(basket);
        }
    }
    return best;
}

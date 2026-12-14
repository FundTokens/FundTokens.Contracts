import { quote, type Pool, type Purchase } from './pools.js';

// Reference comparison only. Sample proportional splits alongside every single pool.
// The host should compare final serialized costs including change and wallet inputs.
export function compare(pools: Pool[], category: string, demand: bigint) {
    if (demand <= 0n) throw Error('Expected positive amount');
    const candidates = pools.filter(p => p.utxo.token?.category === category && p.utxo.token.amount > 1n);
    let best: { purchases: Purchase[]; estimatedSats: bigint } | undefined;
    function consider(purchases: Purchase[]) {
        let estimatedSats = 0n;
        for (const p of purchases) {
            if (p.units <= 0n || p.units >= p.pool.utxo.token!.amount) return;
            // Approximate additional input, pool output and (for Guanaco) treasury at 1 sat/B.
            estimatedSats += quote(p).cost + (p.pool.protocol === 'guanaco' ? 280n : 190n);
        }
        if (!best || estimatedSats < best.estimatedSats) best = { purchases, estimatedSats };
    }
    for (const pool of candidates) consider([{ pool, units: demand }]);
    const largest = (protocol: Pool['protocol']) => candidates.filter(p => p.protocol === protocol)
        .sort((a, b) => Number(b.utxo.satoshis - a.utxo.satoshis)).slice(0, 6);
    const shortlist = [...largest('guanaco'), ...largest('cauldron')];
    for (const [index, g] of shortlist.entries()) for (const c of shortlist.slice(index + 1)) {
        for (let i = 1n; i < 100n; i++) {
            const units = demand * i / 100n;
            consider([{ pool: g, units }, { pool: c, units: demand - units }]);
        }
    }
    return best;
}

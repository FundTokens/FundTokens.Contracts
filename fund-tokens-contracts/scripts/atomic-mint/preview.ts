// Read-only example. No wallet, signing or broadcast.
import { discover } from './discovery.js';
import { compare } from './compare.js';

const [category, ...amounts] = process.argv.slice(2);
if (!category || !amounts.length) throw Error('Pass the CashToken category and amounts in base units');
const pools = await discover(category);
console.log(category, pools.length, 'pools');
for (const amount of amounts) {
    const result = compare(pools, category, BigInt(amount));
    console.log(amount, result?.estimatedSats, result?.purchases.map(p => [p.pool.protocol, p.units]) ?? 'No sample');
}

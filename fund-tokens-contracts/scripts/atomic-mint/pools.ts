// Independent example for the host app. All amounts are integer satoshis or token base units.
import { binToHex, cashAddressToLockingBytecode, encodeDataPush, encodeTransactionOutput, hash256, hexToBin } from '@bitauth/libauth';
import type { SpendableUtxo, TransactionBuilder } from 'cashscript';

export type Terms = { owner: string } & (
    { protocol: 'guanaco'; version: 'v1'; feeLevel: number } |
    { protocol: 'cauldron'; version: 'v0'; feeLevel: null }
);
export type Pool = Terms & { utxo: SpendableUtxo };
export type Purchase = { pool: Pool; units: bigint };

// Public v1 covenant (BCH tx 61e06aa09b048be837defd17a774beff9fab9e82c5f94458d5a231f1ad8c2101).
const tiers = [
    [1n, '02102796'], [5n, '559502102796'], [30n, '539502e80396'],
    [100n, '016496'], [10n, '02e80396'], [20n, '529502e80396'], [50n, '559502e80396'],
] as const;
const treasury = '76a914748e3dffdc1ab726e8d7d8d381e56034871fe62388ac';
const maxMoney = 21000000n * 100000000n;

function covenant(t: Terms) {
    if (typeof t.owner !== 'string' || !/^[0-9a-f]{40}$/.test(t.owner)) throw Error('Invalid owner');
    const prefix = '746376a914' + t.owner + '88ac67c0d1c0ce88c25288c0cdc0c788';
    if (t.protocol === 'cauldron' && t.version === 'v0' && t.feeLevel === null) {
        return hexToBin(prefix + 'c0c6c0d095c0c6c0cc9490539502e80396c0cc7c94c0d3957ca268');
    }
    if (t.protocol !== 'guanaco' || t.version !== 'v1' || !Number.isInteger(t.feeLevel) || !tiers[t.feeLevel]) {
        throw Error('Unsupported pool');
    }
    return hexToBin(prefix + 'c0c6c0cc9490' + tiers[t.feeLevel]![1] + '765a96c48cc09476cc5279a269cd19'
        + treasury + '8894c0c6c0d095c0cc527994c0d395a17768');
}

export function poolLock(t: Terms) {
    return 'aa20' + binToHex(hash256(covenant(t))) + '87';
}

export class Unfillable extends Error {}

export function validatePool(pool: Pool) {
    const { token, satoshis, lockingBytecode, txid, vout } = pool.utxo;
    if (typeof txid !== 'string' || !/^[a-f0-9]{64}$/.test(txid) || !Number.isInteger(vout)
        || vout < 0 || vout > 0xffffffff || lockingBytecode !== poolLock(pool)
        || !token || token.nft || typeof token.category !== 'string' || !/^[a-f0-9]{64}$/.test(token.category)
        || typeof token.amount !== 'bigint' || token.amount < 1n || token.amount > 0x7fffffffffffffffn
        || typeof satoshis !== 'bigint' || satoshis <= 0n || satoshis > maxMoney) throw Error('Invalid pool');
    return token;
}

// Exact output. Solve the constant product inequality including the rounded LP fee.
export function quote({ pool, units }: Purchase) {
    const token = validatePool(pool);
    const { satoshis, lockingBytecode } = pool.utxo;
    if (typeof units !== 'bigint' || units <= 0n || units >= token.amount) throw new Unfillable('Invalid quantity');
    const remaining = token.amount - units;
    const net = (satoshis * units + remaining - 1n) / remaining;
    const rate = pool.protocol === 'guanaco' ? tiers[pool.feeLevel]![0] : 30n;
    let deposit = net;
    for (;;) {
        const fee = deposit * rate / 10000n;
        const share = pool.protocol === 'guanaco' ? fee / 10n : 0n;
        const required = net + fee - share;
        if (required === deposit) {
            const payout = pool.protocol === 'guanaco' && share < 546n ? 546n : share;
            if (satoshis + deposit + payout > maxMoney) throw new Unfillable('Impossible purchase');
            const outputBytes = encodeTransactionOutput({
                lockingBytecode: hexToBin(lockingBytecode), valueSatoshis: satoshis + deposit,
                token: { category: hexToBin(token.category), amount: remaining },
            }).length;
            if (satoshis + deposit < BigInt(444 + 3 * outputBytes)) throw new Unfillable('Dust pool output');
            // Both scripts fit a one-byte compact length. P2PKH treasury outputs add 34 bytes.
            const bytes = 41 + encodeDataPush(covenant(pool)).length + outputBytes + (payout ? 34 : 0);
            return { deposit, payout, bytes, cost: deposit + payout, remaining, category: token.category };
        }
        deposit = required;
    }
}

// Use only independently resolved live UTXOs. Caller adds mint, wallet inputs and token outputs. Discard tx on error.
export async function compose<T extends TransactionBuilder>(
    tx: T, purchases: readonly Purchase[], budget: bigint, changeAddress: string, addMintAndWallet: (tx: T) => Promise<void>,
) {
    if (tx.inputs.length || tx.outputs.length || !purchases.length || typeof budget !== 'bigint' || budget <= 0n || budget > maxMoney) throw Error('Invalid plan');
    const network = tx.provider.network;
    if (network !== 'mainnet' && network !== 'mocknet') throw Error('Unsupported network');
    const change = cashAddressToLockingBytecode(changeAddress);
    if (typeof change === 'string' || change.prefix !== (network === 'mainnet' ? 'bitcoincash' : 'bchtest')) {
        throw Error('Invalid change address for network');
    }
    const seen = new Set<string>();
    const tail: bigint[] = [];
    let cost = 0n;
    const ordered = structuredClone([...purchases]).sort((a, b) =>
        Number(b.pool.protocol === 'guanaco') - Number(a.pool.protocol === 'guanaco'));
    const prepared = ordered.map(purchase => {
        const { pool } = purchase;
        const u = pool.utxo;
        const id = u.txid + ':' + u.vout;
        if (seen.has(id)) throw Error('Duplicate pool');
        seen.add(id);
        const q = quote(purchase);
        cost += q.cost;
        if (cost > budget) throw Error('Purchase exceeds budget');
        return { pool, u, q };
    });
    // Resolve all selected outpoints before modifying the builder, once per lock.
    const locks = [...new Set(prepared.map(({ u }) => u.lockingBytecode))];
    const byLock = new Map(await Promise.all(locks.map(async lock =>
        [lock, await tx.provider.getUtxosForLockingBytecode(lock)] as const)));
    for (const { u, q } of prepared) {
        const live = byLock.get(u.lockingBytecode)!;
        if (!live.some(v => v.txid === u.txid && v.vout === u.vout && v.satoshis === u.satoshis
            && v.lockingBytecode === u.lockingBytecode && v.token?.category === q.category
            && v.token.amount === u.token!.amount && !v.token.nft)) throw Error('Pool changed or spent');
    }
    for (const { pool, u, q } of prepared) {
        const script = encodeDataPush(covenant(pool));
        tx.addInput(u, { generateUnlockingBytecode: () => script });
        tx.addOutput({ to: hexToBin(u.lockingBytecode), amount: u.satoshis + q.deposit,
            token: { category: q.category, amount: q.remaining } });
        if (q.payout) tail.push(q.payout);
    }
    await addMintAndWallet(tx);
    for (const amount of tail.reverse()) tx.addOutput({ to: hexToBin(treasury), amount });
    // Include every fee output in change estimation, then put BCH change ahead of the mirrored tail.
    const count = tx.outputs.length;
    tx.addBchChangeOutputIfNeeded({ to: changeAddress, feeRate: 1 });
    if (tail.length && tx.outputs.length > count) tx.outputs.splice(count - tail.length, 0, tx.outputs.pop()!);
    const inputs = new Set(tx.inputs.map(u => u.txid.toLowerCase() + ':' + u.vout));
    if (inputs.size !== tx.inputs.length) throw Error('Duplicate transaction input');
    const size = tx.getTransactionSize();
    if (size > 100000n) throw Error('Transaction too large');
    const paid = tx.inputs.reduce((n, u) => n + u.satoshis, 0n) - tx.outputs.reduce((n, o) => n + o.amount, 0n);
    if (paid < size) throw Error('Insufficient network fee');
    return cost;
}

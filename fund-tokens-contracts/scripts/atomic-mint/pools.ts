// Independent example for the host app. All amounts are integer satoshis or token base units.
import { binToHex, encodeDataPush, hash256, hexToBin } from '@bitauth/libauth';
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
    if (!/^[0-9a-f]{40}$/.test(t.owner)) throw Error('Invalid owner');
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

// Exact output. Solve the constant product inequality including the rounded LP fee.
export function quote({ pool, units }: Purchase) {
    const { token, satoshis, lockingBytecode } = pool.utxo;
    if (lockingBytecode !== poolLock(pool) || !token || token.nft || !/^[a-f0-9]{64}$/.test(token.category)
        || token.amount > 0x7fffffffffffffffn || satoshis <= 0n || satoshis > maxMoney
        || units <= 0n || units >= token.amount) throw Error('Invalid pool or quantity');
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
            if (satoshis + deposit + payout > maxMoney) throw Error('Impossible purchase');
            return { deposit, payout, cost: deposit + payout, remaining, category: token.category };
        }
        deposit = required;
    }
}

// Use only independently resolved live UTXOs. Caller adds mint, wallet inputs and token outputs. Discard tx on error.
export async function compose<T extends TransactionBuilder>(
    tx: T, purchases: readonly Purchase[], budget: bigint, changeAddress: string, addMintAndWallet: (tx: T) => Promise<void>,
) {
    if (tx.inputs.length || tx.outputs.length || !purchases.length || typeof budget !== 'bigint') throw Error('Invalid plan');
    const seen = new Set<string>();
    const tail: bigint[] = [];
    let cost = 0n;
    const ordered = [...purchases].sort((a, b) =>
        Number(b.pool.protocol === 'guanaco') - Number(a.pool.protocol === 'guanaco'));
    for (const purchase of ordered) {
        const { pool } = purchase;
        const u = pool.utxo;
        const id = u.txid + ':' + u.vout;
        if (seen.has(id)) throw Error('Duplicate pool');
        seen.add(id);
        const q = quote(purchase);
        cost += q.cost;
        if (cost > budget) throw Error('Purchase exceeds budget');
        const live = await tx.provider.getUtxosForLockingBytecode(u.lockingBytecode);
        if (!live.some(v => v.txid === u.txid && v.vout === u.vout && v.satoshis === u.satoshis
            && v.lockingBytecode === u.lockingBytecode && v.token?.category === q.category
            && v.token.amount === u.token!.amount && !v.token.nft)) throw Error('Pool changed or spent');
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
    return cost;
}

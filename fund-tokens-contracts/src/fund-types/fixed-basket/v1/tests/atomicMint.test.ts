import { expect, it } from 'vitest';
import { generateWallet } from '@test-utils/wallet.js';
import { randomCategory, randomUtxo } from '@test-utils/random.js';
import { bootstrapInstance, createFund } from './support/bootstrap.js';
import { FundTokenTransactionBuilder } from '../index.js';
import { compose, poolLock, quote, type Terms } from '../../../../../scripts/atomic-mint/pools.js';

const guanaco = (feeLevel: number): Terms => ({
    owner: generateWallet().pubKeyHashHex, protocol: 'guanaco', version: 'v1', feeLevel,
});
const cauldron = (): Terms => ({
    owner: generateWallet().pubKeyHashHex, protocol: 'cauldron', version: 'v0', feeLevel: null,
});

async function scenario(level: number, only?: 'guanaco' | 'cauldron', fundingSats = 20000000n) {
    const instance = await bootstrapInstance();
    const { provider, system } = instance;
    const user = generateWallet();
    const a = randomCategory(), b = randomCategory();
    const fund = await createFund(instance, { amount: 10n, satoshis: 1000n,
        assets: [{ category: a, amount: 400n }, { category: b, amount: 100n }] });
    const purchase = (terms: Terms, category: string, units: bigint, satoshis: bigint) => {
        const utxo = provider.addUtxo(poolLock(terms), randomUtxo({ satoshis, token: { category, amount: 1000n } }));
        return { pool: { ...terms, utxo }, units };
    };
    const plans = [purchase(only === 'guanaco' ? guanaco(level) : cauldron(), a, 100n, 1000000n), purchase(only === 'cauldron' ? cauldron() : guanaco(level), a, 300n, 5000000n),
        purchase(only === 'cauldron' ? cauldron() : guanaco(3), b, 100n, 100000000n)];
    const tx = new FundTokenTransactionBuilder({ provider, system, fund });
    const funding = provider.addUtxo(user.address, randomUtxo({ satoshis: fundingSats }));
    const mint = async (builder: typeof tx) => {
        await builder.addInflow({ units: 1n });
        builder.addInput(funding, user.signatureTemplate.unlockP2PKH());
        builder.addOutput({ to: user.tokenAddress, amount: 1000n, token: { category: fund.category, amount: 10n } });
    };
    const build = (budget = 16000000n) => compose(tx, plans, budget, user.address, mint);
    return { tx, plans, build, user, mint };
}

it.each([0,1,2,3,4,5,6])('combines two DEXes and mints a two-token fund at tier %i', async level => {
    const { tx, plans, build } = await scenario(level);
    expect(await build()).toBe(plans.reduce((n, p) => n + quote(p).cost, 0n));
    expect(tx.outputs.at(-1)?.amount).toBe(quote(plans[1]).payout);
    await expect(tx).toBeAccepted();
});

it('rejects insufficient pool payment', async () => {
    const { tx, build } = await scenario(2);
    await build();
    tx.outputs[0].amount -= 1n;
    await expect(tx).toBeRejected(/input|verify|false/i);
});

it('rejects a stale reserve before minting', async () => {
    const { tx, plans, build } = await scenario(2);
    plans[1].pool.utxo = { ...plans[1].pool.utxo, satoshis: 1000000n };
    await expect(build()).rejects.toThrow('Pool changed or spent');
    expect(tx.inputs).toHaveLength(0);
});

it('respects the pool spending cap', async () => {
    const { build } = await scenario(2);
    await expect(build(1n)).rejects.toThrow('Purchase exceeds budget');
});

it('refuses duplicate outpoints', async () => {
    const { tx, plans, build } = await scenario(2);
    plans.push(plans[1]);
    await expect(build()).rejects.toThrow('Duplicate pool');
    expect(tx.inputs).toHaveLength(0);
});

it('rejects a change address on a different network before assembling', async () => {
    const { tx, plans, mint } = await scenario(2);
    const address = generateWallet('mainnet').address;
    await expect(compose(tx, plans, 16000000n, address, mint)).rejects.toThrow('Invalid change address');
    expect(tx.inputs).toHaveLength(0);
});

it('uses the original amounts even if the caller updates a quote while awaiting a provider', async () => {
    const { tx, plans, build } = await scenario(2);
    const original = plans.reduce((n,p) => n + quote(p).cost, 0n);
    const pending = build(original);
    plans[0].units = 2n;
    expect(await pending).toBe(original);
    await expect(tx).toBeAccepted();
});

it.each(['guanaco', 'cauldron'] as const)('can mint from %s alone', async protocol => {
    const { tx, build } = await scenario(2, protocol);
    await build();
    await expect(tx).toBeAccepted();
});

it('preserves the treasury tail when change would be dust', async () => {
    const { tx, build } = await scenario(2);
    await build();
    const change = tx.outputs.at(-3)!.amount;
    const smaller = await scenario(2, undefined, 20000000n - change + 100n);
    await smaller.build();
    expect(smaller.tx.outputs.length).toBe(tx.outputs.length - 1);
    await expect(smaller.tx).toBeAccepted();
});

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

async function scenario(level: number) {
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
    const plans = [purchase(cauldron(), a, 100n, 1000000n), purchase(guanaco(level), a, 300n, 5000000n),
        purchase(guanaco(3), b, 100n, 100000000n)];
    const tx = new FundTokenTransactionBuilder({ provider, system, fund });
    const funding = provider.addUtxo(user.address, randomUtxo({ satoshis: 20000000n }));
    const mint = async (builder: typeof tx) => {
        await builder.addInflow({ units: 1n });
        builder.addInput(funding, user.signatureTemplate.unlockP2PKH());
        builder.addOutput({ to: user.tokenAddress, amount: 1000n, token: { category: fund.category, amount: 10n } });
    };
    const build = (budget = 16000000n) => compose(tx, plans, budget, user.address, mint);
    return { tx, plans, build };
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
    const { plans, build } = await scenario(2);
    plans[1].pool.utxo = { ...plans[1].pool.utxo, satoshis: 1000000n };
    await expect(build()).rejects.toThrow('Pool changed or spent');
});

it('respects the pool spending cap', async () => {
    const { build } = await scenario(2);
    await expect(build(1n)).rejects.toThrow('Purchase exceeds budget');
});

it('refuses duplicate outpoints', async () => {
    const { plans, build } = await scenario(2);
    plans.push(plans[1]);
    await expect(build()).rejects.toThrow('Duplicate pool');
});

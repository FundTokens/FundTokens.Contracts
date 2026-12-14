import { binToHex, encodeTransaction } from '@bitauth/libauth';
import { randomCategory, randomUtxo } from '../../test-utils/random.js';
import { generateWallet } from '../../test-utils/wallet.js';
import { bootstrapInstance, createFund } from '../../src/fund-types/fixed-basket/v1/tests/support/bootstrap.js';
import { poolLock, type Terms } from './pools.js';
import { prepareMint, type MintRequest } from './mint.js';

// Isolated mock network. These categories, reserves and keys are synthetic.
export async function sandbox() {
    const { provider, system } = await bootstrapInstance();
    const wallet = generateWallet();
    const a = randomCategory(), b = randomCategory();
    const fund = await createFund({ provider, system, owner: wallet }, {
        amount: 1n, satoshis: 10000n, assets: [{ category: a, amount: 1000n }, { category: b, amount: 500n }],
    });
    const pool = (terms: Terms, category: string, amount: bigint, satoshis: bigint) => ({
        ...terms, utxo: provider.addUtxo(poolLock(terms), randomUtxo({ satoshis, token: { category, amount } })),
    });
    const owner = generateWallet().pubKeyHashHex;
    const g = { owner, protocol: 'guanaco', version: 'v1', feeLevel: 2 } as const;
    const c = { owner, protocol: 'cauldron', version: 'v0', feeLevel: null } as const;
    const pools = [pool(g, a, 10000n, 1000000n), pool(c, a, 10000n, 1000000n),
        pool({ ...g, feeLevel: 0 }, b, 10000n, 1000000n), pool(c, b, 10000n, 1500000n)];
    const inputs = [provider.addUtxo(wallet.address, randomUtxo({ satoshis: 20000000n }))];
    const request: MintRequest = {
        provider, fund, system, inputs, address: wallet.address, units: 1n,
        maxNetworkFee: 20000n, maxDebit: 18000000n,
        loadPools: async category => pools.filter(p => p.utxo.token?.category === category),
    };
    async function sign(plan: Awaited<ReturnType<typeof prepareMint>>) {
        const { transaction, sourceOutputs, broadcast } = await plan.signingRequest();
        if (broadcast !== false) throw Error('Expected signing only');
        transaction.inputs.forEach((input, inputIndex) => {
            if (!input.unlockingBytecode.length) input.unlockingBytecode = wallet.signatureTemplate.unlockP2PKH()
                .generateUnlockingBytecode({ transaction, sourceOutputs, inputIndex });
        });
        return binToHex(encodeTransaction(transaction));
    }
    return { request, sign, a, b, provider, pools };
}

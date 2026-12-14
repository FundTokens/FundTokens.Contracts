import { binToHex, createVirtualMachineBch2026, decodeTransaction, encodeTransaction, hexToBin } from '@bitauth/libauth';
import { placeholderP2PKHUnlocker, type SpendableUtxo } from 'cashscript';
import { lockingBytecodeHexOf, withDust } from '../../src/core/outputs.js';
import { FundTokenTransactionBuilder, type FundTokenTransactionBuilderOptions } from '../../src/fund-types/fixed-basket/v1/index.js';
import { compare } from './compare.js';
import { discover } from './discovery.js';
import { compose, quote, type Pool, type Purchase } from './pools.js';

export type MintRequest = Pick<FundTokenTransactionBuilderOptions, 'provider' | 'system' | 'fund'> & {
    units: bigint;
    // The host selects only the P2PKH inputs approved for this mint.
    address: string;
    inputs: SpendableUtxo[];
    maxDebit: bigint;
    maxNetworkFee: bigint;
    loadPools?: (category: string) => Promise<Pool[]>;
};

const key = (u: SpendableUtxo) => u.txid + ':' + u.vout;

async function checkLive(provider: MintRequest['provider'], inputs: SpendableUtxo[]) {
    const locks = new Set(inputs.map(u => u.lockingBytecode));
    for (const lock of locks) {
        const live = await provider.getUtxosForLockingBytecode(lock);
        const map = new Map(live.map(u => [key(u), u]));
        for (const u of inputs.filter(i => i.lockingBytecode === lock)) {
            const v = map.get(key(u));
            if (!v || v.lockingBytecode !== lock || v.satoshis !== u.satoshis ||
                v.token?.category !== u.token?.category || v.token?.amount !== u.token?.amount ||
                v.token?.nft?.capability !== u.token?.nft?.capability ||
                v.token?.nft?.commitment !== u.token?.nft?.commitment) throw Error('Inputs changed. Refresh quote.');
        }
    }
}

// The host handles wallet approval and transport. This module never broadcasts.
export async function prepareMint({ provider, system, fund, inputs, units, address, maxDebit,
    maxNetworkFee, loadPools = discover }: MintRequest) {
    if (![units, maxDebit, maxNetworkFee].every(n => typeof n === 'bigint' && n > 0n)
        || !inputs.length || maxDebit > 2100000000000000n) throw Error('Invalid mint limits');
    const network = provider.network;
    if (network !== 'mainnet' && network !== 'mocknet') throw Error('Unsupported network');
    const tx = new FundTokenTransactionBuilder({ provider, system, fund, maximumFeeSatoshis: maxNetworkFee });
    const lock = lockingBytecodeHexOf(address);
    const wallet = structuredClone(inputs);
    const held = new Map<string, bigint>();
    if (!address.startsWith(network === 'mainnet' ? 'bitcoincash:' : 'bchtest:')) throw Error('Wrong address network');
    if (!/^76a914[0-9a-f]{40}88ac$/.test(lock) || new Set(wallet.map(key)).size !== wallet.length) {
        throw Error('Expected distinct wallet P2PKH inputs');
    }
    for (const u of wallet) {
        if (u.lockingBytecode !== lock || u.token?.nft) throw Error('Unexpected wallet input');
        if (u.token) {
            const c = u.token.category;
            if (!tx.fund.assets.some(a => a.category === c)) throw Error('Unrelated token');
            held.set(c, (held.get(c) ?? 0n) + u.token.amount);
        }
    }
    await checkLive(provider, wallet);
    const purchases: Purchase[] = [];
    const changes: { category: string; amount: bigint }[] = [];
    for (const asset of tx.fund.assets) {
        const { category } = asset;
        const missing = asset.amount * units - (held.get(category) ?? 0n);
        if (missing < 0n) changes.push({ category, amount: -missing });
        if (missing <= 0n) continue;
        const plan = compare(structuredClone(await loadPools(category)), category, missing);
        if (!plan || plan.purchases.reduce((n, p) => n + p.units, 0n) !== missing) throw Error('Insufficient liquidity');
        purchases.push(...plan.purchases);
    }
    const addMint = async (builder: FundTokenTransactionBuilder) => {
        await builder.addInflow({ units });
        builder.addInputs(wallet, placeholderP2PKHUnlocker(address));
        builder.addOutput(withDust({ to: address, token: { category: builder.fund.category, amount: builder.fund.amount * units } }));
        for (const token of changes) builder.addOutput(withDust({ to: address, token }));
    };
    if (purchases.length) await compose(tx, purchases, maxDebit, address, addMint);
    else {
        await addMint(tx);
        tx.addBchChangeOutputIfNeeded({ to: address, feeRate: 1 });
    }
    if (tx.getTransactionSize() > 100000n) throw Error('Transaction too large');
    const wc = tx.generateWcTransactionObject({ broadcast: false, userPrompt: 'Mint ' + units + ' fund unit(s)' });
    const receipt = wc.transaction.outputs.filter(o => binToHex(o.lockingBytecode) === lock &&
        o.token && binToHex(o.token.category) === tx.fund.category);
    if (receipt.length !== 1 || receipt[0].token?.amount !== tx.fund.amount * units) throw Error('Invalid fund receipt');
    const returned = wc.transaction.outputs.reduce((n, o) =>
        n + (binToHex(o.lockingBytecode) === lock ? o.valueSatoshis : 0n), 0n);
    const debit = wallet.reduce((n, u) => n + u.satoshis, 0n) - returned;
    if (debit > maxDebit) throw Error('Total wallet debit exceeds limit');
    const { feeSats } = tx.calculateTransactionFee();
    const split = { guanaco: 0n, cauldron: 0n };
    let treasury = 0n;
    for (const p of purchases) {
        const q = quote(p);
        split[p.pool.protocol] += q.deposit;
        treasury += q.payout;
    }
    const unsigned = tx.build();
    const walletStart = tx.inputs.length - wallet.length;
    const expires = Date.now() + 60000;
    function guard() {
        if (provider.network !== network) throw Error('Network changed. Refresh quote.');
        if (Date.now() >= expires) throw Error('Quote expired');
    }
    async function fresh() {
        guard();
        await checkLive(provider, tx.inputs);
        guard();
    }
    guard();
    for (const purchase of purchases) {
        Object.freeze(purchase.pool.utxo.token);
        Object.freeze(purchase.pool.utxo);
        Object.freeze(purchase.pool);
        Object.freeze(purchase);
    }
    Object.freeze(purchases);
    Object.freeze(split);
    return Object.freeze({
        debit, feeSats, split, treasury, purchases, expires,
        async signingRequest() {
            await fresh();
            return structuredClone(wc);
        },
        async verifySigned(hex: string) {
            if (typeof hex !== 'string' || hex.length > 200000 || !/^(?:[0-9a-fA-F]{2})+$/.test(hex)) throw Error('Invalid signed bytes');
            const signed = decodeTransaction(hexToBin(hex));
            if (typeof signed === 'string' || signed.inputs.length !== tx.inputs.length) throw Error('Invalid signed transaction');
            const stripped = structuredClone(signed);
            for (const input of stripped.inputs.slice(walletStart)) {
                // Match CashScript's compressed-key Schnorr size estimate. Require
                // SIGHASH_ALL with FORKID, optionally committing to all UTXOs.
                const script = input.unlockingBytecode;
                if (script.length !== 100 || script[0] !== 65 || script[66] !== 33 ||
                    (script[65] !== 0x41 && script[65] !== 0x61)) throw Error('Unsupported wallet signature');
                input.unlockingBytecode = new Uint8Array();
            }
            if (binToHex(encodeTransaction(stripped)) !== unsigned) throw Error('Signed transaction differs from preview');
            if (BigInt(hex.length / 2) > feeSats) throw Error('Insufficient signed network fee');
            const valid = createVirtualMachineBch2026().verify({ transaction: signed, sourceOutputs: wc.sourceOutputs });
            if (valid !== true) throw Error('Transaction verification failed: ' + valid);
            await fresh();
            return true;
        },
    });
}

// Reuse a single pool snapshot per asset. Compare the combined plan with both
// single-venue baselines using wallet debits after change and network fees.
export async function compareMints(options: MintRequest) {
    const snapshots = new Map<string, Pool[]>();
    const network = options.provider.network;
    const settings = { ...options, inputs: structuredClone(options.inputs), fund: structuredClone(options.fund),
        system: structuredClone(options.system) };
    const load = options.loadPools ?? discover;
    const variants = new Map<string, Awaited<ReturnType<typeof prepareMint>>>();
    const seen = new Set<string>();
    const failures: unknown[] = [];
    for (const venue of ['combined', 'guanaco', 'cauldron']) {
        let discoveryFailed = false;
        const loadPools = async (category: string) => {
            if (!snapshots.has(category)) {
                discoveryFailed = true;
                snapshots.set(category, structuredClone(await load(category)));
                discoveryFailed = false;
            }
            return snapshots.get(category)!.filter(p => venue === 'combined' || p.protocol === venue);
        };
        try {
            const plan = await prepareMint({ ...settings, loadPools });
            const id = plan.purchases.map(p => key(p.pool.utxo) + ':' + p.units).sort().join(',');
            if (!seen.has(id)) {
                seen.add(id);
                variants.set(venue, plan);
            }
            if (!plan.purchases.length) break;
        } catch (error) {
            if (discoveryFailed) throw error;
            failures.push(error);
        }
    }
    if (settings.provider.network !== network) throw Error('Network changed. Refresh quote.');
    const best = [...variants.values()].sort((a, b) => Number(a.debit - b.debit))[0];
    if (!best) throw failures[0];
    if (Date.now() >= best.expires) throw Error('Quote expired');
    return best;
}

const signing = new WeakSet<object>();

// Call only from an explicit approval action. Pass the host's existing BCH wallet
// bridge, which owns session selection and WalletConnect serialization.
export async function requestVerifiedSignature(
    plan: Awaited<ReturnType<typeof prepareMint>>,
    sign: (request: Awaited<ReturnType<typeof plan.signingRequest>>) => Promise<{ signedTransaction: string }>,
) {
    if (signing.has(plan)) throw Error('Signature already requested for this quote');
    signing.add(plan);
    try {
        const request = await plan.signingRequest();
        const { signedTransaction } = await sign(request);
        await plan.verifySigned(signedTransaction);
        return signedTransaction;
    } catch (error) {
        signing.delete(plan);
        throw error;
    }
}

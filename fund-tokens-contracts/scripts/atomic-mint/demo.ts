import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { sandbox } from './mock.js';
import { compareMints } from './mint.js';

const demo = await sandbox();
const host = '127.0.0.1';
const port = 4297;
const html = await readFile(new URL('./index.html', import.meta.url));
const build = async (units: number) => {
    const plan = await compareMints({ ...demo.request, units: BigInt(units) });
    const signed = await demo.sign(plan);
    await plan.verifySigned(signed);
    const { debit, feeSats, treasury, split, purchases } = plan;
    return JSON.stringify({ debit, feeSats, treasury, split, legs: purchases.length, bytes: signed.length / 2,
        assets: purchases.map(p => ({ asset: p.pool.utxo.token!.category === demo.a ? 'A' : 'B',
            venue: p.pool.protocol, units: p.units })) }, (_, v) => typeof v === 'bigint' ? v.toString() : v);
};
// Only serve the six fixed simulations. No endpoint accepts addresses, transactions or keys.
const results = new Map<number, Promise<string>>();
createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    if (req.headers.host !== host + ':' + port || req.method !== 'GET') return res.writeHead(403).end();
    if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    const match = /^\/simulate\/([1-6])$/.exec(req.url ?? '');
    if (!match) return res.writeHead(404).end();
    const units = Number(match[1]);
    try {
        if (!results.has(units)) results.set(units, build(units));
        const data = await results.get(units);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(data);
    } catch (err) {
        results.delete(units);
        console.error(err);
        res.writeHead(500).end();
    }
}).listen(port, host, () => console.log('Mock network only at http://' + host + ':' + port));

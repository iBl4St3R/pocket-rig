import crypto from 'node:crypto';
import selfsigned from 'selfsigned';
import { readData, writeData } from './config.js';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const PAIR_MS = 5 * 60_000;
const MAX_TRIES = 5;

export async function certificate() {
  let c = readData('cert.json');
  if (!c) {
    const notAfterDate = new Date();
    notAfterDate.setFullYear(notAfterDate.getFullYear() + 10);
    const p = await selfsigned.generate([{ name: 'commonName', value: 'pocket-rig' }], { keySize: 2048, algorithm: 'sha256', notAfterDate });
    c = { key: p.private, cert: p.cert };
    writeData('cert.json', c);
  }
  const fingerprint = new crypto.X509Certificate(c.cert).fingerprint256.replaceAll(':', '').toLowerCase();
  return { ...c, fingerprint };
}

let pairing = null;
export function newPairingCode() {
  const code = crypto.randomBytes(16).toString('hex');
  pairing = { hash: sha(code), expires: Date.now() + PAIR_MS, tries: 0 };
  return code;
}
export function redeem(code, device) {
  if (!pairing || Date.now() > pairing.expires || pairing.tries >= MAX_TRIES) return null;
  pairing.tries++;
  if (typeof code !== 'string' || sha(code) !== pairing.hash) return null;
  pairing = null; // kod działa tylko raz
  const token = crypto.randomBytes(32).toString('hex');
  const devices = readData('devices.json', []);
  devices.push({ name: String(device || 'telefon').slice(0, 60), hash: sha(token), added: new Date().toISOString() });
  writeData('devices.json', devices);
  return token;
}
export function authorized(header) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(header || '')?.[1];
  return !!token && readData('devices.json', []).some((d) => d.hash === sha(token));
}
export const hasDevices = () => readData('devices.json', []).length > 0;

export function isLocal(address = '') {
  const a = address.replace(/^::ffff:/, '');
  return a === '::1' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
}

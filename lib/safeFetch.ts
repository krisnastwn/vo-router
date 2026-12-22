import { lookup } from 'node:dns';
import { request as http } from 'node:http';
import { request as https } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const MAX_BYTES = 30_000_000;
const PRIVATE = 'This address is on a private network and is not allowed';

const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) blocked.addSubnet(net, bits);
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  blocked.addSubnet(net, bits, 'ipv6');
}

const isPrivate = (address: string) =>
  isIP(address) === 4 ? blocked.check(address) : address.toLowerCase().startsWith('::ffff:') || blocked.check(address, 'ipv6');

/** For a server the user runs themselves, on the same machine or network. */
const allowPrivate = () => process.env.ALLOW_PRIVATE_PROVIDERS === 'true';

// Checked at connection time, so a name cannot change to a private address after it was checked.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4);
    if (addresses.some((a) => isPrivate(a.address))) return callback(new Error(PRIVATE), '', 4);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function check(url: string): URL {
  const target = new URL(url);
  if (target.protocol !== 'https:' && !(allowPrivate() && target.protocol === 'http:')) throw new Error('The address must start with https://');
  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate() && (host === 'localhost' || (isIP(host) && isPrivate(host)))) throw new Error(PRIVATE);
  return target;
}

/** Throws when the address may not be used, including a name that points to a private network. */
export async function assertAllowed(url: string): Promise<void> {
  const target = check(url);
  if (allowPrivate() || isIP(target.hostname.replace(/^\[|\]$/g, ''))) return;
  await new Promise<void>((resolve, reject) => publicLookup(target.hostname, { all: true }, (error) => (error ? reject(error) : resolve())));
}

/** A small fetch for user-supplied addresses: no redirects, no private networks, limited size. */
export const safeFetch = (async (url: string, init: RequestInit = {}) => {
  const target = check(String(url));
  return new Promise<Response>((resolve, reject) => {
    const send = target.protocol === 'https:' ? https : http;
    const req = send(target, {
      method: init.method ?? 'GET',
      headers: init.headers as Record<string, string>,
      signal: init.signal ?? undefined,
      ...(!allowPrivate() && { lookup: publicLookup }),
    }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on('data', (part: Buffer) => {
        if ((size += part.length) > MAX_BYTES) req.destroy(new Error('The response is too large'));
        else parts.push(part);
      });
      res.on('error', reject);
      res.on('end', () => {
        const status = res.statusCode ?? 502;
        const headers = { 'content-type': res.headers['content-type'] ?? '' };
        resolve(new Response([204, 205, 304].includes(status) ? null : new Uint8Array(Buffer.concat(parts)), { status, headers }));
      });
    });
    req.on('error', reject);
    req.end(init.body as string | undefined);
  });
}) as typeof fetch;

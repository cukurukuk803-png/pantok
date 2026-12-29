import dns from 'dns/promises';
import net from 'net';

const BLOCKED_HOSTS = new Set(['localhost', 'metadata.google.internal', 'metadata.goog', 'instance-data']);

function privateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function privateIpv6(ip: string): boolean {
  const value = ip.toLowerCase();
  return value === '::1' || value === '::' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80') || value.startsWith('::ffff:127.');
}

function blockedName(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) return true;
  if (net.isIP(host)) return net.isIPv4(host) ? privateIpv4(host) : privateIpv6(host);
  if (!host.includes('.')) return true;
  return false;
}

export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  const value = String(raw || '').trim();
  if (!value || value.length > 800) throw new Error('invalid_url');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('invalid_url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('invalid_scheme');
  if (url.username || url.password) throw new Error('invalid_url');
  if (blockedName(url.hostname)) throw new Error('blocked_host');
  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('unresolved_host');
  }
  if (!records.length) throw new Error('unresolved_host');
  for (const record of records) {
    const blocked = record.family === 6 ? privateIpv6(record.address) : privateIpv4(record.address);
    if (blocked) throw new Error('blocked_host');
  }
  return url;
}

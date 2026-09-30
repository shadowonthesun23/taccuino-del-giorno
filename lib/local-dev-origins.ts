import type { NetworkInterfaceInfo } from 'node:os';

/** Exact interface addresses only: no wildcard LAN permission and no persistent hardcoded IP. */
export function localDevOrigins(interfaces: NodeJS.Dict<Array<Pick<NetworkInterfaceInfo, 'address'>>>) {
  const origins = new Set<string>();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (!entry.address || entry.address.includes('%')) continue;
      origins.add(entry.address.includes(':') ? `[${entry.address}]` : entry.address);
    }
  }
  return [...origins];
}

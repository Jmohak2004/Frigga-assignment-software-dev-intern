import { BlockList, isIPv4, isIPv6 } from 'node:net';

// IPv4 ranges that are not reachable on the public internet (IANA special-purpose registry).
const RESERVED_V4 = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // Link-local, including cloud metadata services.
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

// Global unicast is 2000::/3. Inside it, these either tunnel to IPv4 or are documentation only.
const RESERVED_V6 = [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
];

const reservedV4 = new BlockList();
RESERVED_V4.forEach(([net, prefix]) => reservedV4.addSubnet(net, prefix, 'ipv4'));

const reservedV6 = new BlockList();
RESERVED_V6.forEach(([net, prefix]) => reservedV6.addSubnet(net, prefix, 'ipv6'));

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address) {
  if (isIPv4(address)) return !reservedV4.check(address, 'ipv4');
  if (isIPv6(address)) {
    return globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6');
  }
  return false;
}

import { text } from './data.js';

export type Brand = 'ugreen' | 'synology' | 'qnap';
export const BRAND_IDS: readonly Brand[] = ['ugreen', 'synology', 'qnap'];

/** What differs between the brands: the name in HomeKit and the usual ports of the web interface. */
export const BRANDS: Record<Brand, { manufacturer: string; http: string; https: string }> = {
  ugreen: { manufacturer: 'UGREEN', http: '9999', https: '9443' },
  synology: { manufacturer: 'Synology', http: '5000', https: '5001' },
  qnap: { manufacturer: 'QNAP', http: '8080', https: '443' },
};

/** A setting without a brand, or with one that nobody knows, is a UGREEN NAS, as it was before there were other brands. */
export function readBrand(value: unknown): Brand {
  const word = text(value)?.toLowerCase();
  return BRAND_IDS.find(brand => brand === word) ?? 'ugreen';
}

/** HomeKit only knows versions with up to three numbers: "DSM 7.2.1-69057" becomes 7.2.1, and 1.22.1.0022 becomes 1.22.1. */
export function firmwareOf(version: string | undefined): string {
  return /\d+(\.\d+){1,2}/.exec(version ?? '')?.[0] ?? '1.0';
}

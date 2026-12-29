import { constants, createPublicKey, publicEncrypt } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

/**
 * The public key that the NAS sends for the login. It is a PEM file in base64.
 * Its first line can say "RSA PUBLIC KEY" although the content has the general format.
 */
export function readKey(sent: string): KeyObject {
  const decoded = sent.includes('-----BEGIN') ? Buffer.from(sent) : Buffer.from(sent, 'base64');
  const pem = decoded.toString('latin1');
  const attempts = pem.includes('-----BEGIN')
    ? [() => createPublicKey(pem), () => createPublicKey(pem.replaceAll('RSA PUBLIC KEY', 'PUBLIC KEY'))]
    : [() => createPublicKey({ key: decoded, format: 'der', type: 'spki' }), () => createPublicKey({ key: decoded, format: 'der', type: 'pkcs1' })];
  let problem: unknown;
  for (const attempt of attempts) {
    try {
      return attempt();
    } catch (error) {
      problem = error;
    }
  }
  throw problem;
}

/** The web interface of UGOS encrypts the password in this way, also without HTTPS. */
export function encrypt(password: string, key: KeyObject): string {
  return publicEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(password, 'utf8')).toString('base64');
}

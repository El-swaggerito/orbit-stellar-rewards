import { execFileSync } from 'node:child_process';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';

export interface Signer {
  readonly address: string;
  sign(unsignedXdr: string, networkPassphrase: string): Promise<string>;
}

export class EnvSecretSigner implements Signer {
  private readonly key: Keypair;
  constructor(readonly address: string, secret = process.env.ASSISTANT_SECRET) {
    if (!secret) throw new Error('Missing ASSISTANT_SECRET');
    try { this.key = Keypair.fromSecret(secret); }
    catch { throw new Error('Invalid ASSISTANT_SECRET'); }
    if (this.key.publicKey() !== address) throw new Error('Signer address mismatch');
  }
  async sign(xdr: string, passphrase: string) {
    const tx = TransactionBuilder.fromXDR(xdr, passphrase);
    tx.sign(this.key);
    return tx.toXDR();
  }
}

export class CliSigner implements Signer {
  constructor(readonly address: string, private readonly identity = 'assistant') {
    if (this.run(['keys', 'address', identity]) !== address) throw new Error('Signer address mismatch');
  }
  private run(args: string[], input?: string) {
    try {
      return execFileSync('stellar', args, { input, encoding: 'utf8', timeout: 20000,
        stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    } catch { throw new Error('Stellar CLI keystore operation failed'); }
  }
  async sign(xdr: string, passphrase: string) {
    if (passphrase !== Networks.TESTNET) throw new Error('CLI signer requires testnet');
    return this.run(['tx', 'sign', '--sign-with-key', this.identity, '--network', 'testnet', '--no-cache'], xdr);
  }
}

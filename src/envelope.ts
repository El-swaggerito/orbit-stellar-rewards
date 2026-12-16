import {Keypair,Networks,Transaction,TransactionBuilder} from '@stellar/stellar-sdk';
import {ServiceError} from './rewards/store.js';

export function invalid(): never { throw new ServiceError('Invalid, expired or changed transaction. Prepare again.',400); }
export function decode(envelope: string) {
  try {
    const tx = TransactionBuilder.fromXDR(envelope, Networks.TESTNET);
    if (!(tx instanceof Transaction) || tx.toXDR() !== envelope) return invalid();
    return tx;
  } catch { return invalid(); }
}

export function verifySignature(tx:Transaction,source:string){
  if(tx.source!==source || tx.signatures.length!==1)invalid();
  const key=Keypair.fromPublicKey(source);
  const sig=tx.signatures[0]!;
  if(!key.signatureHint().equals(sig.hint()) || sig.signature().length!==64 ||
    !key.verify(tx.hash(),sig.signature()))invalid();
}

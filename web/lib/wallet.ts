import {StellarWalletsKit as kit} from '@creit.tech/stellar-wallets-kit/sdk';
import {Networks} from '@creit.tech/stellar-wallets-kit/types';
import {FreighterModule} from '@creit.tech/stellar-wallets-kit/modules/freighter';
import {xBullModule} from '@creit.tech/stellar-wallets-kit/modules/xbull';
import {LobstrModule} from '@creit.tech/stellar-wallets-kit/modules/lobstr';

kit.init({network:Networks.TESTNET,modules:[new FreighterModule(),new xBullModule(),new LobstrModule()]});
export const connect=()=>kit.authModal();
export const disconnect=()=>kit.disconnect();
export async function sign(envelope:string,address:string){
  if((await kit.getAddress()).address!==address)throw Error('Account changed');
  const result=await kit.signTransaction(envelope,{address,networkPassphrase:Networks.TESTNET});
  if(result.signerAddress && result.signerAddress!==address)throw Error('Account changed');
  return result.signedTxXdr;
}

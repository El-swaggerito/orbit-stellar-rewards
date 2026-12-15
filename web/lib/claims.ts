type Step='claim'|'trustline';
type Prepared={step:'nothing_to_claim'}|{step:'trustline';unsignedXdr:string}|{step:'claim';unsignedXdr:string;amount:string};
export type Receipt={txHash:string;status:string};
export type Balance={claimable:string;lifetimeEarned:string};
async function request<T>(action:string,body?:object):Promise<T>{
  const response=await fetch('/api/customer/'+action,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(!response.ok)throw Error('Request failed');
  return response.json();
}
export const balances=(address:string)=>request<Balance>(address);
export const prepare=(customerAddress:string)=>request<Prepared>('prepare',{customerAddress});
export async function approve(address:string,step:Step,amount:string,sign:(xdr:string,address:string)=>Promise<string>){
  // Get fresh time bounds, and require another review if the expected action changed.
  const next=await prepare(address);
  if(next.step!==step || (next.step==='claim' && next.amount!==amount))throw Error('Refresh required');
  const signedXdr=await sign(next.unsignedXdr,address);
  return request<Receipt>('submit',{step,signedXdr});
}

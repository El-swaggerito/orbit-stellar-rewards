export function short(value:string){return value.slice(0,6)+'…'+value.slice(-5)}
export function explorer(hash:string){return 'https://stellar.expert/explorer/testnet/tx/'+hash}
export function date(value:number|string, time=false){
  return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC',
    ...(time?{hour:'2-digit',minute:'2-digit',hour12:false}:{})}).format(new Date(value));
}

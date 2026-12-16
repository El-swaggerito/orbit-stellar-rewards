'use client';
import {useState} from 'react';
import {CheckCircle2,ChevronDown,Wallet} from 'lucide-react';
import {demoWallet} from '../../lib/demo';
import {explorer,short} from '../../lib/format';

type Options={simulated:boolean;verifier:string;rules:{milestone:string;rewardAmount:number}[]};
type Receipt={status:string;txHash:string|null;campaignId:string;label:string};
const labels:Record<string,string>={order_small:'Small order',order_medium:'Medium order',
  order_large:'Large order',repeat_customer:'Repeat customer'};
const field='mt-2 block w-full rounded-xl border border-slate-300 p-3 bg-white font-normal';
async function request<T>(action:string,body?:unknown):Promise<T>{
  const res=await fetch('/api/merchant/campaign/'+action,body?{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(res.status===401)window.location.replace('/sign-in');
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Unable to complete this step.');
  if(data.simulated!==Boolean(demoWallet))throw Error('Setup mode changed. Refresh before continuing.');
  return data;
}

export function CampaignSetup(){
  const [options,setOptions]=useState<Options>();
  const [wallet,setWallet]=useState('');
  const [name,setName]=useState('');
  const [cap,setCap]=useState('50');
  const [end,setEnd]=useState(()=>new Date(Date.now()+30*86400000).toISOString().slice(0,10));
  const [funds,setFunds]=useState('200');
  const [receipts,setReceipts]=useState<Receipt[]>([]);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [blocked,setBlocked]=useState(false);
  const rules=options?.rules??[];
  const steps=[
    {key:'create',label:'Create campaign',body:{name:name.trim(),perCustomerCap:Number(cap),endTime:Date.parse(end+'T23:59:59Z')/1000}},
    {key:'fund',label:'Fund campaign',body:{amount:Number(funds)}},
    ...rules.map(r=>({key:'add-rules',label:(labels[r.milestone]??r.milestone)+' · '+r.rewardAmount+' AXRWD',body:{milestone:r.milestone}})),
    {key:'add-verifier',label:'Register assistant',body:{}}
  ];
  const current=steps[receipts.length];
  const campaignId=receipts[0]?.campaignId;
  async function connect(){
    setBusy('Connecting…');setError('');
    try{
      const info=await request<Options>('options');
      const address=demoWallet||(await (await import('../../lib/wallet')).connect()).address;
      if(!address)throw Error();
      setWallet(address);setOptions(info);
    }catch{setError('Could not connect. Check your merchant session and testnet wallet.')}
    finally{setBusy('')}
  }
  async function advance(){
    if(!current||busy||blocked||!wallet)return;
    setError('');setBusy('Preparing…');
    let submitting=false;
    try{
      const {unsignedXdr}=await request<{unsignedXdr:string}>('prepare-'+current.key,
        {merchantAddress:wallet,campaignId,...current.body});
      setBusy(demoWallet?'Simulating…':'Approve in your wallet…');
      const signedXdr=demoWallet?'accepted-'+unsignedXdr:
        await (await import('../../lib/wallet')).sign(unsignedXdr,wallet);
      submitting=true;
      setBusy('Checking confirmation…');
      const result=await request<Receipt>('submit',{step:current.key,signedXdr});
      if(result.status!=='success'||!result.campaignId){
        if(result.txHash)setReceipts(old=>[...old,{...result,label:current.label+' · '+result.status}]);
        throw Error();
      }
      setReceipts(old=>[...old,{...result,label:current.label}]);
    }catch(e){
      if(submitting){
        setBlocked(true);
        setError('Setup paused. Check the receipt or wallet history before starting again to avoid a duplicate.');
      }else setError(e instanceof Error && e.message?e.message:'Approval cancelled. Try this step again.');
    }finally{setBusy('')}
  }
  return <details className="panel mt-7 p-5 sm:p-7">
    <summary className="row cursor-pointer list-none">
      <h2>Campaign setup</h2><span className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
        {demoWallet?'Simulated':'Stellar testnet'} <ChevronDown size={18}/></span>
    </summary>
    <p className="muted mt-3">Set up a separate rewards campaign. Your current shop stays on its existing campaign.</p>
    {!wallet?<button disabled={!!busy} className="outlineBtn mt-5" onClick={connect}>
      <Wallet size={16}/>{busy||(demoWallet?'Use demo merchant wallet':'Connect merchant wallet')}</button>:
    <div className="mt-5 grid gap-6 md:grid-cols-2">
      <div>
        <div className="row text-sm font-semibold"><span title={wallet}>Wallet {short(wallet)}</span>
          <span>{campaignId?'Campaign '+campaignId:'New campaign'}</span></div>
        <progress aria-label="Completed steps" className="w-full h-2 accent-emerald-700 mt-4" max={steps.length}
          value={receipts.filter(r=>r.status==='success').length}/>
        <ol className="grid gap-3 mt-4 text-sm">
          {steps.map(({label},i)=>{
            const receipt=receipts[i];
            return <li key={i} className="row">
              <span className="flex items-center gap-2">{receipt?.status==='success'?
                <CheckCircle2 size={17} className="text-emerald-700"/>:i+1+'.'} {label}</span>
              {receipt && (receipt.txHash?<a className="external" target="_blank" rel="noreferrer"
                href={explorer(receipt.txHash)}>Stellar Expert ↗</a>:<span className="badge">Simulated</span>)}
            </li>;
          })}
        </ol>
      </div>
      {!blocked && (current?<form className="rounded-2xl bg-emerald-50 p-5 grid content-start gap-4 text-sm font-semibold"
        onSubmit={event=>{event.preventDefault();void advance()}}>
        <p className="text-lg">Step {receipts.length+1} of {steps.length} · {current.label}</p>
        {current.key==='create' && <>
          <label>Campaign name<input className={field} required maxLength={80} value={name} placeholder="Weekend rewards"
            onChange={e=>setName(e.target.value)}/></label>
          <label>Maximum per customer (AXRWD)<input className={field} required type="number" min="1" value={cap} onChange={e=>setCap(e.target.value)}/></label>
          <label>End date (end of day, UTC)<input className={field} required type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
        </>}
        {current.key==='fund' && <label>AXRWD to transfer from your wallet to {name}
          <input className={field} required type="number" min="1" value={funds} onChange={e=>setFunds(e.target.value)}/></label>}
        {current.key==='add-rules' && <p className="muted">Approve one reward tier at a time. The repeat reward replaces the order-size reward.</p>}
        {current.key==='add-verifier' && <p className="muted break-all">Allow Orbit to record rewards after you confirm orders. Verifier address<br/>{options?.verifier}</p>}
        <button className="primary" disabled={!!busy}>{busy||(current.key==='add-rules'?'Apply tier':current.label)}</button>
      </form>:<div role="status" className="rounded-2xl bg-emerald-50 p-5">
        <h2>{demoWallet?'Simulated campaign ready':'Campaign ready'}</h2>
        <p className="my-3 break-words">{name} · {funds} AXRWD funded · {cap} per customer · Ends {end} UTC</p>
        <p className="muted">{demoWallet?'This practice campaign stays separate from the demo shop. No tokens moved.':
          'To use this campaign, set CAMPAIGN_ID='+campaignId+' on the server and restart it.'}</p>
      </div>)}
    </div>}
    {error && <p className="alert mt-4" role="alert">{error}</p>}
  </details>;
}

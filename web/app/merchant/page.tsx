'use client';
import {CampaignSetup} from './campaign-setup';
import {demoWallet} from '../../lib/demo';
import {useCallback,useEffect,useState} from 'react';
import {ArrowUpRight,ArrowDownLeft,CalendarDays,ChartPie,CheckCheck,RefreshCw,LogOut,Wallet} from 'lucide-react';
import {date,explorer,short} from '../../lib/format';

type Order={id:string;customerName:string;customerContact:string;total:number;customerWalletAddress?:string;
  items:{id:string;name:string;quantity:number}[];status:string;reward?:{status:string}};
type Data={orders:Order[];summary:{budget:{remaining:string;limit:string;warning:boolean;warnPercent:number};name:string;status:string;endTime:number;funded:string;allocated:string;claimed:string;availableUnusedFunds:string};
  recent:{orderId:string;customer:string;status:string;timestamp:string;txHash:string|null}[]};
export default function Merchant(){
  const [data,setData]=useState<Data>();
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState(false);
  const refresh=useCallback(async()=>{
    setBusy(true);setError(false);
    try{
      const res=await fetch('/api/merchant',{cache:'no-store'});
      if(res.status===401){window.location.replace('/sign-in');return}
      if(!res.ok) throw Error();
      setData(await res.json());
    }catch{setError(true)}finally{setBusy(false)}
  },[]);
  useEffect(()=>{void refresh()},[refresh]);
  const [decision,setDecision]=useState('');
  const [blocked,setBlocked]=useState<{id:string;scope:'shop'|'customer';message:string}>();
  const [notice,setNotice]=useState('');
  const pending=data?.orders.filter(o=>o.status==='pending_merchant')??[];
  async function decide(order:Order,action:'confirm'|'reject'){
    const question=action==='confirm'?'Approve this order and allocate a reward to '+order.customerWalletAddress+'?':'Reject this order?';
    if(!window.confirm(question))return;
    setBlocked(undefined);setDecision(order.id);setNotice('');
    try{
      const res=await fetch('/api/merchant/orders/'+order.id+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      const result=await res.json();
      if(res.status===409 && result.budgetLimit){
        setBlocked({id:order.id,scope:result.budgetLimit,message:result.error});
        return;
      }
      setNotice(result.error??(res.status===202?'Waiting for reward confirmation.':!res.ok?'Reward failed. Review the transaction.':
        action==='confirm'?'Order confirmed. Reward status: '+result.reward.status:'Order rejected.'));
    }catch{setNotice('Could not verify the decision. Check the order status before retrying.')}
    finally{await refresh();setDecision('')}
  }
  async function signOut(){
    try{
      const res=await fetch('/api/session',{method:'DELETE',headers:{'Content-Type':'application/json'}});
      if(res.ok){window.location.replace('/sign-in');return}
    }catch{}
    setNotice('Sign-out failed. Please try again.');
  }
  const s=data?.summary;
  return <>
    <div className="row mb-8"><div><p className="eyebrow">Merchant dashboard</p>
      <h1>{s?.name || 'Campaign overview'}</h1></div>
      <div className="flex gap-2"><button className="outlineBtn" onClick={refresh} disabled={busy}><RefreshCw size={16} className={busy?'animate-spin':''}/>Refresh</button>
      <button className="outlineBtn" onClick={signOut}><LogOut size={16}/>Sign out</button></div></div>
    <CampaignSetup/>
    {error && <p className="alert" role="alert">Could not load campaign data. Try refreshing.</p>}
    {!s && busy && <p role="status">Loading campaign…</p>}
    {s && data && <>
      <div className="flex flex-wrap items-center gap-4 my-7 text-sm text-slate-600">
        <span className="badge"><i/>{s.status}</span><span className="flex items-center gap-2"><CalendarDays size={16}/> Ends {date(s.endTime*1000)} UTC</span></div>
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
        {([['Funded',s.funded,Wallet],['Allocated',s.allocated,ChartPie],['Claimed',s.claimed,CheckCheck],['Unused',s.availableUnusedFunds,ArrowDownLeft]] as const).map(([label,value,Icon])=>
          <article key={label} className="stat"><div className="row">{label}<Icon size={19}/></div>
            <strong>{value}</strong> <small>AXRWD</small></article>)}
      </section>
      {s.budget && <section className="panel mt-5 p-5">
        <div className="row"><strong>Daily reward budget</strong>
          <span>{s.budget.remaining} of {s.budget.limit} AXRWD left</span></div>
        <p className="muted mt-1">Includes pending rewards. Resets at 00:00 UTC.</p>
        {s.budget.warning && <p role="alert" className="mt-3 rounded-xl bg-amber-100 p-3 text-amber-950">
          {s.budget.remaining==='0'?'Daily budget exhausted.':'At least '+s.budget.warnPercent+'% of today’s budget is in use.'}
          {' '}Orders that exceed the budget stay pending.</p>}
      </section>}
      <section className="panel mt-8">
        <div className="row p-6"><h2>Orders</h2><span className="badge">{pending.length} pending</span></div>
        {notice && <p className="px-6 pb-4" role="status">{notice}</p>}
        {!pending.length && <p className="muted px-6 pb-6">No orders awaiting approval.</p>}
        {pending.map(o=><article key={o.id} className="border-t border-slate-200 p-6 wrap-anywhere">
          <div className="row"><strong>{o.customerName}</strong><strong>₦{o.total.toLocaleString('en-NG')}</strong></div>
          <p className="muted">{o.customerContact} · {o.id}</p>
          <p className="my-3">{o.items.map(i=>i.quantity+' × '+i.name).join(', ')}</p>
          <p className="muted break-all">{o.customerWalletAddress||'No wallet provided. Approval requires a wallet.'}</p>
          {blocked?.id===o.id && <p className="alert mt-3" role="alert">{blocked.message}</p>}
          <div className="flex gap-3 mt-4">
            <button className="primary max-w-64" disabled={!!decision||!o.customerWalletAddress||o.reward?.status==='pending'} onClick={()=>decide(o,'confirm')}>
              {decision===o.id?'Updating…':blocked?.id===o.id?
                (blocked.scope==='shop'?'Shop limit · Retry':'Customer limit · Retry'):o.reward?.status==='failed'?'Retry reward':o.reward?.status??'Confirm'}</button>
            <button className="outlineBtn" disabled={!!decision||o.reward?.status==='pending'} onClick={()=>decide(o,'reject')}>Reject</button>
          </div>
        </article>)}
      </section>
      {s.budget && <section className="panel mt-5 p-5">
        <div className="row"><strong>Daily reward budget</strong>
          <span>{s.budget.remaining} of {s.budget.limit} AXRWD left</span></div>
        <p className="muted mt-1">Includes pending rewards. Resets at 00:00 UTC.</p>
        {s.budget.warning && <p role="alert" className="mt-3 rounded-xl bg-amber-100 p-3 text-amber-950">
          {s.budget.remaining==='0'?'Daily budget exhausted.':'At least '+s.budget.warnPercent+'% of today’s budget is in use.'}
          {' '}Orders that exceed the budget stay pending.</p>}
      </section>}
      <section className="panel mt-8"><div className="row p-6"><h2>Recent rewards</h2><span className="muted">Latest 50 orders</span></div>
        {!data.recent.length?<p className="p-6">No orders recorded yet.</p>:<table><thead><tr>
          {['Order','Customer','Status','Time (UTC)','Transaction'].map(k=><th key={k}>{k}</th>)}
        </tr></thead><tbody>{data.recent.map(r=><tr key={r.orderId}>
          <td data-label="Order"><strong>{r.orderId}</strong></td>
          <td data-label="Customer"><code title={r.customer}>{short(r.customer)}</code></td>
          <td data-label="Status"><span className="badge capitalize" data-status={r.status}>{r.status.replaceAll('_',' ')}</span></td>
          <td data-label="Time (UTC)">{date(r.timestamp,true)}</td>
          <td data-label="Transaction">{r.txHash?<a className="external" href={explorer(r.txHash)} target="_blank" rel="noreferrer">{short(r.txHash)}<ArrowUpRight size={15}/></a>:demoWallet?'Simulated':'—'}</td>
        </tr>)}</tbody></table>}
      </section>
    </>}
  </>;
}

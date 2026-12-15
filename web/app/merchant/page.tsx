'use client';
import {useCallback,useEffect,useState} from 'react';
import {ArrowUpRight,ArrowDownLeft,CalendarDays,ChartPie,CheckCheck,RefreshCw,Wallet} from 'lucide-react';
import {date,explorer,short} from '../../lib/format';

type Data={summary:{name:string;status:string;endTime:number;funded:string;allocated:string;claimed:string;availableUnusedFunds:string};
  recent:{orderId:string;customer:string;status:string;timestamp:string;txHash:string|null}[]};
export default function Merchant(){
  const [data,setData]=useState<Data>();
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState(false);
  const refresh=useCallback(async()=>{
    setBusy(true);setError(false);
    try{
      const res=await fetch('/api/merchant',{cache:'no-store'});
      if(!res.ok) throw Error();
      setData(await res.json());
    }catch{setError(true)}finally{setBusy(false)}
  },[]);
  useEffect(()=>{void refresh()},[refresh]);
  const s=data?.summary;
  return <>
    <div className="row mb-8"><div><p className="eyebrow">Merchant dashboard</p>
      <h1>{s?.name || 'Campaign overview'}</h1></div>
      <button className="outlineBtn" onClick={refresh} disabled={busy}><RefreshCw size={16} className={busy?'animate-spin':''}/>Refresh</button></div>
    {error && <p className="alert" role="alert">Could not load campaign data. Try refreshing.</p>}
    {!s && busy && <p role="status">Loading campaign…</p>}
    {s && data && <>
      <div className="flex flex-wrap items-center gap-4 mb-7 text-sm text-slate-600">
        <span className="badge"><i/>{s.status}</span><span className="flex items-center gap-2"><CalendarDays size={16}/> Ends {date(s.endTime*1000)} UTC</span></div>
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
        {([['Funded',s.funded,Wallet],['Allocated',s.allocated,ChartPie],['Claimed',s.claimed,CheckCheck],['Unused',s.availableUnusedFunds,ArrowDownLeft]] as const).map(([label,value,Icon])=>
          <article key={label} className="stat"><div className="row">{label}<Icon size={19}/></div>
            <strong>{value}</strong> <small>AXRWD</small></article>)}
      </section>
      <section className="panel mt-8"><div className="row p-6"><h2>Recent rewards</h2><span className="muted">Latest 50 orders</span></div>
        {!data.recent.length?<p className="p-6">No orders recorded yet.</p>:<table><thead><tr>
          {['Order','Customer','Status','Time (UTC)','Transaction'].map(k=><th key={k}>{k}</th>)}
        </tr></thead><tbody>{data.recent.map(r=><tr key={r.orderId}>
          <td data-label="Order"><strong>{r.orderId}</strong></td>
          <td data-label="Customer"><code title={r.customer}>{short(r.customer)}</code></td>
          <td data-label="Status"><span className="badge capitalize" data-status={r.status}>{r.status.replaceAll('_',' ')}</span></td>
          <td data-label="Time (UTC)">{date(r.timestamp,true)}</td>
          <td data-label="Transaction">{r.txHash?<a className="external" href={explorer(r.txHash)} target="_blank" rel="noreferrer">{short(r.txHash)}<ArrowUpRight size={15}/></a>:'—'}</td>
        </tr>)}</tbody></table>}
      </section>
    </>}
  </>;
}

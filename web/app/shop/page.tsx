'use client';
import {demoWallet} from '../../lib/demo';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Send,Wallet,Utensils,CheckCircle2} from 'lucide-react';
import {short} from '../../lib/format';

type Line={user:boolean;text:string};
export default function Shop(){
  const [lines,setLines]=useState<Line[]>([]);
  const [message,setMessage]=useState('');
  const [wallet,setWallet]=useState(demoWallet);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const end=useRef<HTMLDivElement>(null);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'})},[lines,busy]);
  async function connect(){
    setBusy(true);setError('');
    try{
      const kit=await import('../../lib/wallet');
      const account=await kit.connect();
      setWallet(account.address);
    }catch{setError('Could not connect your wallet. You can also order without one.')}
    finally{setBusy(false)}
  }
  async function send(text:string){
    if(busy || !text.trim())return;
    setBusy(true);setError('');setMessage('');
    setLines(old=>[...old,{user:true,text}]);
    try{
      const sessionId=sessionStorage.getItem('shop-session')||crypto.randomUUID();
      sessionStorage.setItem('shop-session',sessionId);
      const response=await fetch('/api/assistant/chat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({sessionId,message:text.trim()+(wallet?'\nMy public rewards wallet is '+wallet:'')})});
      const data=await response.json();
      if(!response.ok){setError(data.error);setMessage(text);return}
      setLines(old=>[...old,{user:false,text:data.reply}]);
    }catch{setMessage(text);setError('Could not reach the shop. Please try again.')}
    finally{setBusy(false)}
  }
  function submit(event:FormEvent){event.preventDefault();void send(message)}
  return <section className="shop panel">
    <div className="shopHead"><Utensils aria-hidden size={28}/><div><h1>Amaka’s Kitchen</h1><p>Lagos · Order with our AI assistant</p></div></div>
    <div className="shopTools">
      <button className="outlineBtn" disabled={busy||!!wallet} onClick={connect}>
        {wallet?<CheckCircle2 size={16}/>:<Wallet size={16}/>}{demoWallet?'Demo wallet':wallet?short(wallet):'Connect wallet'}
      </button>
      <span>{demoWallet?'A sample wallet is connected. No extension needed.':wallet?'Your rewards wallet will be included with your order.':'Optional for orders. Connect before ordering to receive rewards.'}</span>
    </div>
    <div className="chatLog" role="log" aria-label="Order conversation">
      <div className="bubble">{demoWallet?'Try the menu, then choose Demo order. After placing it, open Merchant to approve it.': 'Welcome! What would you like today? I can show you the menu, take an order or check your rewards.'}</div>
      {!lines.length && <div className="flex flex-wrap gap-2">{['Show the menu','How do rewards work?'].map(t=>
        <button disabled={busy} className="outlineBtn" key={t} onClick={()=>send(t)}>{t}</button>)}</div>}
      {lines.map((line,i)=><div className={'bubble '+(line.user?'mine':'')} key={i}>{line.text}</div>)}
      {busy&&<p className="muted">One moment…</p>}
      {error&&<p role="alert" className="alert">{error}</p>}<div ref={end}/>
      {demoWallet && <div className="flex flex-wrap gap-2">
        {lines.at(-1)?.text.includes('Reply "Place demo order"')?
          <button className="outlineBtn" disabled={busy} onClick={()=>send('Place demo order')}>Place demo order</button>:
          ['Demo order','Small order','Large order'].map(label=>
            <button key={label} className="outlineBtn" disabled={busy} onClick={()=>send(label)}>{label}</button>)}
      </div>}
    </div>
    <form className="compose" onSubmit={submit}><input aria-label="Message" placeholder="Type your order…" maxLength={900} value={message}
      onChange={e=>setMessage(e.target.value)}/><button className="primary" aria-label="Send message" disabled={busy||!message.trim()}><Send size={19}/></button></form>
    <p className="muted px-5 pb-4">{demoWallet?'Scripted replies · Use the buttons to try the sample order.':'Orders need merchant approval. Chat may be sent to an AI provider. Never share passwords or private keys.'}</p>
  </section>
}

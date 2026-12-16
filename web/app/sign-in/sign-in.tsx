'use client';
import {useState,type FormEvent} from 'react';
import {Store,LogIn} from 'lucide-react';

export default function SignIn({demo}:{demo?:string}){
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent){
    event.preventDefault();
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username,password})});
      if(response.ok){window.location.replace('/merchant');return}
      setError((await response.json()).error);
    }catch{setError('Could not sign in. Please try again.')}
    setBusy(false);
  }
  const field='block w-full mt-2 rounded-xl border border-slate-300 p-3 font-normal outline-emerald-700';
  return <section className="panel max-w-md mx-auto p-6 sm:p-9">
    <div className="eyebrow flex items-center gap-2"><Store size={18}/>Orbit merchant</div>
    <h1 className="text-3xl">Merchant sign-in</h1>
    <p className="muted mt-2 mb-6">Review orders and manage customer rewards.</p>
    {demo && <aside className="rounded-xl bg-emerald-50 p-4 mb-5 text-sm text-emerald-950">
      <strong>Demo credentials</strong>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 my-3">
        <dt>Username</dt><dd>merchant</dd><dt>Password</dt><dd className="font-mono break-all">{demo}</dd>
      </dl>
      <button type="button" className="outlineBtn w-full" onClick={()=>{
        setUsername('merchant');setPassword(demo);setError('');
      }}>Fill demo credentials</button>
    </aside>}
    <form className="grid gap-5 text-sm font-semibold" onSubmit={submit}>
      <label>Username<input required className={field} name="username" autoComplete="username"
        value={username} onChange={event=>setUsername(event.target.value)}/></label>
      <label>Password<input required type="password" className={field} name="password" autoComplete="current-password"
        value={password} onChange={event=>setPassword(event.target.value)}/></label>
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LogIn size={18}/>{busy?'Signing in…':'Sign in'}</button>
    </form>
  </section>;
}

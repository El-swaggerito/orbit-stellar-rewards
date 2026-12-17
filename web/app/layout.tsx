import {demoWallet} from '../lib/demo';
import type {ReactNode} from 'react';
import {Header} from './header';
import './globals.css';
export const metadata = {title:'Orbit · Order rewards',description:'Manage and collect your Stellar testnet rewards.'};
export default function Layout({children}:{children:ReactNode}){
  return <html lang="en"><body><Header/>
    {demoWallet && process.env.NEXT_PUBLIC_HOSTED_DEMO==='1' &&
      <aside className="bg-emerald-950 text-white text-center text-sm px-4 py-3">
        <strong>Simulated demo, resets daily</strong> · Shared shop and sample wallet. Use sample data only.
      </aside>}
    <main>{children}</main>
    <footer>{demoWallet?<><strong>Simulated mode</strong><span>Demo · No real payments or tokens</span></>:<>Orbit rewards <span>Stellar testnet · Test tokens have no cash value</span></>}</footer></body></html>;
}

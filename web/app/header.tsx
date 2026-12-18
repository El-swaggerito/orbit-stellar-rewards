'use client';
import {demoWallet} from '../lib/demo';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {Orbit} from 'lucide-react';
export function Header(){
  const path=usePathname();
  return <header><div className="shell">
    <Link href="/" className="brand"><Orbit size={29} strokeWidth={2.3}/>Orbit</Link>
    <nav aria-label="Main">{[['/','Home'],['/shop','Shop'],['/claim','My rewards'],['/merchant','Merchant']].map(([href,label])=>
      href==='/merchant'?<a key={href} href={href} aria-current={path===href?'page':undefined}>{label}</a>:<Link key={href} href={href} aria-current={path===href?'page':undefined}>{label}</Link>)}</nav>
    <span className="network"><i/>{demoWallet?'Demo':'Testnet'}</span>
  </div></header>;
}

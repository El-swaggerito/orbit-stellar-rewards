import type {ReactNode} from 'react';
import {Header} from './header';
import './globals.css';
export const metadata = {title:'Orbit · Order rewards',description:'Manage and collect your Stellar testnet rewards.'};
export default function Layout({children}:{children:ReactNode}){
  return <html lang="en"><body><Header/><main>{children}</main>
    <footer>Orbit rewards <span>Stellar testnet · Test tokens have no cash value</span></footer></body></html>;
}

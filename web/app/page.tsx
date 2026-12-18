import type {Metadata} from 'next';
import {links} from '../lib/public-links';
import {Landing} from './landing/landing';

const title = 'Orbit · Chat orders and loyalty rewards for Nigerian merchants';
const description = 'Take orders in chat, approve rewards and let customers claim them in their wallets on Stellar testnet. Try the simulated demo without keys.';

export const metadata: Metadata = {
  metadataBase: new URL(links.home),
  title,
  description,
  openGraph: {type: 'website', siteName: 'Orbit', title, description, url: links.home},
};

export default function Home() {
  return <Landing/>;
}

import {
  ArrowDown, ArrowRight, ArrowUpRight, CheckCircle2, ClipboardCheck, Gift,
  Layers, MessageCircle, ReceiptText, RefreshCw, ShieldCheck, SlidersHorizontal,
  Store, Wallet, type LucideIcon,
} from 'lucide-react';
import {links} from '../../lib/public-links';
import s from './landing.module.css';

function DemoLink() {
  return <a className={`primary ${s.action}`} href={links.shop}>
    Try the demo <ArrowRight size={18} aria-hidden="true"/>
  </a>;
}

function Hero() {
  return <section className={s.hero} aria-labelledby="headline">
    <div>
      <p className="eyebrow">For small Nigerian merchants</p>
      <h1 id="headline">Turn chat orders into rewards <span>customers own.</span></h1>
      <p className={s.lead}>Take orders in chat, approve each one yourself and let customers collect rewards in their own wallets.</p>
      <div className={s.actions}>
        <DemoLink/>
        <a className={`outlineBtn ${s.action}`} href="#how-it-works">See how it works <ArrowDown size={16} aria-hidden="true"/></a>
      </div>
      <p className="muted">Runs on Stellar testnet. Open source.</p>
    </div>
    <figure className={`panel rewardCard rewardTop ${s.example}`} aria-label="Example of a first order and its reward">
      <div className="orbits" aria-hidden="true"><div><Gift size={46} strokeWidth={1.6}/></div></div>
      <div className={s.message}><MessageCircle size={20} aria-hidden="true"/>One jollof and a zobo, please.</div>
      <figcaption>
        <span><CheckCircle2 size={17} aria-hidden="true"/> Merchant approved</span>
        <strong>₦3,100 order <ArrowRight size={17} aria-hidden="true"/> 2 AXRWD</strong>
      </figcaption>
    </figure>
  </section>;
}

type Item = [LucideIcon, string, string];
const steps: Item[] = [
  [MessageCircle, 'Order in chat', 'A customer picks a meal and adds a wallet for rewards.'],
  [ReceiptText, 'Get a total', 'The AI assistant creates a pending order. The server adds up the catalog prices.'],
  [ClipboardCheck, 'Review and approve', 'The merchant checks the order and decides whether to approve it.'],
  [Wallet, 'Claim the reward', 'The customer signs the claim in their own wallet.'],
];
const features: Item[] = [
  [Layers, 'Reward tiers', 'First orders earn by size. A repeat-customer bonus replaces the size tier on later orders.'],
  [SlidersHorizontal, 'Campaign setup', 'A wizard guides you through funding, reward rules and verifier setup.'],
  [ShieldCheck, 'Daily limits', 'Cap rewards for the shop and each customer. Orders over budget stay pending.'],
  [RefreshCw, 'Transaction recovery', 'Orbit checks uncertain transactions against Stellar before allowing a retry.'],
  [Store, 'A key-free demo', 'Try the whole flow with scripted chat, a sample wallet and simulated rewards.'],
];

function ItemCard({item: [Icon, title, body]}: {item: Item}) {
  return <li className="panel">
    <Icon size={26} strokeWidth={1.7} aria-hidden="true"/>
    <h3>{title}</h3><p>{body}</p>
  </li>;
}

function Walkthrough() {
  return <>
    <section className={s.split}>
      <h2>Orders happen in chat. Loyalty is harder to track.</h2>
      <p>When lunch orders pile up, a regular’s fifth visit is easy to miss. Card-based loyalty programs can cost too much for a small kitchen. Both sides need a simple way to check what’s been earned.</p>
    </section>
    <section id="how-it-works">
      <p className="eyebrow">How it works</p>
      <h2>From a message to a wallet</h2>
      <ol className={s.cards}>{steps.map(item => <ItemCard key={item[1]} item={item}/>)}</ol>
    </section>
    <section className={`panel rewardTop ${s.safety}`}>
      <ShieldCheck size={36} aria-hidden="true"/>
      <h2>The AI can never pay anyone.</h2>
      <p>The assistant can only create pending orders. Prices come from the server’s catalog. Only a signed-in merchant can approve an order, and daily limits cap rewards. We test against price manipulation and prompt injection.</p>
    </section>
    <section>
      <p className="eyebrow">Merchant tools</p>
      <h2>Set the rules for your shop</h2>
      <ul className={s.cards}>{features.map(item => <ItemCard key={item[1]} item={item}/>)}</ul>
    </section>
  </>;
}

function Evidence() {
  return <>
    <section className={s.split}>
      <h2>Why Stellar?</h2>
      <p>Low fees make small rewards practical. Fast settlement lets customers receive tokens directly in a wallet without card rails. Orbit runs on Stellar testnet, where tokens have no cash value.</p>
    </section>
    <section>
      <h2>Proof, not promises</h2>
      <p className={s.lead}>The hosted demo is simulated. Explore the separate Stellar testnet transactions and the code behind them.</p>
      <div className={s.actions}>
        {[[links.contract, 'Campaign on Stellar Expert'], [links.transactions, 'Testnet transactions'], [links.repo, 'Source on GitHub']].map(([href, label]) =>
          <a key={href} className="external" href={href}>{label} <ArrowUpRight size={16} aria-hidden="true"/></a>)}
      </div>
    </section>
    <section className={s.split}>
      <h2>Built on Axionvera</h2>
      <p>Orbit uses the <a href={links.network}>Axionvera campaign contract</a> and <a href={links.sdk}>SDK</a> for rewards and claims. Orbit adds chat ordering, merchant approval and daily spending limits.</p>
    </section>
  </>;
}

export function Landing() {
  return <div className={s.home}>
    <Hero/>
    <Walkthrough/>
    <Evidence/>
    <section className={`panel ${s.finish}`}>
      <h2>Try your first order</h2>
      <DemoLink/>
    </section>
    <div className={s.resources} role="group" aria-label="Project resources">
      <a href={links.repo}>GitHub</a><a href={links.readme}>README</a>
      <a href={links.license}>MIT license</a><a href={links.notices}>Third-party licenses</a>
    </div>
  </div>;
}

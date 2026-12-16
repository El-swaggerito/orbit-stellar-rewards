'use client';
import {demoWallet} from '../../lib/demo';
import {useState} from 'react';
import {ArrowUpRight,CheckCircle2,Gift,LogOut,RefreshCw,ShieldCheck,Wallet} from 'lucide-react';
import {approve,balances,prepare,type Balance,type Receipt} from '../../lib/claims';
import {explorer} from '../../lib/format';

export default function Claim(){
  const [address,setAddress]=useState('');
  const [balance,setBalance]=useState<Balance>();
  const [enable,setEnable]=useState(false);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [receipt,setReceipt]=useState<Receipt>();
  const [notice,setNotice]=useState('');
  async function refresh(account:string){
    setBusy('Checking rewards…');setError('');setBalance(undefined);
    try{
      const b=await balances(account);
      const next=await prepare(account);
      setEnable(next.step==='trustline');
      setBalance({...b,claimable:next.step==='claim'?next.amount:next.step==='nothing_to_claim'?'0':b.claimable});
    }catch{setError('Could not check rewards. Use a funded Stellar testnet account and try again.')}
    finally{setBusy('')}
  }
  async function connect(){
    setError('');setBusy('Connecting…');
    try {
      if(demoWallet){setAddress(demoWallet);await refresh(demoWallet);return}
      const wallet=await import('../../lib/wallet');
      const {address}=await wallet.connect();
      setAddress(address);await refresh(address);
    }catch{setError('Wallet connection was not completed. Check your wallet and try again.')}
    finally{setBusy('')}
  }
  async function disconnect(){
    setAddress('');setBalance(undefined);setNotice('');setReceipt(undefined);setError('');setEnable(false);
    if(!demoWallet)await (await import('../../lib/wallet')).disconnect().catch(()=>{});
  }
  async function claim(){
    if(!balance)return;
    setBusy('Preparing…');setError('');setReceipt(undefined);setNotice('');
    try{
      const result=await approve(address,enable?'trustline':'claim',balance.claimable,async(xdr,a)=>{
        if(demoWallet){
          if(!xdr.startsWith('demo-'))throw Error('Unexpected demo receipt');
          return 'accepted-'+xdr;
        }
        const wallet=await import('../../lib/wallet');
        setBusy('Approve in your wallet…');
        const signed=await wallet.sign(xdr,a);
        setBusy('Waiting for confirmation…');return signed;
      });
      setReceipt(result);
      if(result.status==='success'){
        setNotice(enable?'Receiving enabled. You can now claim your rewards.':balance.claimable+' AXRWD claimed.');
        await refresh(address);
      }else if(result.status==='failed')setError('The transaction failed. Refresh your balance before trying again.');
      else setNotice('Still waiting for confirmation. Check the transaction before trying again.');
    }catch{setError('Could not confirm this step. Refresh your balance and check your wallet before trying again.')}
    finally{setBusy('')}
  }
  const empty=balance?.claimable==='0';
  return <section className="claimWrap">
    <div className="claimIntro">
      <p className="eyebrow">Customer rewards</p>
      <h1>Collect your rewards</h1>
      <p>{demoWallet?'Use the sample wallet to collect rewards after merchant approval.':'Connect your Stellar wallet to see what you’ve earned from confirmed orders.'}</p>
    </div>
    <div className="panel rewardCard">
      <div className="rewardTop">
        <div className="orbits" aria-hidden="true"><div><Gift size={44} strokeWidth={1.6}/></div></div>
        <div className="relative"><p>Ready to claim</p><div className="figure">{balance?.claimable??'—'} <small>AXRWD</small></div>
        <p className="earned">Lifetime earned <strong>{balance?.lifetimeEarned??'—'} AXRWD</strong></p></div>
      </div>
      <div className="p-6 sm:p-8">
        {address && <div className="mb-5"><div className="row"><strong>Connected wallet</strong><div className="flex">
          <button className="icon" aria-label="Refresh balance" disabled={!!busy} onClick={()=>refresh(address)}><RefreshCw size={17}/></button>
          <button className="icon" aria-label="Disconnect wallet" disabled={!!busy} onClick={disconnect}><LogOut size={17}/></button>
        </div></div><code className="break-all muted">{address}</code></div>}
        {address && balance && enable && <div className="info"><strong>Enable receiving reward tokens</strong>
          <p>Your wallet needs permission to receive AXRWD. Approve this once in your wallet. Stellar reserves a small amount of XLM while this is enabled. You’ll approve the claim separately.</p></div>}
        {error && <p role="alert" className="alert">{error}</p>}
        {notice && <p role="status" className="flex gap-2 mb-3"><CheckCircle2 className="shrink-0" size={20}/>{notice}</p>}
        {receipt && !demoWallet && <a className="external mb-4" href={explorer(receipt.txHash)} target="_blank" rel="noreferrer">View on Stellar Expert <ArrowUpRight size={15}/></a>}
        <button className="primary" disabled={!!busy || (!!address && !!balance && empty && !enable)}
          onClick={!address?connect:!balance?()=>refresh(address):claim}>
          {!busy && <Wallet size={20}/>}{busy || (!address?(demoWallet?'Use demo wallet':'Connect wallet'):!balance?'Retry':enable?'Enable receiving reward tokens':empty?'Nothing to claim':'Claim '+balance.claimable+' AXRWD')}
        </button>
        <p className="flex items-center justify-center gap-2 text-center muted mt-4"><ShieldCheck size={17}/>{demoWallet?'This claim only changes the local demo balance.':'You approve every step in your wallet.'}</p>
      </div>
    </div>
  </section>
}

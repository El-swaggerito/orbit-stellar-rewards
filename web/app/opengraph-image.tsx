import {ImageResponse} from 'next/og';
import {Orbit, Gift} from 'lucide-react';

export const alt = 'Orbit · Turn chat orders into rewards customers own.';
export const size = {width: 1200, height: 630};
export const contentType = 'image/png';
export const dynamic = 'force-static';

export default function ShareImage() {
  return new ImageResponse(
    <div style={{display:'flex', width:'100%', height:'100%', background:'#0d4038', color:'white'}}>
      <div style={{display:'flex', flexDirection:'column', padding:76, justifyContent:'space-between'}}>
        <div style={{display:'flex', alignItems:'center', gap:16, fontSize:54, fontWeight:700}}>
          <Orbit size={58} color="#d5fca1"/>Orbit
        </div>
        <div style={{display:'flex', width:680, fontSize:76, lineHeight:1.05, letterSpacing:-3, fontWeight:700}}>
          Turn chat orders into rewards customers own.
        </div>
        <div style={{fontSize:30, color:'#d5fca1'}}>Stellar testnet · Open source</div>
      </div>
      <div style={{position:'absolute', right:142, top:215, display:'flex', width:200, height:200,
        borderRadius:'50%', background:'#d5fca1', alignItems:'center', justifyContent:'center'}}>
        {[320,440,560].map((width, i) =>
          <div key={width} style={{position:'absolute', width, height:width*.76, border:'2px solid #b9ffca40',
            borderRadius:'50%', transform:`rotate(-${20+i*15}deg)`}}/>)}
        <Gift size={100} color="#134b3b" strokeWidth={1.6}/>
      </div>
    </div>, size
  );
}

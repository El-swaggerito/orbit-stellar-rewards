import {demoWallet} from '../../lib/demo';
import SignIn from './sign-in';

export const dynamic='force-dynamic';
export default function Page(){
  // Only pass the public fixture, never the configured merchant password.
  const demo=demoWallet && process.env.ORBIT_SIMULATED==='1' ? 'orbit-judge-demo' : undefined;
  return <SignIn demo={demo}/>;
}

import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {buildDemo} from './demo.js';
import {budgetSettings} from './rewards/budget.js';

export const dayMs=24*60*60*1000;

// Swap the entire demo, including sessions, orders, receipts and wizard tickets.
// The stable loopback address lets Next keep serving during the swap.
export async function hostedState(key:string,origin:string,interval=dayMs){
  async function fresh(){
    const dir=mkdtempSync(join(tmpdir(),'orbit-public-'));
    const clean=()=>rmSync(dir,{force:true,recursive:true});
    try{
      const app=await buildDemo('testnet',dir,key,origin,
        budgetSettings.parse({REWARD_PER_CUSTOMER_DAILY_LIMIT:'100'}),true);
      await app.ready();
      return {app,clean,active:0,retired:false};
    }catch(error){clean();throw error}
  }
  let current=await fresh();
  async function retire(state:typeof current){
    state.retired=true;
    if(!state.active){
      await state.app.close();
      state.clean();
    }
  }
  const server=createServer((req,res)=>{
    const state=current;
    state.active++;
    res.once('close',()=>{
      state.active--;
      if(state.retired && !state.active)void retire(state);
    });
    state.app.routing(req,res);
  });
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const socket=server.address();
  if(!socket||typeof socket==='string')throw Error('Private demo listener unavailable');
  async function reset(){
    const next=await fresh();
    const old=current;
    current=next;
    await retire(old);
  }
  // Fail closed if reset fails. The host starts a clean instance.
  const timer=setInterval(()=>void reset().catch(()=>process.exit(1)),interval);
  timer.unref();
  return {url:'http://127.0.0.1:'+socket.port,reset,async close(){
    clearInterval(timer);
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    await retire(current);
  }};
}

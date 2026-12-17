import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, statSync, existsSync, linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Order } from '../config.js';

export type Result = {
  status: 'rewarded' | 'already_rewarded' | 'pending' | 'failed';
  txHash: string | null;
  rewardAmount: string | null;
};
export class ServiceError extends Error {
  constructor(message: string, readonly httpStatus = 409) { super(message); }
}
type Reservation = { timestamp?:string; reservedAmount?:string };
type Record = Reservation & { expiresAt?: number; order: Order; result: Result };

export class OrderStore {
  constructor(private readonly dir: string) { mkdirSync(dir, {recursive: true, mode: 0o700}); }
  private rows() {
    return readdirSync(this.dir).filter(name => name.endsWith('.json')).map(name => {
      const file = join(this.dir,name);
      const row:Record = JSON.parse(readFileSync(file,'utf8'));
      const timestamp=row.timestamp ?? statSync(file).mtime.toISOString();
      // Records created before maxTime was stored used a 180-second SDK timeout.
      return {...row,timestamp,expiresAt:row.expiresAt ?? Math.ceil(Date.parse(timestamp)/1000)+180};
    });
  }
  forDay(day:string){ return this.rows().filter(row=>row.timestamp.slice(0,10)===day); }
  pending(){ return this.rows().filter(row=>row.result.status==='pending'); }
  recent() {
    return this.rows().map(({order,result,timestamp})=>({
      orderId:order.orderId,customer:order.customerAddress,status:result.status,txHash:result.txHash,timestamp
    })).sort((a,b) => b.timestamp.localeCompare(a.timestamp)).slice(0,50);
  }
  private path({orderId}: Pick<Order,'orderId'>) {
    return join(this.dir, createHash('sha256').update(orderId).digest('hex') + '.json');
  }
  lookup(orderId:string):Record|undefined{
    const file=this.path({orderId});
    if(existsSync(file))return JSON.parse(readFileSync(file,'utf8'));
  }
  get(order: Order): Result | undefined {
    const row=this.lookup(order.orderId);
    if(!row)return;
    if (row.order.customerAddress !== order.customerAddress || row.order.milestone !== order.milestone)
      throw new ServiceError('Order ID already belongs to another customer or milestone');
    return row.result;
  }
  // A hard link publishes the complete record only if the destination does not exist.
  reserve(order: Order, result: Result, expiresAt?:number, reservation?:Reservation): boolean {
    // Only the single serialized writer can replace a terminal failure.
    const retry=this.get(order)?.status==='failed';
    const tmp = this.write(order, result, expiresAt,reservation);
    if(retry){renameSync(tmp,this.path(order));return true;}
    try { linkSync(tmp, this.path(order)); return true; }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw e;
    } finally { unlinkSync(tmp); }
  }
  complete(order: Order, result: Result) {
    // Settlement may happen after midnight. Charge the original approval day.
    const prior=this.lookup(order.orderId);
    renameSync(this.write(order, result,undefined,{timestamp:prior?.timestamp,reservedAmount:prior?.reservedAmount}), this.path(order));
    return result;
  }
  private write(order: Order, result: Result, expiresAt?:number, reservation?:Reservation) {
    const tmp = join(this.dir, randomUUID() + '.tmp');
    writeFileSync(tmp, JSON.stringify({order, result, expiresAt, reservedAmount:reservation?.reservedAmount, timestamp:reservation?.timestamp??new Date().toISOString()}), {flag: 'wx', mode: 0o600, flush: true});
    return tmp;
  }
}

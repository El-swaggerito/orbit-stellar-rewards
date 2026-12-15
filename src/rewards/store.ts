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
type Record = { timestamp?: string; order: Order; result: Result };

export class OrderStore {
  constructor(private readonly dir: string) { mkdirSync(dir, {recursive: true, mode: 0o700}); }
  recent() {
    return readdirSync(this.dir).filter(name => name.endsWith('.json')).map(name => {
      const file = join(this.dir, name);
      const {order, result, timestamp}: Record = JSON.parse(readFileSync(file, 'utf8'));
      return {orderId:order.orderId, customer:order.customerAddress, status:result.status,
        txHash:result.txHash, timestamp:timestamp ?? statSync(file).mtime.toISOString()};
    }).sort((a,b) => b.timestamp.localeCompare(a.timestamp)).slice(0,50);
  }
  private path(order: Order) {
    return join(this.dir, createHash('sha256').update(order.orderId).digest('hex') + '.json');
  }
  get(order: Order): Result | undefined {
    const file = this.path(order);
    if (!existsSync(file)) return;
    const row: Record = JSON.parse(readFileSync(file, 'utf8'));
    if (row.order.customerAddress !== order.customerAddress || row.order.milestone !== order.milestone)
      throw new ServiceError('Order ID already belongs to another customer or milestone');
    return row.result;
  }
  // A hard link publishes the complete record only if the destination does not exist.
  reserve(order: Order, result: Result): boolean {
    const tmp = this.write(order, result);
    try { linkSync(tmp, this.path(order)); return true; }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw e;
    } finally { unlinkSync(tmp); }
  }
  complete(order: Order, result: Result) {
    renameSync(this.write(order, result), this.path(order));
    return result;
  }
  private write(order: Order, result: Result) {
    const tmp = join(this.dir, randomUUID() + '.tmp');
    writeFileSync(tmp, JSON.stringify({order, result, timestamp:new Date().toISOString()}), {flag: 'wx', mode: 0o600, flush: true});
    return tmp;
  }
}

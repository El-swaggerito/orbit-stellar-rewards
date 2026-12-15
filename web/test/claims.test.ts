import {it,expect,vi,afterEach} from 'vitest';
import {approve} from '../lib/claims';
import {explorer} from '../lib/format';
afterEach(()=>vi.unstubAllGlobals());
it.each(['claim','trustline'] as const)('requests a separate wallet signature for %s',async step=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({step,unsignedXdr:'unsigned',amount:'4'}))
    .mockResolvedValueOnce(Response.json({status:'success',txHash:'sample'}));
  vi.stubGlobal('fetch',fetcher);
  const sign=vi.fn().mockResolvedValue('signed');
  const result=await approve('customer',step,'4',sign);
  expect(sign).toHaveBeenCalledWith('unsigned','customer');
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({step,signedXdr:'signed'});
  expect(explorer(result.txHash)).toBe('https://stellar.expert/explorer/testnet/tx/sample');
});
it.each([{step:'nothing_to_claim'},{step:'trustline'},{step:'claim',amount:'5'}])('requires a new review when preparation changes',async value=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(value)));
  const sign=vi.fn();
  await expect(approve('customer','claim','4',sign)).rejects.toThrow('Refresh');
  expect(sign).not.toHaveBeenCalled();
});
it('never submits if the wallet declines',async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json({step:'claim',amount:'4',unsignedXdr:'unsigned'}));
  vi.stubGlobal('fetch',fetcher);
  await expect(approve('customer','claim','4',async()=>{throw Error('Cancelled')})).rejects.toThrow('Cancelled');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

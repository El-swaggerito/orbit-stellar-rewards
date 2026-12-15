import 'server-only';

export async function backend(path:string, body?:unknown, merchant=false) {
  const headers = new Headers();
  if(merchant) {
    if(!process.env.API_KEY) throw Error('Missing merchant configuration');
    headers.set('x-api-key', process.env.API_KEY);
  }
  if(body !== undefined) headers.set('content-type','application/json');
  return fetch(new URL(path,process.env.BACKEND_URL),{
    headers, method:body === undefined ? 'GET':'POST',body:JSON.stringify(body),
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(90000)
  });
}
export const json = (value:unknown,status=200) => Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

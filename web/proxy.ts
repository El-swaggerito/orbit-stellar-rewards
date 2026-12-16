import {NextResponse,type NextRequest} from 'next/server';
import {authenticated} from './lib/merchant';

export function proxy(req:NextRequest){
  const response=authenticated(req)?NextResponse.next():NextResponse.redirect(new URL('/sign-in',process.env.WEB_ORIGIN || req.url));
  response.headers.set('Cache-Control','private, no-store');
  return response;
}
// Merchant API routes independently check the session and return JSON on expiry.
export const config={matcher:['/merchant/:path*']};

import {NextResponse,type NextRequest} from 'next/server';
import {merchantGate} from './lib/merchant';
export function proxy(req:NextRequest){return merchantGate(req)??NextResponse.next()}
export const config={matcher:['/merchant/:path*','/api/merchant/:path*']};

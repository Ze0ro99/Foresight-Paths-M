import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { inspectPublicUrl, UrlInspectionError } from '@/lib/safe-url-inspector.mjs';
import { consumePiServiceUsageCredit, getLinkInspectionRuntimeConfig, readPiServicePaymentIntent, reservePiServiceUsageCredit, releasePiServiceUsageReservation } from '@/lib/pi-service-payments.mjs';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=15;
const PI_AUTH_URL='https://api.minepi.com/v2/me';
const MAX_BODY_BYTES=4096;
const RATE_LIMIT=5;
const RATE_WINDOW_SECONDS=60;

function jsonError(error:string,status:number,headers?:HeadersInit){
  return NextResponse.json({ok:false,error},{status,headers:{'Cache-Control':'no-store',...headers}});
}
function getSupabaseConfig(env:NodeJS.ProcessEnv){
  const base=getSupabaseServerUrl(env),key=getSupabaseServerKey(env);
  if(!base||!key||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base))return null;
  const keyKind = getSupabaseServerKeyKind(key);
  if (keyKind !== 'secret_key' && keyKind !== 'legacy_service_role_jwt') return null;
  return {base:base.replace(/\/$/,''),key};
}
async function verifyPioneer(token:string):Promise<string|null>{
  try{
    const response=await fetch(PI_AUTH_URL,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!response.ok)return null;
    const user=await response.json() as {uid?:unknown};
    return typeof user.uid==='string'&&user.uid.length>0&&user.uid.length<=160?user.uid:null;
  }catch{return null;}
}
async function consumeInspectionSlot(uid:string,env:NodeJS.ProcessEnv):Promise<{allowed:boolean;retryAfterSeconds:number}|null>{
  const config=getSupabaseConfig(env);if(!config)return null;
  const subjectHash=createHash('sha256').update('foresight-paths:url-inspection:v1:'+uid).digest('hex');
  const headers:Record<string,string>={...getSupabaseServerHeaders(config.key),'Content-Type':'application/json',Accept:'application/json'};
  try{
    const response=await fetch(config.base+'/rest/v1/rpc/consume_url_inspection_slot',{
      method:'POST',headers,body:JSON.stringify({p_subject_hash:subjectHash,p_limit:RATE_LIMIT,p_window_seconds:RATE_WINDOW_SECONDS}),
      cache:'no-store',signal:AbortSignal.timeout(3500),
    });
    if(!response.ok)return null;
    const payload=await response.json() as Array<{allowed?:unknown;retry_after_seconds?:unknown}>;
    const row=Array.isArray(payload)?payload[0]:null;
    if(typeof row?.allowed!=='boolean')return null;
    return {allowed:row.allowed,retryAfterSeconds:typeof row.retry_after_seconds==='number'?Math.max(1,Math.min(3600,Math.ceil(row.retry_after_seconds))):RATE_WINDOW_SECONDS};
  }catch{return null;}
}
export async function POST(request:NextRequest){
  const authorization=request.headers.get('authorization')||'',token=authorization.match(/^Bearer\s+(\S{20,4096})$/i)?.[1];
  if(!token)return jsonError('Sign in with Pi Browser before inspecting an application URL.',401);
  const declaredLength=Number(request.headers.get('content-length')||'0');
  if(declaredLength>MAX_BODY_BYTES)return jsonError('Request is too large.',413);
  let rawBody:string;try{rawBody=await request.text();}catch{return jsonError('The request body could not be read.',400);}
  if(new TextEncoder().encode(rawBody).byteLength>MAX_BODY_BYTES)return jsonError('Request is too large.',413);
  let body:{url?:unknown;paymentId?:unknown;requestId?:unknown};try{body=JSON.parse(rawBody) as {url?:unknown;paymentId?:unknown;requestId?:unknown};}catch{return jsonError('Send a valid JSON object containing a URL and completed Pi payment reference.',400);}
  if(typeof body.url!=='string'||body.url.trim().length===0)return jsonError('Enter the public application URL you want to inspect.',400);
  const paymentId=typeof body.paymentId==='string'?body.paymentId.trim():'';
  const requestId=typeof body.requestId==='string'?body.requestId.trim():'';
  if(!/^[A-Za-z0-9_-]{8,160}$/.test(paymentId))return jsonError('A completed Pi link-inspection payment is required.',402);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))return jsonError('A valid inspection request identifier is required.',400);

  const runtimeConfig=getLinkInspectionRuntimeConfig();
  const uid=await verifyPioneer(token);
  if(!uid)return jsonError('Pi could not verify this session. Sign in again and retry.',401);
  const targetHash=createHash('sha256').update(body.url.trim()).digest('hex');
  let intent;
  try{
    intent=await readPiServicePaymentIntent({uid,paymentId,env:runtimeConfig.env,product:runtimeConfig.product});
  }catch{
    return jsonError('The private Link Sentinel credit ledger is unavailable. No target was inspected.',503);
  }
  if(!intent||intent.status!=='completed')return jsonError('A completed Link Sentinel payment credit is required before inspecting a target.',402);
  if(intent.consumedAt&&(intent.consumedRequestId!==requestId||intent.consumedTargetSha256!==targetHash)){
    return jsonError('This Pi payment has already been used for a different inspection request or target.',409);
  }

  const slot=await consumeInspectionSlot(uid,runtimeConfig.env);
  if(!slot)return jsonError('The secure inspection quota service is unavailable. No target request was made.',503);
  if(!slot.allowed)return jsonError('Inspection limit reached. Please retry after the indicated interval.',429,{'Retry-After':String(slot.retryAfterSeconds)});
  let reservation;
  try{
    reservation=await reservePiServiceUsageCredit({uid,paymentId,requestId,targetHash,env:runtimeConfig.env});
  }catch{
    return jsonError('The paid inspection credit could not be reserved securely. No target request was made.',503);
  }
  if(!reservation.ok){
    const retryHeaders=reservation.retryAfterSeconds?{'Retry-After':String(reservation.retryAfterSeconds)}:undefined;
    const inProgress=reservation.status==='in_progress'||reservation.status==='reserved';
    return jsonError(
      inProgress?'This inspection payment is already reserved by another request. Retry with the same request ID after the indicated interval.':'This Pi payment has already been used or is not available for this inspection.',
      inProgress?409:reservation.status==='already_consumed'?409:402,
      retryHeaders,
    );
  }

  let report;
  try{
    report=await inspectPublicUrl(body.url,{maxRedirects:2,maxBytes:64*1024,timeoutMs:3500,dnsTimeoutMs:2500,totalTimeoutMs:10000});
  }catch(error){
    try{
      await releasePiServiceUsageReservation({uid,paymentId,requestId,targetHash,env:runtimeConfig.env});
    }catch(releaseError){
      console.warn('Link inspection reservation release deferred until expiry',{reason:releaseError instanceof Error?releaseError.name:'UnknownError'});
    }
    if(error instanceof UrlInspectionError){
      const clientErrors=new Set(['INVALID_URL','UNSUPPORTED_PROTOCOL','URL_CREDENTIALS_NOT_ALLOWED','PORT_NOT_ALLOWED','LOCAL_HOSTNAME_NOT_ALLOWED','INVALID_HOSTNAME','NON_PUBLIC_ADDRESS','DNS_NO_ADDRESS','REDIRECT_LIMIT','INVALID_REDIRECT']);
      const status=clientErrors.has(error.code)?422:(error.code==='REQUEST_TIMEOUT'||error.code==='DNS_TIMEOUT')?504:502;
      return jsonError(error.message,status);
    }
    const reason=error instanceof Error?error.name:'UnknownError';
    console.warn('Link inspection failed',{reason});
    return jsonError('The target could not be safely inspected. No code was executed and no external action was taken.',502);
  }

  try{
    const credit=await consumePiServiceUsageCredit({uid,paymentId,requestId,targetHash,env:runtimeConfig.env});
    if(!credit.ok){
      const status=credit.status==='already_consumed'?409:402;
      const message=credit.status==='already_consumed'
        ?'This Pi payment has already been used for a link inspection.'
        :'The Pi payment is not completed or does not include an available link-inspection credit.';
      return jsonError(message,status);
    }
  }catch(error){
    const status=error instanceof Error&&'status' in error&&typeof error.status==='number'?error.status:503;
    return jsonError('The completed Pi payment could not be verified. Retry this same inspection request to reconcile the payment.',status);
  }
  return NextResponse.json({ok:true,report},{headers:{'Cache-Control':'no-store'}});
}

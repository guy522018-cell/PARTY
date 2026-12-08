import { randomUUID } from 'node:crypto';

const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const lengths = {title:60,description:240,mode:25,rank:25,contact:64};

function validRequest(body) {
  if (['join','leave','close'].includes(body?.action)) return validId.test(body.id);
  return body?.action === 'create' &&
    ['valorant','overwatch','pubg','lol'].includes(body.game) &&
    Number.isInteger(body.capacity) && body.capacity >= 2 && body.capacity <= 5 &&
    typeof body.mic === 'boolean' &&
    Object.entries(lengths).every(([key,max]) =>
      typeof body[key] === 'string' && body[key].trim().length > 0 && body[key].length <= max);
}

export default async function handler(req, res) {
  const send = (status, result) => {
    res.statusCode = status;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify(result));
  };
  res.setHeader('Cache-Control','private, no-store');
  const {SUPABASE_URL,SUPABASE_KEY,PARTY_SERVER_KEY} = process.env;
  if (!['GET','POST'].includes(req.method)) return send(405,{error:'지원하지 않는 요청입니다.'});
  if (!SUPABASE_URL && !SUPABASE_KEY && !PARTY_SERVER_KEY) return send(200,{demo:true});
  if (!SUPABASE_URL || !SUPABASE_KEY || !PARTY_SERVER_KEY) return send(503,{error:'데이터베이스 설정을 확인해 주세요.'});
  const present = (req.headers.cookie || '').match(/(?:^|;\s*)party_session=([^;]+)/)?.[1];
  const actor = validId.test(present) ? present : randomUUID();
  if (actor !== present) {
    const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL ? '; Secure' : '';
    res.setHeader('Set-Cookie','party_session='+actor+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000'+secure);
  }
  const body = req.method === 'GET' ? {action:'list'} : req.body;
  if (req.method === 'POST' && (
    req.headers['sec-fetch-site'] === 'cross-site' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    !validRequest(body)
  )) return send(400,{error:'입력한 내용을 확인해 주세요.'});

  try {
    const response = await fetch(SUPABASE_URL+'/rest/v1/rpc/party_queue_request', {
      method:'POST',
      headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({actor,server_key:PARTY_SERVER_KEY,payload:body}),
      signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) return send(503,{error:'데이터베이스에 연결하지 못했습니다.'});
    const result = await response.json();
    if (result.error) return send(409,result);
    return send(200,{demo:false,parties:result.parties});
  } catch {
    return send(503,{error:'잠시 후 다시 시도해 주세요.'});
  }
}

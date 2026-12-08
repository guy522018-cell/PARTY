const sources = {
  valorant: 'https://playvalorant.com/ko-kr/news/tags/patch-notes/',
  overwatch: 'https://overwatch.blizzard.com/ko-kr/news/patch-notes/live/',
  pubg: 'https://pubg.com/ko/news?category=patch_notes',
  lol: 'https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/'
};

const entities = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
function plain(html = '') {
  return html.replace(/<[^>]*>/g, ' ').replace(/&([a-z]+|#\d+|#x[\da-f]+);/gi, (entity, code) => {
    if (code[0] !== '#') return entities[code] || entity;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  }).replace(/\s+/g, ' ').trim();
}

const koreaDate = date => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(date));

function riot(html, source) {
  const entries = [];
  for (const [, path, card] of html.matchAll(/<a\b[^>]*href="(\/ko-kr\/news\/game-updates\/[a-z\d-]+\/?)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const title = plain(card.match(/data-testid="card-title"[^>]*>([\s\S]*?)<\/div>/)?.[1]);
    const published = card.match(/<time datetime="([^"]+)"/i)?.[1];
    if (!title.includes('패치 노트') || !published || !Number.isFinite(Date.parse(published))) continue;
    const summary = plain(card.match(/data-testid="rich-text-html"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/)?.[1]);
    entries.push({title,date:koreaDate(published),summary,url:new URL(path, source).href});
  }
  return entries;
}

function pubg(html) {
  const entries = [];
  // Nuxt includes the post ID in its page data even when the visible card has no href.
  for (const [, id, day, rawTitle, rawSummary] of html.matchAll(/postId:(\d+),labels:\[[^\]]*\],category:[^,]+,[^{}]*?displayStartTime:"(\d{4}-\d{2}-\d{2})[^"]*"[^{}]*?title:("(?:[^"\\]|\\.)*"),landingType:[^,]+,summary:("(?:[^"\\]|\\.)*")/g)) {
    const title = plain(JSON.parse(rawTitle));
    if (!/^패치\s*노트/.test(title)) continue;
    const summary = plain(JSON.parse(rawSummary));
    entries.push({title,date:day,summary:summary.startsWith('업데이트') ? '' : summary,url:'https://pubg.com/ko/news/'+id});
  }
  return entries;
}

function overwatch(html) {
  const entries = [];
  const sections = { 'Hotfix Update':'긴급 수정', 'Map Voting':'맵 투표', 'Hero Updates':'영웅 변경', 'Bug Fixes':'버그 수정' };
  for (const [, anchor, card] of html.matchAll(/id="(patch-\d{4}-\d{2}-\d{2})"[^>]*>([\s\S]*?)(?=<div class="PatchNotes-patch |<div class="PatchNotesPagination"|$)/g)) {
    const original = plain(card.match(/class="PatchNotes-patchTitle"[^>]*>([\s\S]*?)<\/h3>/)?.[1]);
    if (!original) continue;
    const localized = original.match(/(\d{4})년 (\d{1,2})월 (\d{1,2})일/);
    const date = localized ? localized.slice(1).map(n=>n.padStart(2,'0')).join('-') : anchor.slice(6);
    const topics = Array.from(card.matchAll(/class="PatchNotes-sectionTitle"[^>]*>([\s\S]*?)<\/h4>/g), m=>plain(m[1]));
    const summary = [...new Set(topics.map(topic=>sections[topic] || topic).filter(Boolean))].slice(0, 4).join(' · ');
    const title = localized ? original : '오버워치 패치 노트';
    const month = anchor.slice(6,13).replace('-','/');
    entries.push({title,date,summary,url:sources.overwatch+month+'/#'+anchor});
  }
  return entries;
}

export function parsePatches(game, html) {
  if (game === 'pubg') return pubg(html);
  if (game === 'overwatch') return overwatch(html);
  return riot(html, sources[game]);
}

export function recentPatches(entries) {
  const seen = new Set();
  return entries.sort((a,b)=>b.date.localeCompare(a.date)).filter(entry=>{
    if (seen.has(entry.url)) return false;
    seen.add(entry.url);
    return true;
  }).slice(0, 10);
}

async function fetchPage(url) {
  const response = await fetch(url,{signal:AbortSignal.timeout(6500)});
  if (!response.ok) throw new Error('Official patch archive returned '+response.status);
  return response.text();
}

async function readSource(game) {
  const html = await fetchPage(sources[game]);
  const entries = parsePatches(game,html);
  if (game === 'overwatch' && entries.length < 6) {
    const archive = html.match(/patchNotesDates\s*=\s*\{"live":\["\d{4}-\d{2}","(\d{4})-(\d{2})"/);
    if (archive) {
      try {
        const previous = await fetchPage(sources.overwatch+archive[1]+'/'+archive[2]+'/');
        entries.push(...parsePatches(game,previous));
      } catch {
        // Keep the live month and let the client fill older entries from the snapshot.
      }
    }
  }
  return recentPatches(entries);
}

export default async function handler(req,res) {
  res.setHeader('Content-Type','application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    return res.writeHead(405).end('{}');
  }
  const games = Object.keys(sources);
  const results = await Promise.allSettled(games.map(readSource));
  const patches = Object.fromEntries(games.map((game,i)=>[game,results[i].status === 'fulfilled' ? results[i].value : []]));
  const complete = games.every(game=>patches[game].length);
  res.setHeader('Cache-Control',complete ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'public, s-maxage=180');
  res.end(JSON.stringify(patches));
}

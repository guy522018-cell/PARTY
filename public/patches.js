const games = {
  valorant: {label:'발로란트',symbol:'V',color:'#ff6578',archive:'https://playvalorant.com/ko-kr/news/tags/patch-notes/'},
  overwatch: {label:'오버워치 2',symbol:'O',color:'#ffae61',archive:'https://overwatch.blizzard.com/ko-kr/news/patch-notes/live/'},
  pubg: {label:'배틀그라운드',symbol:'P',color:'#ffd66d',archive:'https://pubg.com/ko/news?category=patch_notes'},
  lol: {label:'리그 오브 레전드',symbol:'L',color:'#6ed7ee',archive:'https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/'}
};

const $ = selector => document.querySelector(selector);
const filters = $('#patch-filters');
const list = $('#patches');
const search = $('#patch-search');
const pageSize = 8;
let records = {};
let selected = '';
let limit = pageSize;
let loading = true;

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function badge(game) {
  const icon = element('span','game-icon',game.symbol);
  icon.style.setProperty('--game',game.color);
  icon.setAttribute('aria-hidden','true');
  return icon;
}

function external(link, url) {
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function card(entry) {
  const game = games[entry.game];
  const row = element('article','patch-row');
  const gameBadge = element('div','patch-game',game.label);
  gameBadge.style.setProperty('--game',game.color);
  gameBadge.prepend(badge(game));

  const content = element('div','patch-content');
  const title = element('h3','',entry.title);
  const date = element('time','patch-date',entry.date.replaceAll('-','. '));
  date.dateTime = entry.date;
  content.append(date,title);
  if (entry.summary) content.append(element('p','patch-summary',entry.summary));

  const link = external(element('a','secondary patch-link','공식 원문 ↗'),entry.url);
  link.setAttribute('aria-label',entry.title+' 공식 원문 (새 탭)');
  row.append(gameBadge,content,link);
  return row;
}

function render() {
  for (const filter of filters.children) filter.setAttribute('aria-pressed',String(filter.dataset.game===selected));
  const query = search.value.toLowerCase().trim();
  const visible = Object.entries(records).flatMap(([game,entries])=>
    selected && selected!==game ? [] : entries.map(entry=>({...entry,game})))
    .sort((a,b)=>b.date.localeCompare(a.date))
    .filter(entry=>[games[entry.game].label,entry.title,entry.summary,entry.date].some(value=>value.toLowerCase().includes(query)));
  const shown = visible.slice(0,limit);
  list.replaceChildren(...shown.map(card));
  $('#patch-count').textContent = loading && !visible.length ? '패치 목록을 불러오는 중…' : '패치 '+visible.length+'개';
  $('#patch-more').hidden = shown.length>=visible.length;
  if (!loading && !visible.length) {
    list.append(element('p','empty',query ? '검색 결과가 없습니다.' : '표시할 패치가 없습니다. 아래 공식 패치 기록을 확인해 주세요.'));
  }
}

for (const [id,game] of [['',{label:'전체 게임',symbol:'◈',color:'#a78bfa'}],...Object.entries(games)]) {
  const button = element('button','filter',game.label);
  button.dataset.game = id;
  button.prepend(badge(game));
  button.addEventListener('click',()=>{
    selected = id;
    limit = pageSize;
    render();
  });
  filters.append(button);
  if (game.archive) {
    const link = external(element('a','filter',game.label+' ↗'),game.archive);
    link.prepend(badge(game));
    $('#patch-archives').append(link);
  }
}

search.addEventListener('input',()=>{limit=pageSize;render();});
$('#show-more').addEventListener('click',()=>{
  const previous = limit;
  limit += pageSize;
  render();
  list.children[previous]?.querySelector('a')?.focus();
});
render();

async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Patch list unavailable');
  return response.json();
}

let saved = {};
const snapshot = getJson('/patch-snapshot.json').then(data=>{
  saved = data;
  records = data;
  render();
}).catch(()=>{});
const live = getJson('/api/patches').catch(()=>({}));

Promise.all([snapshot,live]).then(([, data])=>{
  records = Object.fromEntries(Object.keys(games).map(game=>{
    const combined = new Map((saved[game] || []).map(entry=>[entry.url,entry]));
    for (const entry of data[game] || []) {
      const old = combined.get(entry.url);
      combined.set(entry.url,{...entry,summary:entry.summary || old?.summary || ''});
    }
    return [game,[...combined.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10)];
  }));
  loading = false;
  const unavailable = Object.entries(games).filter(([key])=>!data[key]?.length).map(([,game])=>game.label);
  if (unavailable.length) {
    $('#patch-error').textContent = unavailable.join(', ')+' 최신 목록을 가져오지 못했습니다. 저장된 기록 또는 아래 공식 링크를 확인해 주세요.';
    $('#patch-error').hidden = false;
  }
  render();
});

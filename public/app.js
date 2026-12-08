const games = {
  valorant: ['발로란트', 'V', '#ff6578'],
  overwatch: ['오버워치 2', 'O', '#ffae61'],
  pubg: ['배틀그라운드', 'P', '#ffd66d'],
  lol: ['리그 오브 레전드', 'L', '#6ed7ee']
};
const examples = [
  ['valorant','오늘 플래 듀오 구해요','편하게 브리핑하면서 경쟁전 하실 분!','경쟁전','플래티넘',2,1,true],
  ['overwatch','힐러 한 분 오시면 출발!','자유롭게 소통하면서 경쟁전 돌려요.','경쟁전','골드',5,4,true],
  ['pubg','스쿼드 치킨 도전 🍗','마이크 켜고 가볍게 스쿼드 즐겨요.','스쿼드','티어 무관',4,2,true],
  ['lol','칼바람 같이 하실 분','승패 상관없이 즐겁게 몇 판 해요.','칼바람','티어 무관',5,2,false],
  ['valorant','처음 시작하는 분 환영','일반전에서 맵이랑 스킬 익혀봐요.','일반전','초보 환영',5,2,false],
  ['overwatch','부담 없이 빠른 대전','포지션 자유, 한두 판 편하게 하실 분.','빠른 대전','티어 무관',5,3,false]
].map(([game,title,description,mode,rank,capacity,size,mic], i) => ({
  id:'example-'+i,game,title,description,mode,rank,capacity,size,mic,contact:'예시플레이어#DEMO'
}));
const $ = selector => document.querySelector(selector);
const dialog = $('#dialog');
const body = $('#dialog-body');
let parties = [];
let demo = false;
let loaded = false;
let filteredGame = '';
let view = 'all';
let toastTimer;
let loading = false;
let saving = false;

const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (symbol, color) => '<span class="game-icon" style="--game:'+color+'" aria-hidden="true">'+symbol+'</span>';

function openParty(party) {
  return !party.closed && party.size < party.capacity;
}

function render() {
  $('#filters').innerHTML = [['',['전체 게임','◈','#a78bfa']], ...Object.entries(games)].map(([key,[label,symbol,color]]) =>
    '<button class="filter" data-game="'+key+'" aria-pressed="'+(key===filteredGame)+'">'+icon(symbol,color)+label+'</button>').join('');
  const query = $('#search').value.trim().toLowerCase();
  const visible = parties.filter(p => (!filteredGame || p.game===filteredGame) &&
    (view==='mine' ? p.joined || p.owner : !$('#open-only').checked || openParty(p)) &&
    [p.title,p.mode,p.description,p.rank].some(value => value.toLowerCase().includes(query)));
  $('#count').textContent = loaded ? '파티 '+visible.length+'개' : '불러오는 중…';
  $('#parties').innerHTML = visible.length ? visible.map(p => {
    const [label,symbol,color] = games[p.game];
    const open = openParty(p);
    return '<article class="card" style="--game:'+color+'"><div class="card-top"><span class="game-label">'+icon(symbol,color)+label+
      '</span><span class="state '+(open?'':'closed')+'">'+(p.closed?'모집 종료':open?'● 모집 중':'정원 마감')+'</span></div><h3>'+
      escapeText(p.title)+'</h3><p class="description">'+escapeText(p.description)+'</p><div class="tags">'+[p.mode,p.rank,p.mic?'마이크 필수':'마이크 자유'].map(t=>'<span class="tag">'+escapeText(t)+'</span>').join('')+
      '</div><div class="card-bottom"><span class="members">♙ <b>'+p.size+'</b> / '+p.capacity+'명</span><button class="secondary" data-party="'+escapeText(p.id)+'">'+(p.owner?'파티 관리':p.joined?'참가 정보':open?'파티 보기 →':'상세 보기')+'</button></div></article>';
  }).join('') : loaded ? '<div class="empty">'+(view==='mine'?'만들거나 참가한 파티가 여기에 표시됩니다.':'표시할 파티가 없습니다. 검색 조건을 바꾸거나 첫 파티를 만들어 보세요.')+'</div>' : '';
}

async function api(data) {
  const response = await fetch('/api/parties', data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {cache:'no-store'});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '잠시 후 다시 시도해 주세요.');
  return result;
}

async function load() {
  if (loading || saving) return;
  loading = true;
  try {
    const result = await api();
    demo = result.demo;
    parties = demo ? JSON.parse(localStorage.getItem('party-queue-demo') || JSON.stringify(examples)) : result.parties;
    $('#demo').hidden = !demo;
    $('#error').hidden = true;
    loaded = true;
    render();
  } catch {
    $('#error').textContent = '파티 목록을 불러오지 못했습니다. 잠시 후 다시 시도합니다.';
    $('#error').hidden = false;
    $('#count').textContent = '연결 대기 중';
  } finally {
    loading = false;
  }
}

function setView(next) {
  view = next;
  filteredGame = '';
  $('#search').value = '';
  $('#open-only').parentElement.hidden = next==='mine';
  $('#lobby-title').textContent = next==='mine' ? '내 파티' : '파티 찾기';
  $('#subtitle').textContent = next==='mine' ? '내가 만들거나 참가한 파티를 확인하세요.' : '게임을 선택하고 원하는 파티에 합류하세요.';
  document.querySelectorAll('[data-view]').forEach(b => {
    b.classList.toggle('active',b.dataset.view===next);
    if (b.dataset.view===next) b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  render();
  $('#lobby').scrollIntoView({behavior:'smooth'});
}

function showDialog(title, html) {
  $('#dialog-title').textContent = title;
  $('#dialog-error').textContent = '';
  body.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}

function create() {
  if (!loaded) return;
  showDialog('파티 만들기', `<form id="create-form">
    <label class="field">게임<select name="game">${Object.entries(games).map(([id,[label]])=>'<option value="'+id+'" '+(id===filteredGame?'selected':'')+'>'+label+'</option>').join('')}</select></label>
    <label class="field">제목<input name="title" maxlength="60" required placeholder="예: 오늘 플래 듀오 구해요"></label>
    <label class="field">소개<textarea name="description" maxlength="240" rows="3" required placeholder="플레이 시간이나 모집 포지션을 적어 주세요."></textarea></label>
    <div class="columns"><label class="field">게임 모드<input name="mode" maxlength="25" required placeholder="예: 경쟁전"></label><label class="field">티어<input name="rank" maxlength="25" placeholder="티어 무관"></label></div>
    <div class="columns"><label class="field">총 인원 (본인 포함)<input name="capacity" type="number" min="2" max="5" value="2" required></label><label class="field">마이크<select name="mic"><option value="false">자유</option><option value="true">필수</option></select></label></div>
    <label class="field">게임 ID (참가자에게만 공개)<input name="contact" maxlength="64" required placeholder="예: 닉네임#KR1"></label>
    <div class="actions"><button class="primary" type="submit">모집 시작</button></div></form>`);
  $('#create-form').addEventListener('submit', event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of ['title','description','mode','rank','contact']) data[key] = data[key].trim();
    if (['title','description','mode','contact'].some(key=>!data[key])) {
      $('#dialog-error').textContent = '필수 항목을 입력해 주세요.';
      return;
    }
    save({action:'create', ...data, rank:data.rank || '티어 무관',capacity:Number(data.capacity),mic:data.mic==='true'},'파티 모집을 시작했습니다.');
  });
}

function details(party) {
  const [label] = games[party.game];
  const gameId = party.contact && (party.owner || party.joined) ? '<p><b>파티장 게임 ID</b> '+escapeText(party.contact)+'<br>게임에서 이 ID로 친구를 추가하세요.</p>' : '<p>참가하면 파티장의 게임 ID를 확인할 수 있습니다.</p>';
  const action = party.owner ? (party.closed ? '' : 'close') : party.joined ? 'leave' : openParty(party) ? 'join' : '';
  const labels = {join:'파티 참가',leave:'파티 나가기',close:'모집 종료'};
  showDialog(party.title,'<div class="details"><p>'+escapeText([label,party.mode,party.rank,party.size+'/'+party.capacity+'명'].join(' · '))+'</p><p>'+escapeText(party.description)+'</p>'+gameId+'</div>'+
    (action ? '<div class="actions"><button class="'+(action==='join'?'primary':'secondary')+'" id="party-action">'+labels[action]+'</button></div>' : ''));
  $('#party-action')?.addEventListener('click',()=>save({action,id:party.id},{join:'파티에 참가했습니다.',leave:'파티에서 나왔습니다.',close:'모집을 종료했습니다.'}[action]));
}

async function save(data, message) {
  if (saving) return;
  saving = true;
  const button = body.querySelector('button');
  button.disabled = true;
  try {
    if (demo) {
      const party = parties.find(p=>p.id===data.id);
      if (data.action==='create') parties.unshift({...data,id:crypto.randomUUID(),size:1,owner:true,joined:true});
      if (data.action==='join') {party.joined=true;party.size++;}
      if (data.action==='leave') {party.joined=false;party.size--;}
      if (data.action==='close') party.closed=true;
      localStorage.setItem('party-queue-demo',JSON.stringify(parties));
    } else {
      const result = await api(data);
      parties = result.parties;
    }
    if (data.action==='create') setView('mine');
    render();
    const fresh = parties.find(p=>p.id===data.id);
    if (data.action==='join' && fresh && dialog.open) details(fresh);
    else if (dialog.open) dialog.close();
    clearTimeout(toastTimer);
    $('#toast').textContent = message;
    $('#toast').hidden = false;
    toastTimer = setTimeout(()=>{$('#toast').hidden = true;},3000);
  } catch (error) {
    $('#dialog-error').textContent = error.message;
  } finally {
    button.disabled = false;
    saving = false;
  }
}

document.querySelector('.create').addEventListener('click',create);
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
$('#explore').addEventListener('click',()=>setView('all'));
$('#close').addEventListener('click',()=>dialog.close());
$('#filters').addEventListener('click', event=>{
  const button = event.target.closest('[data-game]');
  if (button) {
    filteredGame = button.dataset.game;
    render();
    $('#filters').querySelector('[aria-pressed=true]').focus();
  }
});
$('#parties').addEventListener('click',event=>{
  const id = event.target.closest('[data-party]')?.dataset.party;
  const party = parties.find(item=>item.id===id);
  if (party) details(party);
});
$('#search').addEventListener('input',render);
$('#open-only').addEventListener('change',render);
if (new URLSearchParams(location.search).get('view') === 'mine') setView('mine');
else render();
load();
setInterval(load,15000);

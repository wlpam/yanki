const $=s=>document.querySelector(s), root=$('.app-shell'), list=$('#chatList');
const colors=['#78959a','#bd8d6f','#849d83','#9c8bb2','#c8959d','#7187a7'];
let user=JSON.parse(localStorage.getItem('yanki-user')||'null'), chats=(JSON.parse(localStorage.getItem('yanki-chats')||'[]')).filter(c=>!['derin','mert','elif','grup'].includes(c.id)), activeId=null, filter='all', poller=null, lastSeen={};
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const initials=s=>s.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toLocaleUpperCase('tr');
function save(){localStorage.setItem('yanki-chats',JSON.stringify(chats))}
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2400)}
async function api(path,opts={}){const r=await fetch(path,{...opts,headers:{'Content-Type':'application/json',...(opts.headers||{})}});const data=await r.json().catch(()=>({error:'Sunucu yanıt vermedi'}));if(!r.ok)throw Error(data.error||'Bir şeyler ters gitti');return data}
function askName(){ $('#nameDialog').showModal(); $('#displayName').value=user?.name||''; }

function setUser(name){
  user={
    id:user?.id||('user-'+Date.now()+'-'+Math.random().toString(36).slice(2)),
    name:name.trim()
  };
  localStorage.setItem('yanki-user',JSON.stringify(user));
  $('#nameDialog').close();
  renderProfile();
  const code=new URLSearchParams(location.search).get('room');
  if(code)joinRoom(code);
}

function renderProfile(){if(!user)return;$('#profileInitials').textContent=initials(user.name);$('#profileName').textContent=user.name;}
function renderList(){const q=$('#search').value.trim().toLocaleLowerCase('tr');const visible=chats.filter(c=>(!q||(c.name+' '+(c.preview||'')).toLocaleLowerCase('tr').includes(q))&&(filter!=='unread'||c.unread));$('#chatCount').textContent=String(chats.length).padStart(2,'0');list.innerHTML=visible.map((c,i)=>`<article class="chat-item ${c.id===activeId?'selected':''}" data-id="${esc(c.id)}"><div class="avatar chat-avatar" style="background:${c.color||colors[i%colors.length]}">${esc(c.initials||initials(c.name))}</div><div class="chat-copy"><div class="chat-top"><span class="chat-name">${esc(c.name)}</span><span class="chat-time">${esc(c.time||'')}</span></div><div class="chat-bottom"><span class="chat-preview">${esc(c.preview||'Sohbete katıl')}</span>${c.unread?'<span class="unread-dot"></span>':''}</div></div></article>`).join('')||'<div class="list-empty">Henüz sohbet yok.<br>Yeni bir grup kur veya davet koduyla katıl.</div>';list.querySelectorAll('.chat-item').forEach(el=>el.onclick=()=>openChat(el.dataset.id));}
function updateChatFromRoom(room){let c=chats.find(x=>x.id===room.id);if(!c){c={id:room.id,name:room.name,initials:initials(room.name),color:colors[chats.length%colors.length],preview:'Sohbete katıldın',unread:0};chats.unshift(c)}c.name=room.name;c.initials=initials(room.name);save();}
async function openChat(id){activeId=id;const c=chats.find(x=>x.id===id);if(!c)return;$('#emptyState').classList.add('hidden');$('#activeChat').classList.remove('hidden');root.classList.add('chat-open');$('#headerAvatar').textContent=c.initials;$('#headerAvatar').style.background=c.color;$('#headerName').textContent=c.name;$('#headerStatus').textContent='Bağlanıyor…';renderList();try{const {room}=await api(`/api/rooms/${encodeURIComponent(id)}/join`,{method:'POST',body:JSON.stringify({userId:user.id,name:user.name})});updateChatFromRoom(room);await refreshMessages(true);clearInterval(poller);poller=setInterval(()=>refreshMessages(false),2200);$('#headerStatus').textContent=`${room.online} kişi çevrimiçi`;}catch(e){toast(e.message);$('#headerStatus').textContent='Bağlantı kurulamadı';}}
async function refreshMessages(scroll){if(!activeId)return;try{const {room,messages}=await api(`/api/rooms/${encodeURIComponent(activeId)}/messages?userId=${encodeURIComponent(user.id)}&name=${encodeURIComponent(user.name)}`);const c=chats.find(x=>x.id===activeId);if(!c)return;$('#headerStatus').textContent=`${room.online} kişi çevrimiçi`;const prior=lastSeen[activeId]||0;const newest=messages.length?messages[messages.length-1].id:0;if(!scroll&&newest>prior&&messages.some(m=>m.id>prior&&m.userId!==user.id)){c.unread=0;save();renderList()}lastSeen[activeId]=newest;c.preview=messages.at(-1)?.text||'Sohbete katıl';renderMessages(messages,scroll);renderList()}catch(e){$('#headerStatus').textContent='Bağlantı kesildi · yeniden deneniyor';}}
function renderMessages(messages,scroll){const area=$('#messages'),atBottom=area.scrollHeight-area.scrollTop-area.clientHeight<90;area.innerHTML='<div class="day-divider">BU SOHBETE KATILDIN</div>'+messages.map(m=>`<div class="message-row ${m.userId===user.id?'mine':''}">${m.userId!==user.id?`<div class="avatar mini-avatar" style="background:${esc(m.color||'#849d83')}">${esc(initials(m.name))}</div>`:''}<div class="bubble-wrap">${m.userId!==user.id?`<span class="sender-name">${esc(m.name)}</span>`:''}<div class="bubble">${esc(m.text)}</div><div class="message-meta">${new Date(m.createdAt).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}${m.userId===user.id?'<span class="read-mark">✓</span>':''}</div></div></div>`).join('');if(scroll||atBottom)area.scrollTop=area.scrollHeight;}
async function sendMessage(text){if(!activeId||!text.trim())return;$('#sendButton').disabled=true;try{await api(`/api/rooms/${encodeURIComponent(activeId)}/messages`,{method:'POST',body:JSON.stringify({userId:user.id,name:user.name,text:text.trim()})});await refreshMessages(true)}catch(e){toast(e.message)}finally{$('#sendButton').disabled=false}}
function openRoomDialog(mode='create'){const create=mode==='create';$('#createPane').classList.toggle('hidden',!create);$('#joinPane').classList.toggle('hidden',create);$('#roomDialogTitle').textContent=create?'Yeni grup sohbeti':'Davet koduyla katıl';$('#roomDialog').showModal();setTimeout(()=>$(create?'#roomName':'#inviteCode').focus(),50)}
async function createRoom(name){try{const {room}=await api('/api/rooms',{method:'POST',body:JSON.stringify({name,creator:user.name,userId:user.id})});updateChatFromRoom(room);$('#roomDialog').close();renderList();await openChat(room.id);history.replaceState(null,'',location.pathname);toast('Grup hazır. Davet bağlantısını arkadaşlarınla paylaş.')}catch(e){toast(e.message)}}
async function joinRoom(code){let token=code.trim();try{const u=new URL(token);token=u.searchParams.get('room')||token}catch{}try{const {room}=await api(`/api/rooms/${encodeURIComponent(token)}`);updateChatFromRoom(room);$('#roomDialog').close();renderList();await openChat(room.id);history.replaceState(null,'',location.pathname);toast('Sohbete katıldın.')}catch(e){toast(e.message)}}
async function shareRoom(){if(!activeId)return;const url=new URL(location.href);url.searchParams.set('room',activeId);try{if(navigator.share)await navigator.share({title:`Yankı · ${$('#headerName').textContent}`,text:'Sohbetimize katıl!',url:url.href});else{await navigator.clipboard.writeText(url.href);toast('Davet bağlantısı kopyalandı.')}}catch(e){if(e.name!=='AbortError')toast('Bağlantı paylaşılamadı.')}}
$('#messageForm').addEventListener('submit',async e=>{e.preventDefault();const input=$('#messageInput');const text=input.value;input.value='';await sendMessage(text)});
$('#search').addEventListener('input',renderList);
document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>x.classList.toggle('active',x===b));renderList()});
$('#newChat').onclick=()=>openRoomDialog('create');$('#emptyNewChat').onclick=()=>openRoomDialog('create');$('#joinButton').onclick=()=>openRoomDialog('join');$('#profileButton').onclick=askName;$('#backBtn').onclick=()=>{root.classList.remove('chat-open');activeId=null;clearInterval(poller);renderList()};$('#shareRoom').onclick=shareRoom;
$('#nameForm').addEventListener('submit',e=>{e.preventDefault();const n=$('#displayName').value.trim();if(n)setUser(n)});
$('#nameDialog').addEventListener('cancel',e=>{if(!user)e.preventDefault()});
$('#createRoomForm').addEventListener('submit',e=>{e.preventDefault();const n=$('#roomName').value.trim();if(n)createRoom(n)});
$('#joinRoomForm').addEventListener('submit',e=>{e.preventDefault();const code=$('#inviteCode').value.trim();if(code)joinRoom(code)});
$('#showJoinFromEmpty').onclick=()=>openRoomDialog('join');$('#showJoinFromCreate').onclick=()=>openRoomDialog('join');$('#showCreateFromJoin').onclick=()=>openRoomDialog('create');
$('#messageInput').addEventListener('keydown',e=>{if(e.key==='Escape'&&innerWidth<=760){root.classList.remove('chat-open')}});
renderProfile();renderList();
if(!user)askName();
const roomCode=new URLSearchParams(location.search).get('room');if(roomCode&&user)joinRoom(roomCode);

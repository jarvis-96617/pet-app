import config from './config.js';
const V='https://www.gstatic.com/firebasejs/10.12.2/';
const [{initializeApp},A,F]=await Promise.all(['app','auth','firestore'].map(n=>import(`${V}firebase-${n}.js`)));
const fb=initializeApp(config),auth=A.getAuth(fb),db=F.getFirestore(fb);
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const key=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const day=s=>new Date(s+'T00:00');
const add=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const W='日一二三四五六';
const TYPES={weekly:'每週',lastweek:'每月最後一個星期幾',monthly:'每月幾號',days:'每隔幾天',once:'只有一次'};
let user,D={pets:[],tasks:[],records:[],stock:[]},pid,tab='home',month=new Date(),sel=key(new Date());

const col=n=>F.collection(db,'users',user.uid,n);
const save=(n,o,id)=>id?F.setDoc(F.doc(col(n),id),o):F.addDoc(col(n),o);
const del=(n,id)=>F.deleteDoc(F.doc(col(n),id));

function occurs(t,d){
  const k=key(d);if(k<t.start)return false;
  if(t.type==='once')return k===t.start;
  if(t.type==='weekly')return d.getDay()===+t.dow;
  if(t.type==='lastweek')return d.getDay()===+t.dow&&add(d,7).getMonth()!==d.getMonth();
  if(t.type==='monthly')return d.getDate()===Math.min(+t.date,new Date(d.getFullYear(),d.getMonth()+1,0).getDate());
  return Math.round((d-day(t.start))/864e5)%Math.max(1,+t.n)===0;
}
const next=(t,from)=>{for(let i=0;i<800;i++){const d=add(from,i);if(occurs(t,d)&&!(t.done||[]).includes(key(d)))return key(d)}};
const last=(t,before)=>{for(let i=1;i<=31;i++){const d=add(before,-i);if(occurs(t,d))return (t.done||[]).includes(key(d))?null:key(d)}};

function form(title,fields,value,onSave,onDelete){
  const dlg=$('#dlg');
  dlg.innerHTML=`<form method="dialog"><h3>${title}</h3>${fields.map(([k,l,type='text',opts])=>`<label>${l}${
    opts?`<select name="${k}">${opts.map(([v,n])=>`<option value="${v}" ${String(value[k])===String(v)?'selected':''}>${n}</option>`).join('')}</select>`
    :type==='file'?`<input name="${k}" type="file" accept="image/*">`:`<input name="${k}" type="${type}" value="${esc(value[k])}">`}</label>`).join('')}
    <button class="main" value="ok">儲存</button> <button value="x" formnovalidate>取消</button> ${onDelete?'<button value="del">刪除</button>':''}</form>`;
  dlg.returnValue='';
  dlg.onclose=async()=>{
    try{
      if(dlg.returnValue==='ok')await onSave(Object.fromEntries(new FormData(dlg.querySelector('form'))));
      else if(dlg.returnValue==='del'&&confirm('確定刪除？'))await onDelete();
      else return;
      await load();
    }catch(e){alert('沒有存成功：'+e.message)}
  };
  dlg.showModal();
}
async function shrink(file){
  const img=new Image();img.src=URL.createObjectURL(file);await img.decode();
  const s=Math.min(img.naturalWidth,img.naturalHeight),c=document.createElement('canvas');c.width=c.height=320;
  c.getContext('2d').drawImage(img,(img.naturalWidth-s)/2,(img.naturalHeight-s)/2,s,s,0,0,320,320);
  URL.revokeObjectURL(img.src);return c.toDataURL('image/jpeg',.8);
}
function editPet(p){
  form(p?'編輯寵物':'新增寵物',[['photo','照片（不選就維持原本的）','file'],['name','名字'],['birth','生日','date'],['home','到家日','date'],['breed','品種']],p||{},async v=>{
    if(!v.name.trim())throw Error('請填名字');
    v.photo=v.photo?.size?await shrink(v.photo):p?.photo||'';
    if(p)return save('pets',v,p.id);
    const r=await save('pets',v);pid=r.id;
    const base={petId:r.id,start:key(new Date()),dow:5,date:16,n:30,done:[]};
    for(const t of [{title:'換水',type:'weekly',time:'23:00'},{title:'換貓砂',type:'lastweek',time:'18:00'},{title:'滴除蟲藥',type:'monthly',time:'22:00'}])
      await save('tasks',{...base,...t});
  });
}
const editTask=(t,preset)=>form(t?'編輯行程':'新增行程',[['title','要做什麼'],['type','重複方式','',Object.entries(TYPES)],['dow','星期（每週／最後一週用）','',[...W].map((w,i)=>[i,'星期'+w])],['date','幾號（每月用）','number'],['n','間隔天數（每隔幾天用）','number'],['start','開始日期','date'],['time','時間','time']],
  t||{type:'weekly',dow:5,date:1,n:7,start:key(new Date()),time:'20:00',...preset},
  v=>save('tasks',{...v,petId:pid,done:t?.done||[],moved:t?.moved||{}},t?.id),t&&(()=>del('tasks',t.id)));
const now=()=>{const d=new Date();return `${key(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`};
const editRecord=(type,r,after)=>form(type,[['value',{'飯':'份量（g）與內容','體重':'體重（kg）','疫苗':'疫苗名稱','支出':'金額（元）','日記':'今天發生什麼','備忘':'內容'}[type]||'備註'],...(type==='支出'?[['note','項目']]:[]),['at','時間','datetime-local']],r||{at:now()},
  async v=>{await save('records',{...v,type,petId:pid},r?.id);await after?.()},r&&(()=>del('records',r.id)));

const due=(t,k)=>t.moved?.[k]?.slice(0,10)||k;
const tm=(t,k)=>t.moved?.[k]?.slice(11)||t.time;
const md=k=>`${+k.slice(5,7)}/${+k.slice(8)}`;
const taskRow=(t,k)=>{
  const d=due(t,k),now=key(new Date()),late=d<now;
  return `<div class="row"><div data-task="${t.id}">${esc(t.title)}<small class="${late?'late':''}">${late?'逾期 ':d===now?'今天 ':''}${md(d)} ${tm(t,k)}${t.moved?.[k]?'（已延後）':''}</small></div>${d<=key(add(new Date(),7))?`<button data-later="${t.id}|${k}">延後</button>`:''}${d<=now?`<button class="main" data-done="${t.id}|${k}">完成</button>`:''}</div>`;
};
const pending=(t,today)=>[...new Set([...Object.keys(t.moved||{}),last(t,today),next(t,today)])].filter(k=>k&&!(t.done||[]).includes(k));
const onDay=(t,k)=>[...(occurs(t,day(k))&&!t.moved?.[k]?[k]:[]),...Object.keys(t.moved||{}).filter(o=>t.moved[o].slice(0,10)===k)];
function postpone(id,k){
  const {id:_,...t}=D.tasks.find(t=>t.id===id);
  const opts=[0,1,2,3,4,5,6,7].map(n=>{const d=add(new Date(),n);return [key(d),`${n===0?'今天':n===1?'明天':n+' 天後'}（${md(key(d))} 星期${W[d.getDay()]}）`]});
  form('延後「'+esc(t.title)+'」',[['to','延到哪一天','',opts],['time','幾點','time']],{to:opts[1][0],time:tm(t,k)},v=>save('tasks',{...t,moved:{...t.moved,[k]:v.to+'T'+(v.time||t.time)}},id));
}
let view='全部',shown='';
const card=(t,b)=>`${t?`<h2>${t}</h2>`:''}<div class="card">${b||'<p>還沒有資料。</p>'}</div>`;
const ICON={'飯':'🍚','嘔吐':'🤮','修剪指甲':'✂️','疫苗':'💉','體重':'⚖️'};
function age(b){
  const t=day(key(new Date())),s=day(b);let y=t.getFullYear()-s.getFullYear();
  const bd=n=>new Date(s.getFullYear()+n,s.getMonth(),s.getDate());
  if(bd(y)>t)y--;
  return `${y}歲${Math.round((t-bd(y))/864e5)}天`;
}
const recRow=r=>`<div class="row" data-edit="${r.id}"><div>${esc(r.type)} ${esc(r.value)} ${esc(r.note)}<small>${r.at.replace('T',' ')}</small></div></div>`;
function line(p){
  if(!p.length)return'';
  const v=p.map(x=>x[1]),lo=Math.min(...v),hi=Math.max(...v),X=i=>p.length<2?150:20+i*260/(p.length-1),Y=n=>hi===lo?60:95-(n-lo)/(hi-lo)*70;
  return `<svg viewBox="0 0 300 125" width="100%" fill="var(--acc)" font-size="10"><polyline fill="none" stroke="var(--acc)" stroke-width="2" points="${p.map((x,i)=>X(i)+','+Y(x[1]))}"/>${p.map((x,i)=>`<circle cx="${X(i)}" cy="${Y(x[1])}" r="3"/><text x="${X(i)}" y="${Y(x[1])-8}" text-anchor="middle">${x[1]}</text><text x="${X(i)}" y="118" text-anchor="middle" fill="var(--mute)">${x[0]}</text>`).join('')}</svg>`;
}
function bars(obj){
  const max=Math.max(1,...Object.values(obj));
  return Object.entries(obj).map(([k,v])=>`<div class="bar"><span>${k}</span><b style="width:${v/max*55}%"></b>${v}</div>`).join('');
}
function months(recs,type,sum){
  const o={},n=new Date();
  for(let i=5;i>=0;i--){const m=key(new Date(n.getFullYear(),n.getMonth()-i,1)).slice(0,7);
    o[m]=recs.filter(r=>r.type===type&&r.at.startsWith(m)).reduce((s,r)=>s+(sum?parseFloat(r.value)||0:1),0)}
  return o;
}
function summary(pet,recs){
  const f=t=>{const r=recs.find(r=>r.type===t);return r?`${r.value}（${r.at.slice(0,10)}）`:'無紀錄'};
  const since=key(add(new Date(),-90));
  return `${pet.name}　${pet.birth?age(pet.birth):''}　${pet.breed||''}\n體重：${f('體重')}\n疫苗：${f('疫苗')}\n除蟲：${f('滴除蟲藥')}\n近90天嘔吐：${recs.filter(r=>r.type==='嘔吐'&&r.at>=since).length} 次`;
}
async function share(name,text){
  const file=new File(['\ufeff'+text],name,{type:name.endsWith('csv')?'text/csv':'text/plain'});
  if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file]}).catch(()=>{});
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();
}
const editStock=s=>form(s?'編輯庫存':'新增庫存',[['name','品項'],['qty','剩多少','number'],['low','剩多少時提醒','number']],s||{qty:10,low:2},
  v=>save('stock',{...v,petId:pid},s?.id),s&&(()=>del('stock',s.id)));

function render(){
  const pet=D.pets.find(p=>p.id===pid)||D.pets[0];pid=pet?.id;
  $('#nav').hidden=!pet;
  if(!pet){app.innerHTML='<div class="center"><h1>寵物日常</h1><p>先新增你的寵物，預設行程會自動建立。</p><button class="main" data-act="pet">新增寵物</button></div>';return}
  const tasks=D.tasks.filter(t=>t.petId===pid),recs=D.records.filter(r=>r.petId===pid).sort((a,b)=>b.at.localeCompare(a.at));
  const stock=D.stock.filter(s=>s.petId===pid),today=day(key(new Date()));
  let h=`<div class="card head"><div class="row">${pet.photo?`<img class="face" data-act="editpet" src="${esc(pet.photo)}" alt="${esc(pet.name)}的照片">`:'<button class="face" data-act="editpet" aria-label="新增照片">🐾</button>'}<div><h1>${esc(pet.name)}</h1><small>${pet.birth?age(pet.birth):'未填生日'}${pet.home?'　到家 '+Math.round((today-day(pet.home))/864e5)+' 天':''}</small></div><button class="bell" data-tab="bell" aria-label="通知">🔔${(n=>n?`<b>${n}</b>`:'')(tasks.flatMap(t=>pending(t,today).filter(k=>due(t,k)<=key(today))).length)}</button><button data-act="editpet">編輯</button></div></div>`;
  if(tab==='home'){
    if(D.pets.length>1)h+=`<div class="chips">${D.pets.map(p=>`<button data-pet="${p.id}" class="${p.id===pid?'main':''}">${esc(p.name)}</button>`).join('')}</div>`;
    const low=stock.filter(s=>+s.qty<=+s.low);
    if(low.length)h+=`<p class="late" data-tab="note">該補貨：${low.map(s=>esc(s.name)).join('、')}</p>`;
    h+=card('待辦',tasks.flatMap(t=>pending(t,today).map(k=>[due(t,k)+tm(t,k),taskRow(t,k)])).sort((a,b)=>a[0].localeCompare(b[0])).map(x=>x[1]).join(''));
    h+='<h2>紀錄</h2><div class="tiles">'+Object.entries({...ICON,'全部':'📋'}).map(([t,i])=>{const r=t==='全部'?recs[0]:recs.find(r=>r.type===t);return `<div class="card" data-view="${t}">${i} ${t}<small>${r?md(r.at.slice(0,10)):'尚無'}</small>${t==='全部'?'':`<button data-rec="${t}" aria-label="新增${t}">＋</button>`}</div>`}).join('')+'</div>';
  }else if(tab==='bell'){
    const all=tasks.flatMap(t=>pending(t,today).map(k=>[due(t,k),taskRow(t,k)])).sort((a,b)=>a[0].localeCompare(b[0])),now=key(today);
    h+=`<div class="chips"><button data-tab="home">‹ 返回</button></div>`+card('今天與逾期',all.filter(x=>x[0]<=now).map(x=>x[1]).join('')||'<p>都完成了。</p>')+card('接下來 7 天',all.filter(x=>x[0]>now&&x[0]<=key(add(today,7))).map(x=>x[1]).join('')||'<p>沒有行程。</p>')+card('手機通知','<button class="main" data-act="push">開啟推播通知</button><button data-act="test">傳一則測試通知</button>');
  }else if(tab==='detail'){
    const list=view==='全部'?recs:recs.filter(r=>r.type===view);
    h+=`<div class="chips"><button data-tab="home">‹ 返回</button>${view==='全部'?'':`<button class="main" data-rec="${view}">新增${view}</button>`}</div>`;
    if(view!=='全部')h+=card('定時提醒',tasks.filter(t=>t.title===view).map(t=>`<div class="row" data-task="${t.id}"><div>⏰ ${TYPES[t.type]} ${t.time}<small>點一下修改</small></div></div>`).join('')+`<button data-remind="${view}">設定提醒</button>`);
    if(view==='體重')h+=card('趨勢（kg）',line(list.filter(r=>parseFloat(r.value)).slice(0,6).reverse().map(r=>[r.at.slice(5,10),parseFloat(r.value)])));
    h+=card(view+'紀錄',list.map(recRow).join(''));
  }else if(tab==='cal'){
    const y=month.getFullYear(),m=month.getMonth(),lead=(new Date(y,m,1).getDay()+6)%7;
    let c=`<div class="row"><button data-month="-1">上月</button><div style="text-align:center">${y}年${m+1}月</div><button data-month="1">下月</button></div><div class="cal">${[...'一二三四五六日'].map(w=>`<small>${w}</small>`).join('')}${'<span></span>'.repeat(lead)}`;
    for(let i=1;i<=new Date(y,m+1,0).getDate();i++){const d=new Date(y,m,i),k=key(d);c+=`<button data-day="${k}" class="${k===sel?'on':''}">${i}${tasks.some(t=>onDay(t,k).length)?'<i></i>':''}</button>`}
    h+=card('',c+'</div>')+card(sel,tasks.flatMap(t=>onDay(t,sel).map(k=>(t.done||[]).includes(k)?`<div class="row"><div>${esc(t.title)}<small>已完成</small></div></div>`:taskRow(t,k))).join(''));
  }else if(tab==='chart'){
    const w=recs.filter(r=>r.type==='體重'&&parseFloat(r.value)).slice(0,6).reverse().map(r=>[r.at.slice(5,10),parseFloat(r.value)]);
    const diff=w.length>1?(w.at(-1)[1]/w.at(-2)[1]-1)*100:0;
    h+=card('體重趨勢（kg）',line(w)+(Math.abs(diff)>=5?`<p class="late">和上次相差 ${diff.toFixed(1)}%，建議留意。</p>`:''));
    h+=card('每月嘔吐次數',bars(months(recs,'嘔吐')))+card('每月支出（元）',bars(months(recs,'支出',true)));
  }else if(tab==='note'){
    for(const t of ['日記','支出','備忘'])h+=card(t,recs.filter(r=>r.type===t).slice(0,5).map(recRow).join('')+`<button data-rec="${t}">新增${t}</button>`);
    h+=card('庫存',stock.map(s=>`<div class="row"><div data-stock="${s.id}">${esc(s.name)}<small class="${+s.qty<=+s.low?'late':''}">剩 ${esc(s.qty)}</small></div><button data-adj="${s.id}|-1">−</button><button data-adj="${s.id}|1">＋</button></div>`).join('')+'<button data-act="stock">新增品項</button>');
    h+=card('就診摘要',`<p style="white-space:pre-line">${esc(summary(pet,recs))}</p><button data-act="summary">分享摘要</button>`);
    h+=card('備份','<button data-act="csv">匯出全部紀錄（CSV）</button>');
  }else{
    h+=card('行程設定（點一下修改）',tasks.map(t=>`<div class="row" data-task="${t.id}"><div>${esc(t.title)}<small>${TYPES[t.type]}，${t.time}</small></div></div>`).join(''))+'<div class="chips"><button class="main" data-act="task">新增行程</button><button data-act="pet">新增寵物</button><button data-act="out">登出</button></div>';
  }
  app.innerHTML=h;
  const now=tab==='detail'?'detail'+view:tab;
  if(now!==shown){
    const order=['home','bell','detail','cal','chart','note','set'],dir=order.indexOf(tab)>=order.indexOf(shown.startsWith('detail')?'detail':shown)?1:-1;
    app.animate([{opacity:0,transform:`translateX(${dir*36}px)`},{opacity:1,transform:'none'}],{duration:280,easing:'cubic-bezier(.2,.8,.2,1)'});
    shown=now;scrollTo(0,0);
  }
  $('#nav').innerHTML=[['home','今天'],['cal','月曆'],['chart','圖表'],['note','手帳'],['set','行程']].map(([k,n])=>`<button data-tab="${k}" class="${(tab==='detail'||tab==='bell'?'home':tab)===k?'on':''}">${n}</button>`).join('');
}
async function enablePush(){
  const M=await import(`${V}firebase-messaging.js`);
  if(!await M.isSupported())throw Error('請從主畫面的 App 圖示開啟');
  if(!config.vapidKey||config.vapidKey==='貼上')throw Error('config.js 還沒填 vapidKey');
  const token=await M.getToken(M.getMessaging(fb),{vapidKey:config.vapidKey,serviceWorkerRegistration:await navigator.serviceWorker.ready});
  await save('tokens',{token,at:new Date().toISOString()},token);
}
async function load(){
  for(const n of Object.keys(D))D[n]=(await F.getDocs(col(n))).docs.map(d=>({...d.data(),id:d.id}));
  render();
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-act],[data-tab],[data-pet],[data-task],[data-done],[data-rec],[data-edit],[data-month],[data-day],[data-stock],[data-adj],[data-later],[data-view],[data-remind]');
  if(!el)return;const x=el.dataset;
  if(x.act==='login')return A.signInWithPopup(auth,new A.GoogleAuthProvider()).catch(e=>alert('登入失敗：'+e.code));
  if(x.act==='out')return A.signOut(auth);
  if(x.act==='pet')return editPet();
  if(x.act==='editpet')return editPet(D.pets.find(p=>p.id===pid));
  if(x.act==='task')return editTask();
  if(x.task)return editTask(D.tasks.find(t=>t.id===x.task));
  if(x.rec)return editRecord(x.rec);
  if(x.edit){const r=D.records.find(r=>r.id===x.edit);return editRecord(r.type,r)}
  if(x.act==='stock')return editStock();
  if(x.stock)return editStock(D.stock.find(s=>s.id===x.stock));
  if(x.adj){const [id,n]=x.adj.split('|'),{id:_,...s}=D.stock.find(s=>s.id===id);el.disabled=true;await save('stock',{...s,qty:Math.max(0,+s.qty+ +n)},id);return load()}
  if(x.act==='summary')return share('summary.txt',summary(D.pets.find(p=>p.id===pid),D.records.filter(r=>r.petId===pid).sort((a,b)=>b.at.localeCompare(a.at))));
  if(x.act==='csv')return share('pet-records.csv',['寵物,類型,內容,項目,時間',...D.records.map(r=>[D.pets.find(p=>p.id===r.petId)?.name,r.type,r.value,r.note,r.at].map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(','))].join('\n'));
  if(x.remind)return editTask(null,{title:x.remind});
  if(x.act==='push'){
    if(!('Notification' in window))return alert('請從主畫面的 App 圖示開啟。');
    if(await Notification.requestPermission()!=='granted')return alert('通知未允許，請到 iPhone 設定 → 通知開啟。');
    return enablePush().then(()=>alert('推播已開啟')).catch(e=>alert('開啟失敗：'+e.message));
  }
  if(x.act==='test'){
    if(!('Notification' in window))return alert('請從主畫面的 App 圖示開啟再測試。');
    if(await Notification.requestPermission()!=='granted')return alert('通知未允許，請到 iPhone 設定 → 通知 → 寵物日常開啟。');
    return (await navigator.serviceWorker.ready).showNotification('寵物日常',{body:'測試成功，手機可以顯示通知。',icon:'icon.png'});
  }
  if(x.later)return postpone(...x.later.split('|'));
  if(x.view){view=x.view;tab='detail'}
  if(x.done){
    const [id,k]=x.done.split('|'),{id:_,...t}=D.tasks.find(t=>t.id===id);
    if(ICON[t.title]){pid=t.petId;return editRecord(t.title,null,()=>save('tasks',{...t,done:[...(t.done||[]),k]},id))}
    el.disabled=true;
    await save('tasks',{...t,done:[...(t.done||[]),k]},id);
    await save('records',{petId:t.petId,type:t.title,value:'完成',at:now()});
    return load();
  }
  if(x.tab)tab=x.tab;if(x.pet)pid=x.pet;if(x.day)sel=x.day;
  if(x.month)month=new Date(month.getFullYear(),month.getMonth()+ +x.month,1);
  render();
});
A.onAuthStateChanged(auth,u=>{
  user=u;
  if(u)return load().then(()=>{if(window.Notification?.permission==='granted')enablePush().catch(()=>{})}).catch(e=>app.textContent='讀取失敗：'+e.message);
  $('#nav').hidden=true;
  app.innerHTML='<div class="center"><img src="icon.png" alt="" width="96"><h1>寵物日常</h1><p>登入後管理你的寵物。</p><button class="main" data-act="login">用 Google 登入</button></div>';
});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');

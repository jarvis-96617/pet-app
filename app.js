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
let user,D={pets:[],tasks:[],records:[]},pid,tab='home',month=new Date(),sel=key(new Date());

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
    :`<input name="${k}" type="${type}" value="${esc(value[k])}">`}</label>`).join('')}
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
function editPet(p){
  form(p?'編輯寵物':'新增寵物',[['name','名字'],['birth','生日','date'],['home','到家日','date'],['breed','品種']],p||{},async v=>{
    if(!v.name.trim())throw Error('請填名字');
    if(p)return save('pets',v,p.id);
    const r=await save('pets',v);pid=r.id;
    const base={petId:r.id,start:key(new Date()),dow:5,date:16,n:30,done:[]};
    for(const t of [{title:'換水',type:'weekly',time:'23:00'},{title:'換貓砂',type:'lastweek',time:'18:00'},{title:'滴除蟲藥',type:'monthly',time:'22:00'}])
      await save('tasks',{...base,...t});
  });
}
const editTask=t=>form(t?'編輯行程':'新增行程',[['title','要做什麼'],['type','重複方式','',Object.entries(TYPES)],['dow','星期（每週／最後一週用）','',[...W].map((w,i)=>[i,'星期'+w])],['date','幾號（每月用）','number'],['n','間隔天數（每隔幾天用）','number'],['start','開始日期','date'],['time','時間','time']],
  t||{type:'weekly',dow:5,date:1,n:7,start:key(new Date()),time:'20:00'},
  v=>save('tasks',{...v,petId:pid,done:t?.done||[]},t?.id),t&&(()=>del('tasks',t.id)));
const now=()=>{const d=new Date();return `${key(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`};
const editRecord=(type,r)=>form(type,[['value',{'飯':'份量（g）與內容','體重':'體重（kg）','疫苗':'疫苗名稱'}[type]||'備註'],['at','時間','datetime-local']],r||{at:now()},
  v=>save('records',{...v,type,petId:pid},r?.id),r&&(()=>del('records',r.id)));

const taskRow=(t,k,late)=>`<div class="row"><div data-task="${t.id}">${esc(t.title)}<small class="${late?'late':''}">${late?'逾期 ':''}${k} ${t.time}</small></div>${k<=key(new Date())?`<button data-done="${t.id}|${k}">完成</button>`:''}</div>`;

function render(){
  const pet=D.pets.find(p=>p.id===pid)||D.pets[0];pid=pet?.id;
  $('#nav').hidden=!pet;
  if(!pet){app.innerHTML='<h1>寵物日常</h1><p>先新增你的寵物，預設行程會自動建立。</p><button class="main" data-act="pet">新增寵物</button>';return}
  const tasks=D.tasks.filter(t=>t.petId===pid),recs=D.records.filter(r=>r.petId===pid).sort((a,b)=>b.at.localeCompare(a.at));
  const today=day(key(new Date()));
  let h=`<div class="row"><div><h1>${esc(pet.name)}</h1><small>${esc(pet.breed)} ${pet.birth?'生日 '+pet.birth:''}${pet.home?'，到家第 '+Math.floor((today-day(pet.home))/864e5)+' 天':''}</small></div><button data-act="editpet">編輯</button></div>`;
  if(tab==='home'){
    h+=`<div class="chips">${D.pets.map(p=>`<button data-pet="${p.id}" class="${p.id===pid?'main':''}">${esc(p.name)}</button>`).join('')}<button data-act="pet">＋寵物</button></div>`;
    h+='<h2>待辦</h2>'+(tasks.map(t=>{const l=last(t,today),n=next(t,today);return (l?taskRow(t,l,true):'')+(n?taskRow(t,n):'')}).join('')||'<p>目前沒有行程。</p>');
    h+='<h2>快速記錄</h2><div class="chips">'+['飯','嘔吐','修剪指甲','疫苗','體重'].map(x=>`<button data-rec="${x}">${x}</button>`).join('')+'</div>';
    h+='<h2>最近紀錄</h2>'+recs.slice(0,15).map(r=>`<div class="row" data-edit="${r.id}"><div>${esc(r.type)} ${esc(r.value)}<small>${r.at.replace('T',' ')}</small></div></div>`).join('');
  }else if(tab==='cal'){
    const y=month.getFullYear(),m=month.getMonth(),lead=(new Date(y,m,1).getDay()+6)%7;
    h+=`<div class="row"><button data-month="-1">上月</button><div style="text-align:center">${y}年${m+1}月</div><button data-month="1">下月</button></div><div class="cal">${[...'一二三四五六日'].map(w=>`<small>${w}</small>`).join('')}${'<span></span>'.repeat(lead)}`;
    for(let i=1;i<=new Date(y,m+1,0).getDate();i++){const d=new Date(y,m,i),k=key(d);h+=`<button data-day="${k}" class="${k===sel?'on':''}">${i}${tasks.some(t=>occurs(t,d))?'<i></i>':''}</button>`}
    h+=`</div><h2>${sel}</h2>`+tasks.filter(t=>occurs(t,day(sel))).map(t=>(t.done||[]).includes(sel)?`<div class="row"><div>${esc(t.title)}<small>已完成</small></div></div>`:taskRow(t,sel)).join('');
  }else{
    h+='<h2>行程設定（點一下修改）</h2>'+tasks.map(t=>`<div class="row" data-task="${t.id}"><div>${esc(t.title)}<small>${TYPES[t.type]}，${t.time}</small></div></div>`).join('')+'<div class="chips"><button class="main" data-act="task">新增行程</button><button data-act="out">登出</button></div>';
  }
  app.innerHTML=h;
  $('#nav').innerHTML=[['home','今天'],['cal','月曆'],['set','行程']].map(([k,n])=>`<button data-tab="${k}" class="${tab===k?'on':''}">${n}</button>`).join('');
}
async function load(){
  for(const n of Object.keys(D))D[n]=(await F.getDocs(col(n))).docs.map(d=>({...d.data(),id:d.id}));
  render();
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-act],[data-tab],[data-pet],[data-task],[data-done],[data-rec],[data-edit],[data-month],[data-day]');
  if(!el)return;const x=el.dataset;
  if(x.act==='login')return A.signInWithPopup(auth,new A.GoogleAuthProvider()).catch(e=>alert('登入失敗：'+e.code));
  if(x.act==='out')return A.signOut(auth);
  if(x.act==='pet')return editPet();
  if(x.act==='editpet')return editPet(D.pets.find(p=>p.id===pid));
  if(x.act==='task')return editTask();
  if(x.task)return editTask(D.tasks.find(t=>t.id===x.task));
  if(x.rec)return editRecord(x.rec);
  if(x.edit){const r=D.records.find(r=>r.id===x.edit);return editRecord(r.type,r)}
  if(x.done){
    const [id,k]=x.done.split('|'),{id:_,...t}=D.tasks.find(t=>t.id===id);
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
  if(u)return load().catch(e=>app.textContent='讀取失敗：'+e.message);
  $('#nav').hidden=true;
  app.innerHTML='<h1>寵物日常</h1><p>登入後管理你的寵物。</p><button class="main" data-act="login">用 Google 登入</button>';
});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');

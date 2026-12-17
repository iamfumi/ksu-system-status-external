const labels={up:"正常",slow:"応答遅延",down:"接続不可",unknown:"未確認",maintenance:"定期メンテナンス"};
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const fmt=t=>new Date(t).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"});
const maintenanceEnabled=false; // Enable after monitoring validation.
const maintenance=(id,t)=>maintenanceEnabled&&id==="moodle"&&new Date(t+9*3600000).getUTCHours()===5;
const periods=[{label:"24時間",count:48,step:1800000,unit:"30分"},{label:"7日間",count:56,step:10800000,unit:"3時間"},{label:"30日間",count:30,step:86400000,unit:"24時間"}];
let selected=0, latest=null;
const controls=el("div","","period-controls");
controls.setAttribute("role","group");controls.setAttribute("aria-label","表示期間");
const buttons=periods.map((p,i)=>{const b=el("button",p.label);b.type="button";b.addEventListener("click",()=>{selected=i;updateControls();if(latest)render(latest)});controls.append(b);return b});
const periodNote=el("p","");
controls.append(periodNote);
document.querySelector("#services").before(controls);
function updateControls(){buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===selected)));periodNote.textContent="直近"+periods[selected].label+"（1マス："+periods[selected].unit+"）"+(selected===2?" ／ 正常率：緑98%以上，黄90%以上，赤90%未満":"");}
updateControls();
function showSummary(summary,services,stale){
 const planned=services.filter(s=>!stale&&maintenance(s.id,Date.now())&&maintenance(s.id,Date.parse(s.history.at(-1)?.at)));
 const groups={down:[],slow:[],unknown:[]};
 for(const s of services){const state=stale?"unknown":s.state;if(state!=="up"&&!planned.includes(s))(groups[state]||groups.unknown).push(s.name)}
 const state=groups.down.length?"down":groups.slow.length?"slow":groups.unknown.length||stale||!services.length?"unknown":"up";
 const titles={up:"正常稼働中",slow:"一部サービスに応答遅延あり",down:"一部サービスに接続障害あり",unknown:"稼働状況が未確認"};
 const symbols={up:"✓",slow:"!",down:"!",unknown:"?"};
 summary.className="summary-"+state;summary.setAttribute("role","status");
 const heading=el("div","","summary-heading");heading.append(el("span",symbols[state],"summary-symbol"),el("strong",titles[state]));summary.replaceChildren(heading);
 if(state==="up")summary.append(el("p",planned.length?"定期メンテナンス対象を除き正常です。":"すべての監視対象は正常です。"));
 else if(stale||!services.length)summary.append(el("p","最新の監視結果を取得できていません。"));
 else for(const k of ["down","slow","unknown"])if(groups[k].length)summary.append(el("p",labels[k]+"："+groups[k].join("，")));
 if(planned.length)summary.append(el("p","定期メンテナンス："+planned.map(s=>s.name).join("，")));
}
function render(d){
 const summary=document.querySelector("#summary"),root=document.querySelector("#services");
 try{
 const period=periods[selected];
 const now=Date.now(), stale=!d.updated||now-Date.parse(d.updated)>75*60000;
 root.replaceChildren();
 showSummary(summary,d.services,stale);
 document.querySelector("#updated").textContent=d.updated?"最終確認："+fmt(d.updated)+" JST":"最終確認：未実施";
 const groups=[["学内システム",["website","moodle","gakunin","bindnote","ccinfo"]],["外部クラウドサービス",["m365","outlook","teams"]]];
 for(const [group,ids] of groups){
 root.append(el("h2",group));
 if(group==="外部クラウドサービス"){const p=el("p","公開URLへの接続確認のみです。各サービスや本学テナントの正常性を保証しません。 ");const link=el("a","Microsoft公式稼働状況");link.href="https://status.cloud.microsoft/";p.append(link);root.append(p);}
 for(const s of d.services.filter(s=>ids.includes(s.id))){
 const a=el("article",""),line=el("div","","line"),state=stale?"unknown":maintenance(s.id,now)&&maintenance(s.id,Date.parse(d.updated))?"maintenance":s.state;
 line.append(el("h2",s.name),el("strong",labels[state],state));a.append(line);if(s.id==="moodle")a.append(el("p","定期メンテナンス：毎日5:00～6:00（日本時間）"));
 a.append(el("p",stale?"応答時間：未確認":"応答時間："+(s.code?s.ms+" ms":"取得不可")+" ／ HTTP "+(s.code||"—")));
 const bars=el("div","","bars");for(let i=period.count-1;i>=0;i--){const end=now-i*period.step,start=end-period.step;const h=s.history.filter(x=>Date.parse(x.at)>start&&Date.parse(x.at)<=end);const active=h.filter(x=>!maintenance(s.id,Date.parse(x.at)));const valid=active.filter(x=>x.state!=="unknown");const first=s.history.length?Date.parse(s.history[0].at):Infinity;const observedStart=Math.max(start,first);const expected=Math.max(0,Math.floor((Math.min(end,now)-observedStart)/1800000));const missing=h.length<expected;const planned=h.length>0&&active.length===0;const normalRate=valid.length?valid.filter(x=>x.state==="up").length/valid.length:0;const st=selected===2?(planned?(missing?"slow":"up"):!valid.length?"unknown":normalRate<0.90?"down":normalRate<0.98||missing||active.some(x=>x.state==="unknown")?"slow":"up"):valid.some(x=>x.state==="down")?"down":planned?"maintenance":!valid.length?"unknown":missing||active.some(x=>x.state!=="up")?"slow":"up";const b=el("span","",st);b.title=fmt(start)+" ～ "+fmt(end)+" "+labels[st]+(selected===2&&valid.length?" ／ 正常率 "+(normalRate*100).toFixed(2)+"%":"");bars.append(b)}a.append(bars);const axis=el("div","","line");axis.append(el("small",period.label+"前"),el("small","現在"));a.append(axis);
 const rates=[1,7,30].map(n=>{const h=s.history.filter(x=>Date.parse(x.at)>now-n*86400000&&x.state!=="unknown"&&!maintenance(s.id,Date.parse(x.at)));return n+"日："+(h.length?(100*h.filter(x=>x.state!=="down").length/h.length).toFixed(2)+"%":"—")});a.append(el("p",rates.join("　")));
 root.append(a)
 }}
 }catch(e){showSummary(summary,[],true);root.replaceChildren();document.querySelector("#updated").textContent=""}
 }
async function refresh(){try{const r=await fetch("status.json",{cache:"no-store"});if(!r.ok)throw Error();latest=await r.json();render(latest)}catch(e){latest=null;showSummary(document.querySelector("#summary"),[],true);document.querySelector("#services").replaceChildren();document.querySelector("#updated").textContent=""}}
refresh();setInterval(refresh,60000);

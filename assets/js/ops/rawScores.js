import {loadFilmsData} from "/assets/js/films-data.js?v=20261219-bav";
import {num,count,ratio,showdown,engagement,ratingCounts,rawScore,dayKey,shiftDay,saturday,rangeStats,lastFullWeek,mergeFilmRows} from "./opsMetrics.js?v=20261219-bav";

const dbUrl = "https://johklrouorflqfmzpiaw.supabase.co";
const anonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpvaGtscm91b3JmbHFmbXpwaWF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk5NzgzNDQsImV4cCI6MjA4NTU1NDM0NH0.28kgIYh_BW-Ok2EHtxvm0NZM4e_0k2HzSFN0bkj9NPw";
const db=window.supabase?.createClient(dbUrl,anonKey);
const el=id=>document.getElementById(id);
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
const fmt=x=>num(x)===null?"—":Number(x).toLocaleString("en-GB",{maximumFractionDigits:2});
const score=x=>num(x)===null?"—":Number(x).toFixed(2);
const pct=x=>x===null?"—":Math.round(x*100)+"%";
const dateFormat=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const relFormat=new Intl.RelativeTimeFormat("en-GB",{numeric:"auto"});
const dLabel=x=>x&&Number.isFinite(Date.parse(x))?dateFormat.format(new Date(x)):"—";
function relative(x){if(!x||!Number.isFinite(Date.parse(x)))return "—";const m=Math.round((Date.parse(x)-Date.now())/60000);return Math.abs(m)<60?relFormat.format(m,"minute"):Math.abs(m)<1440?relFormat.format(Math.round(m/60),"hour"):relFormat.format(Math.round(m/1440),"day");}
const writer=x=>({rob:"Rob",kev:"Kev",bhav:"Bav",other:"Other / legacy"}[x]||"Other");
const fName=f=>f?f.title+(f.owner!=="other"?" · "+writer(f.owner):""):"—";
const state={totals:null,daily:null,films:null,filmMeta:null,engagement:null,range:30,chart:null,showdown:null,refreshing:false,showdownRequest:0,expanded:new Set()};
const safeStorage=(method,key,val)=>{try{return window.sessionStorage[method](key,val)}catch{return null}};
const accessKey="nccc_ops_showdown_access_v1";
let accessCode=safeStorage("getItem",accessKey)||"";
const setStatus=(id,message,isError=false)=>{const node=el(id);node.textContent=message;node.className=isError?"ops-error":"ops-muted";node.hidden=!message};
const kpi=(label,value,note="")=>`<div class="ops-kpi-item"><span class="ops-kpi-label">${esc(label)}</span><strong class="ops-kpi-value">${esc(value)}</strong>${note?`<span class="ops-kpi-note">${esc(note)}</span>`:""}</div>`;
const insight=(label,value,detail)=>`<div class="ops-insight"><p class="ops-eyebrow">${esc(label)}</p><strong>${esc(value)}</strong><p>${esc(detail)}</p></div>`;
const select=async(view,columns,order)=>{if(!db)throw Error("Voting service unavailable");let q=db.from(view).select(columns);if(order)q=q.order(order,{ascending:true});const {data,error}=await q;if(error)throw Error(error.message);return data;};

function renderTotals(){
 const grid=el("opsKpiGrid");const t=state.totals;
 if(!t){grid.innerHTML='<p class="ops-error">Voting totals unavailable.</p>';el("opsKpiMeta").textContent="";return}
 grid.innerHTML=[kpi("All-time ratings",fmt(t.total_votes),"Total film rating votes"),kpi("Unique voters",fmt(t.unique_voters),"Tracked visitor/device IDs"),kpi("Last 7 days",fmt(t.votes_7d),"Rolling seven days"),kpi("Today",fmt(t.votes_today),fmt(t.votes_24h)+" in the last 24h"),kpi("Ratings per voter",fmt(t.votes_per_voter),"All-time average"),kpi("Last rating",relative(t.last_vote_at),dLabel(t.last_vote_at))].join("");
 el("opsKpiMeta").textContent="Does not include American Psycho head-to-head ballots.";
}
function renderShowdown(data){
 state.showdown=showdown(data.rob,data.bhav);const s=state.showdown;
 el("ops-rob-votes").textContent=fmt(s.rob);el("ops-bhav-votes").textContent=fmt(s.bhav);
 el("ops-rob-share").textContent=s.robPct===null?"—":s.robPct+"%";
 el("ops-bhav-share").textContent=s.bhavPct===null?"—":s.bhavPct+"%";
 el("ops-rob-bar").style.width=(s.robPct??0)+"%";el("ops-bhav-bar").style.width=(s.bhavPct??0)+"%";
 el("ops-split-track").setAttribute("aria-label",s.total?`Rob ${s.robPct}%, Bav ${s.bhavPct}%`:"No head-to-head votes yet");
 el("ops-showdown-verdict").textContent=s.total===0?"No showdown ballots yet":s.leader?`${s.leader} leads by ${s.lead} ${s.lead===1?"vote":"votes"} · ${fmt(s.total)} total ballots`:`Tied · ${fmt(s.total)} total ballots`;
 el("ops-showdown-result").hidden=false;el("ops-showdown-access").hidden=true;el("ops-lock-showdown").hidden=!accessCode;
 setStatus("ops-showdown-state","");
}
function hideShowdown(message,showAccess=true){
 state.showdown=null;el("ops-showdown-result").hidden=true;el("ops-showdown-access").hidden=!showAccess;el("ops-lock-showdown").hidden=true;setStatus("ops-showdown-state",message);
}
async function edgeRequest(name,body){
 const r=await fetch(dbUrl+"/functions/v1/"+name,{method:"POST",headers:{"Content-Type":"application/json",apikey:anonKey,Authorization:"Bearer "+anonKey},body:JSON.stringify(body),cache:"no-store"});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){const err=Error("Score unavailable");err.status=r.status;throw err}return data;
}
async function refreshShowdown({code=accessCode}={}){
 const ticket=++state.showdownRequest;
 if(code){
   setStatus("ops-showdown-state","Checking live head-to-head votes…");
   try {
     const data=await edgeRequest("ops_showdown_summary",{code});
     if(ticket!==state.showdownRequest)return;
     accessCode=code;safeStorage("setItem",accessKey,code);el("ops-access-code").value="";renderShowdown(data);return;
   } catch(error) {
     if(ticket!==state.showdownRequest)return;
     if(error.status===403||error.status===401){accessCode="";safeStorage("removeItem",accessKey);hideShowdown("Access code not recognised. Try again.");}
     else hideShowdown("Could not refresh the showdown score. Try again.");
     return;
   }
 }
 if(ticket===state.showdownRequest)hideShowdown("Enter your private Ops code to reveal the live showdown.");
}
function renderRatingComparison(){
 const box=el("ops-rating-comparison");
 if(!state.films){box.hidden=true;return}
 const rows=["rob-american-psycho","bhav-american-psycho"].map(id=>state.films.find(f=>f.film_id===id));
 if(!rows.every(Boolean)){box.hidden=true;return}
 box.innerHTML=`<h3>Film ratings, separately</h3><div class="ops-rating-comp-grid">${rows.map(f=>`<div><span>${writer(f.owner)}</span><strong>${score(f.listener)} /10 <small>(${fmt(f.votes)} ratings)</small></strong><span>Host: ${score(f.host)} /10</span></div>`).join("")}</div>`;
 box.hidden=false;
}

function renderInsights(){
 const cards=[];
 if(state.engagement){
   const e=state.engagement;
   cards.push(insight("Repeat voting",pct(e.repeatRate),e.total?`${fmt(e.repeat)} of ${fmt(e.total)} tracked voters rated 2+ films; ${fmt(e.one)} rated only one. Opportunity: encourage a second rating.`:"No tracked voters yet."));
 }
 if(state.films){
   const data=state.films, most=[...data].filter(f=>f.votes>0).sort((a,b)=>b.votes-a.votes||a.title.localeCompare(b.title))[0];
   const hot=[...data].filter(f=>f.week>0).sort((a,b)=>b.week-a.week||b.recent-a.recent||a.title.localeCompare(b.title))[0];
   const favourite=[...data].filter(f=>f.votes>=3&&f.listener!==null).sort((a,b)=>b.listener-a.listener||b.votes-a.votes)[0];
   const gap=[...data].filter(f=>f.votes>=3&&f.gap!==null).sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap)||b.votes-a.votes)[0];
   if(hot)cards.push(insight("Most active · 7 days",fName(hot),`${fmt(hot.week)} film ratings in the last 7 days.`));
   else cards.push(insight("Most active · 7 days","No recent ratings","No film ratings were recorded in the last seven days."));
   if(most)cards.push(insight("Most rated · all time",fName(most),`${fmt(most.votes)} film ratings · ${score(most.listener)}/10 listener average.`));
   if(favourite)cards.push(insight("Highest rated · 3+ votes",fName(favourite),`${score(favourite.listener)}/10 listener average from ${fmt(favourite.votes)} ratings.`));
   if(gap)cards.push(insight("Biggest host/audience gap · 3+ votes",fName(gap),`Listeners ${gap.gap<0?"rated lower":"rated higher"} by ${Math.abs(gap.gap).toFixed(2)} points · ${score(gap.listener)} vs ${score(gap.host)}/10.`));
   if(state.filmMeta&&state.filmMeta.length){
     const released=data.filter(f=>f.released), unrated=released.filter(f=>!f.votes);
     if(released.length)cards.push(insight("Released rewrite coverage",`${released.length-unrated.length}/${released.length} rated`,unrated.length?`${unrated.length} released rewrites have no ratings yet. Filter by fewest votes to find them.`:"Every released rewrite in the loaded catalogue has a rating."));
   }
 }
 el("ops-insight-grid").innerHTML=cards.join("")||'<p class="ops-muted">Insights unavailable until aggregate data loads.</p>';
}
function renderEngagement(){
 const e=state.engagement;
 if(!e){setStatus("ops-voter-state","Voter engagement unavailable.",true);el("ops-voter-kpis").hidden=true;el("ops-engagement-bars").innerHTML="";el("ops-voter-table-body").innerHTML="";return}
 setStatus("ops-voter-state","");el("ops-voter-kpis").hidden=false;
 el("ops-voter-kpis").innerHTML=kpi("Repeat voting",pct(e.repeatRate))+kpi("3+ films",fmt(e.plus)+" voters");
 const bars=[["One film",e.one],["Two films",e.two],["Three or more",e.plus]];
 el("ops-engagement-bars").innerHTML=bars.map(([title,val])=>`<div class="ops-engagement-row"><div><span>${title}</span><strong>${fmt(val)} · ${pct(ratio(val,e.total))}</strong></div><div class="ops-small-track"><span style="width:${e.total?val/e.total*100:0}%"></span></div></div>`).join("");
}
function renderTrend(){
 if(state.chart){state.chart.destroy();state.chart=null}
 const rows=state.daily;if(!rows){setStatus("ops-trend-state","Daily vote data unavailable.",true);el("ops-chart-container").hidden=true;el("ops-trend-kpis").innerHTML="";el("ops-trend-note").textContent="";return}
 const subset=rows.slice(-state.range),votes=subset.reduce((s,r)=>s+count(r.votes),0),peak=[...subset].sort((a,b)=>count(b.votes)-count(a.votes))[0];
 el("ops-trend-kpis").innerHTML=kpi("Ratings in view",fmt(votes))+kpi("Peak day",peak&&count(peak.votes)?fmt(peak.votes)+" ratings":"—",peak&&count(peak.votes)?dLabel(peak.day):"");
 el("ops-trend-note").textContent="Today may be incomplete. Exact daily figures are in Timeline analysis.";
 const hasChart=typeof window.Chart==="function"&&subset.length;
 el("ops-chart-container").hidden=!hasChart;
 if(!hasChart){setStatus("ops-trend-state","Chart unavailable. Daily figures remain available in Timeline analysis.");return}
 try{
 const labels=subset.map(r=>new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(r.day+"T00:00:00Z")));
 state.chart=new window.Chart(el("votesTrendChart30"),{type:"bar",data:{labels,datasets:[{label:"Film ratings",data:subset.map(r=>count(r.votes)),backgroundColor:subset.map((_,i)=>i===subset.length-1?"#a68a72":"#f28a36"),borderRadius:3}]},options:{responsive:true,maintainAspectRatio:false,animation:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:"#bdb4a6",maxTicksLimit:state.range===7?7:6}},y:{beginAtZero:true,ticks:{color:"#bdb4a6",precision:0},grid:{color:"#39342e"}}}}});
 setStatus("ops-trend-state","");
 }catch{el("ops-chart-container").hidden=true;setStatus("ops-trend-state","Chart unavailable; use Timeline analysis.")}
}
function renderWeekly(){
 if(!state.daily||!state.daily.length){setStatus("ops-weekly-state","Weekly data unavailable.",true);el("ops-weekly-kpis").hidden=true;el("ops-week-label").textContent="Last full Saturday–Friday";return}
 const today=dayKey(new Date()),w=lastFullWeek(state.daily,today);el("ops-week-label").textContent=dLabel(w.from)+" – "+dLabel(w.end);
 if(!w.current.complete||!w.previous.complete){setStatus("ops-weekly-state","Not enough complete days to compare the last two full weeks.");el("ops-weekly-kpis").hidden=true;return}
 setStatus("ops-weekly-state","");const diff=w.current.votes-w.previous.votes,change=w.previous.votes?diff/w.previous.votes:null;
 el("ops-weekly-kpis").innerHTML=kpi("Last full week",fmt(w.current.votes)+" ratings")+kpi("Previous week",fmt(w.previous.votes)+" ratings",dLabel(w.prior)+" – "+dLabel(w.before))+kpi("Week-on-week",`${diff>0?"+":""}${fmt(diff)} ratings`,change!==null?`${change>0?"+":""}${Math.round(change*100)}%`:"Previous week had no ratings")+kpi("Average rating",score(w.current.avg)+(w.current.avg===null?"":" /10"),w.previous.avg!==null?"Previous: "+score(w.previous.avg)+" /10":"No ratings in previous week");
 el("ops-weekly-kpis").hidden=false;
}
function renderTimeline(){
 const body=el("ops-analysis-table-body"),rows=state.daily;if(!rows||!rows.length){body.innerHTML="";setStatus("ops-analysis-state","Timeline unavailable.",true);return}
 const first=rows[0].day,last=rows[rows.length-1].day;
 for(const input of [el("ops-date-from"),el("ops-date-to")]){input.min=first;input.max=last;}
 if(!el("ops-date-from").value||el("ops-date-from").value<first)el("ops-date-from").value=first;
 if(!el("ops-date-to").value||el("ops-date-to").value>last)el("ops-date-to").value=last;
 const from=el("ops-date-from").value,to=el("ops-date-to").value;
 if(from>to||from<first||to>last){setStatus("ops-analysis-state","Select a valid range within the available 30 days.");body.innerHTML="";return}
 const group=el("ops-group-by").value, bucket=key=>group==="weekly"?saturday(key):group==="monthly"?key.slice(0,7)+"-01":key;
 const buckets=new Map();
 for(const row of rows.filter(r=>r.day>=from&&r.day<=to)){const key=bucket(row.day);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(row)}
 const releases=new Map();
 for(const f of state.filmMeta||[]){
   if(!f.active||f.placeholder||f.category!=="rewritten"||!f.podcasted_at)continue;
   let key;try{key=dayKey(new Date(f.podcasted_at));}catch{continue}
   if(key<from||key>to)continue;const b=bucket(key);if(!releases.has(b))releases.set(b,[]);releases.get(b).push(f.title+" · "+writer(f.owner))
 }
 body.innerHTML=[...buckets].reverse().map(([key,selected])=>{
   const s=rangeStats(selected,selected[0].day,selected[selected.length-1].day);
   const label=group==="weekly"?dLabel(key)+" – "+dLabel(shiftDay(key,6)):group==="monthly"?new Date(key+"T00:00:00Z").toLocaleDateString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"}):dLabel(key);
   return `<tr><td>${esc(label)}</td><td>${(releases.get(key)||[]).map(esc).join("<br>")||"—"}</td><td>${fmt(s.votes)}</td><td>${fmt(s.score)}</td><td>${score(s.avg)}</td></tr>`;
 }).join("");
 setStatus("ops-analysis-state",`${dLabel(from)} – ${dLabel(to)} · Partial weeks/months are limited to the selected dates. Raw scores are approximate because daily averages are rounded.`);
}
function filteredFilms(){
 const q=el("ops-film-search").value.trim().toLowerCase(),w=el("ops-writer").value,sort=el("ops-film-sort").value;
 let rows=(state.films||[]).filter(f=>(w==="all"||w===f.owner)&&(!q||(fName(f)+" "+f.film_id).toLowerCase().includes(q)));
 const rank=(f)=>sort==="votes"?f.votes:sort==="least"?-f.votes:sort==="week"?f.week:sort==="rating"?(f.votes>=3&&f.listener!==null?f.listener:-1):sort==="gap"?(f.votes>=3&&f.gap!==null?Math.abs(f.gap):-1):Date.parse(f.last_vote_at||"")||0;
 return rows.sort((a,b)=>rank(b)-rank(a)||b.votes-a.votes||a.title.localeCompare(b.title));
}
function filmDetail(f){
 const counts=ratingCounts(f),max=Math.max(1,...counts);const exact=rawScore(f);
 return `<div class="ops-film-details"><div class="ops-detail-meta"><span>Raw rating total: <strong>${exact===null?"—":fmt(exact)}</strong></span><span>First vote: <strong>${dLabel(f.first_vote_at)}</strong></span><span>Released: <strong>${dLabel(f.release)}</strong></span><span>Host/listener gap: <strong>${f.gap===null?"—":(f.gap>0?"+":"")+f.gap.toFixed(2)}</strong></span></div><div class="ops-dist" role="list" aria-label="Rating distribution">${counts.map((c,i)=>`<div role="listitem"><span>${i+1}/10</span><div class="ops-small-track"><span style="width:${100*c/max}%"></span></div><strong>${fmt(c)}</strong></div>`).join("")}</div></div>`;
}
function renderFilms(){
 const body=el("ops-table-body");body.innerHTML="";
 if(!state.films){setStatus("ops-state","Film performance unavailable.",true);el("ops-film-count").textContent="";el("ops-export").disabled=true;return}
 const rows=filteredFilms();el("ops-film-count").textContent=`${rows.length} of ${state.films.length} films`;setStatus("ops-state",!state.filmMeta?"Film metadata unavailable; showing historical aggregate IDs only.":rows.length?"":"No matching films.");el("ops-export").disabled=!rows.length;
 body.innerHTML=rows.map((f,i)=>{
   const open=state.expanded.has(f.film_id),id="ops-film-detail-"+i;
   return `<tr><td><button class="ops-film-btn" type="button" data-film-id="${esc(f.film_id)}" aria-expanded="${open}" aria-controls="${id}"><span class="ops-film-title">${esc(f.title)}</span><span class="ops-film-date">${esc(writer(f.owner))}${!f.known?" · metadata unavailable":""}</span></button></td><td>${fmt(f.votes)}</td><td>${fmt(f.recent)}</td><td>${fmt(f.week)}</td><td>${score(f.listener)}${f.votes>0&&f.votes<3?' <span class="ops-low-sample" title="Fewer than three votes">*</span>':""}</td><td>${score(f.host)}</td><td>${esc(relative(f.last_vote_at))}</td></tr><tr id="${id}" class="ops-detail-row" ${open?"":"hidden"}><td colspan="7">${filmDetail(f)}</td></tr>`;
 }).join("");
}
function exportFilms(){
 const rows=filteredFilms(),headers=["Film","Writer","Votes","Votes 24h","Votes 7d","Listener /10","Host /10","Raw rating total","Last vote UTC"];
 const safeCell=v=>{let s=String(v??"");if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const data=[headers,...rows.map(f=>[f.title,writer(f.owner),f.votes,f.recent,f.week,f.listener,f.host,rawScore(f),f.last_vote_at])].map(r=>r.map(safeCell).join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\uFEFF"+data],{type:"text/csv;charset=utf-8;"})),a=document.createElement("a");a.href=url;a.download="nccc-film-performance-"+dayKey(new Date())+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function refreshAll(){
 if(state.refreshing)return;state.refreshing=true;el("ops-refresh").disabled=true;el("ops-refresh").textContent="Refreshing…";el("ops-refresh-status").textContent="Refreshing aggregates.";
 const tasks=[
  (async()=>{const t=await select("ops_vote_totals","total_votes,votes_today,votes_24h,votes_7d,unique_voters,last_vote_at,votes_per_voter");state.totals=t[0]||null;renderTotals();})(),
  (async()=>{state.daily=await select("ops_votes_by_day_30","day,votes,unique_voters,avg_rating","day");renderTrend();renderWeekly();renderTimeline();})(),
  (async()=>{const [rows,meta]=await Promise.all([select("ops_film_vote_summary","film_id,votes_total,last_vote_at,first_vote_at,votes_last_24h,votes_last_7d,avg_rating,rating_counts"),loadFilmsData().catch(()=>null)]);state.filmMeta=meta;state.films=mergeFilmRows(rows,meta||[]);renderFilms();renderInsights();renderTimeline();renderRatingComparison();})(),
  (async()=>{const dist=await select("ops_voter_film_count_distribution","films_voted,voters","films_voted");state.engagement=engagement(dist);el("ops-voter-table-body").innerHTML=dist.map(r=>`<tr><td>${fmt(r.films_voted)}</td><td>${fmt(r.voters)}</td></tr>`).join("");renderEngagement();renderInsights();})(),
  refreshShowdown()
 ];
 const outcomes=await Promise.allSettled(tasks);
 if(outcomes[0].status==="rejected")state.totals=null;
 if(outcomes[1].status==="rejected")state.daily=null;
 if(outcomes[2].status==="rejected"){state.films=null;state.filmMeta=null;}
 if(outcomes[3].status==="rejected")state.engagement=null;
 try{renderTotals();renderInsights();renderTrend();renderWeekly();renderTimeline();renderEngagement();renderFilms();renderRatingComparison();
 el("ops-refreshed-at").textContent=new Date().toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"});
 el("ops-refresh-status").textContent=outcomes.slice(0,4).some(r=>r.status==="rejected")?"Some sources failed; see dashboard messages.":"Dashboard refreshed.";
 }finally{state.refreshing=false;el("ops-refresh").disabled=false;el("ops-refresh").textContent="Refresh data";}
}
el("ops-refresh").addEventListener("click",refreshAll);
el("ops-access-form").addEventListener("submit",async e=>{e.preventDefault();el("ops-unlock").disabled=true;try{await refreshShowdown({code:el("ops-access-code").value.trim()})}finally{el("ops-unlock").disabled=false}});
el("ops-lock-showdown").addEventListener("click",()=>{++state.showdownRequest;accessCode="";safeStorage("removeItem",accessKey);hideShowdown("Score locked. Enter your private Ops code to show it again.")});
for(const days of [7,30])el("ops-trend-"+days).addEventListener("click",()=>{state.range=days;for(const n of [7,30])el("ops-trend-"+n).setAttribute("aria-pressed",String(n===days));renderTrend()});
for(const id of ["ops-date-from","ops-date-to","ops-group-by"])el(id).addEventListener("change",renderTimeline);
for(const id of ["ops-film-search","ops-writer","ops-film-sort"])el(id).addEventListener(id==="ops-film-search"?"input":"change",renderFilms);
el("ops-clear-filters").addEventListener("click",()=>{el("ops-film-search").value="";el("ops-writer").value="all";el("ops-film-sort").value="recent";renderFilms()});
el("ops-export").addEventListener("click",exportFilms);el("ops-export").disabled=true;
el("ops-table-body").addEventListener("click",e=>{const btn=e.target.closest("[data-film-id]");if(!btn)return;const id=btn.dataset.filmId;if(state.expanded.has(id)){state.expanded.delete(id)}else state.expanded.add(id);const open=state.expanded.has(id);btn.setAttribute("aria-expanded",String(open));el(btn.getAttribute("aria-controls")).hidden=!open});
el("ops-copy-link").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(location.href);el("ops-copy-link").textContent="Copied"}catch{el("ops-copy-link").textContent="Copy failed"}setTimeout(()=>el("ops-copy-link").textContent="Copy link",1600)});
refreshAll().catch(()=>{setStatus("ops-refresh-status","Dashboard refresh failed.");el("ops-refresh").disabled=false;el("ops-refresh").textContent="Refresh data"});

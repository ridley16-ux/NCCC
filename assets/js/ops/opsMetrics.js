// Pure helpers for the internal aggregate dashboard.
export const num = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
export const count = value => Math.max(0, num(value) ?? 0);
export const ratio = (a,b) => b > 0 ? a / b : null;
export function hostRating(film) {
  const parts = [film?.coherence, film?.entertainment, film?.originality].map(num);
  return parts.every(x => x !== null && x >= 0 && x <= 10) ? parts.reduce((a,b) => a+b,0)/3 : null;
}
export function showdown(rob,bhav) {
  if (![rob,bhav].every(x => Number.isInteger(x) && x >= 0)) throw new Error("Invalid showdown totals");
  const total = rob+bhav, lead = Math.abs(rob-bhav);
  const robPct=total ? Math.round(100*rob/total) : null;
  return {rob,bhav,total,lead,robPct,bhavPct:total?100-robPct:null,leader:rob>bhav?"Rob":bhav>rob?"Bhav":null};
}
export function engagement(rows) {
  const total=rows.reduce((s,r)=>s+count(r.voters),0);
  const one=rows.filter(r=>Number(r.films_voted)===1).reduce((s,r)=>s+count(r.voters),0);
  const two=rows.filter(r=>Number(r.films_voted)===2).reduce((s,r)=>s+count(r.voters),0);
  const plus=rows.filter(r=>Number(r.films_voted)>=3).reduce((s,r)=>s+count(r.voters),0);
  return {total,one,two,plus,repeat:two+plus,repeatRate:ratio(two+plus,total)};
}
export function ratingCounts(row) {
  const data=row?.rating_counts||{};
  return Array.from({length:10},(_,i)=>count(data[String(i+1)]));
}
export function rawScore(row) {
  const counts=ratingCounts(row);
  return counts.reduce((a,b)=>a+b,0)===count(row?.votes_total)
    ? counts.reduce((a,b,i)=>a+b*(i+1),0):null;
}
export const dayKey = date => date.toISOString().slice(0,10);
export const dateFromKey = key => new Date(key+"T00:00:00Z");
export const shiftDay = (key,delta) => { const d=dateFromKey(key);d.setUTCDate(d.getUTCDate()+delta);return dayKey(d); };
export function saturday(key) { return shiftDay(key,-((dateFromKey(key).getUTCDay()+1)%7)); }
export function rangeStats(rows,from,to) {
  const wanted = Math.round((dateFromKey(to)-dateFromKey(from))/86400000)+1;
  const selected=rows.filter(r=>r.day>=from&&r.day<=to);
  const votes=selected.reduce((s,r)=>s+count(r.votes),0);
  const rated=selected.filter(r=>count(r.votes)>0&&num(r.avg_rating)!==null);
  const score=rated.reduce((s,r)=>s+count(r.votes)*num(r.avg_rating),0);
  const ratedVotes=rated.reduce((s,r)=>s+count(r.votes),0);
  return {votes,score,avg:ratedVotes===votes&&votes>0?score/votes:null,complete:wanted>0&&new Set(selected.map(r=>r.day)).size===wanted,days:selected.length};
}
export function lastFullWeek(rows,today) {
  const end=shiftDay(saturday(today),-1), from=shiftDay(end,-6);
  const before=shiftDay(from,-1), prior=shiftDay(before,-6);
  return {from,end,prior,before,current:rangeStats(rows,from,end),previous:rangeStats(rows,prior,before)};
}
export function mergeFilmRows(votes,films) {
  const byId=new Map(films.filter(f=>f.id).map(f=>[f.id,f]));
  const records=new Map(votes.map(r=>[r.film_id,r]));
  // Historic voted records are retained, even if renamed or removed from the manifest.
  for(const f of films) if(f.active&&!f.placeholder&&f.category==="rewritten"&&!records.has(f.id))
    records.set(f.id,{film_id:f.id,votes_total:0,votes_last_24h:0,votes_last_7d:0,avg_rating:null,rating_counts:{}});
  return [...records.values()].map(row=>{
    const f=byId.get(row.film_id);
    const owner=["rob","kev","bhav"].includes(f?.owner)?f.owner:"other";
    const host=hostRating(f), listener=count(row.votes_total)>0?num(row.avg_rating):null;
    return {...row,title:f?.title||row.film_id,owner,known:!!f,released:!!f?.active&&!f?.placeholder&&f?.category==="rewritten",release:f?.podcasted_at||f?.podcastDate||null,host,listener,votes:count(row.votes_total),week:count(row.votes_last_7d),recent:count(row.votes_last_24h),gap:host!==null&&listener!==null?listener-host:null};
  });
}

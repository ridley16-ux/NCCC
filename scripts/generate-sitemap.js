// Rebuild static film pages, searchable transcripts, URL map and sitemap.
const fs=require("fs"),path=require("path");
const root=path.resolve(__dirname,"..");
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),"utf8").replace(/^\uFEFF/,""));
const manifest=read("assets/data/films/manifest.json");
const records=manifest.films.map(entry=>({entry,film:read(entry.path.replace(/^\//,""))}));
const transcripts=fs.readdirSync(path.join(root,"assets/data/transcripts"));
const editorials=read("assets/data/editorials.json");
const generate=function generate(records, transcriptNames, now, editorials = {}) {
 const base="https://nocontextcinemaclub.com", brand="No Context Cinema Club", files={}, routes={}, urls=["/","/pages/listen.html","/pages/contact.html","/pages/awards.html","/films/"];
 const esc=x=>String(x??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
 const slug=x=>String(x??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/['’]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
 const owner=x=>x.entry.path.includes("/kevs/")?"Kev":x.entry.path.includes("/bhavs/")?"Bhav":x.entry.path.includes("/robs/")?"Rob":"Real";
 const safeUrl=x=>typeof x==="string"&&(/^(https:\/\/|\/(?!\/))/.test(x))?x:"";
 const date=x=>{const v=x.film.podcasted_at||x.film.podcastedAt||x.film.podcastDate;if(!v)return null;const p=Date.parse(v);if(!Number.isFinite(p))throw Error("Invalid publish date for "+x.film.id);return p;};
 const valid=records.filter(x=>x.entry.active===true&&!x.film.placeholder&&(date(x)===null||date(x)<=now));
 const groups=new Map();
 for(const x of valid){const key=x.entry.path.split("/").pop().replace(/\.json$/,"");if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);}
 const mapped=[];const used=new Set();
 for(const [key,items] of groups){const real=items.find(x=>owner(x)==="Real");const rewrites=items.filter(x=>owner(x)!=="Real");if(!rewrites.length)continue;const name=(real||rewrites[0]).film.title;let s=slug(name)||key;if(used.has(s))s=slug(key);if(used.has(s))throw Error("Duplicate film route "+s);used.add(s);mapped.push({key,items,real,rewrites,name,s,url:`/films/${s}/`});}
 mapped.sort((a,b)=>a.name.localeCompare(b.name));
 const link=(url,label)=>`<a href="${esc(url)}">${esc(label)}</a>`;
 const intro="What happens when someone rewrites a film they haven't seen? Discover alternative movie plots from our comedy film podcast and decide which version deserves the glory.";
 const imageFor=f=>{const url=safeUrl(f?.poster);return url?(url.startsWith("/")?base+url:url):base+"/assets/img/ui/main-logo.webp";};
 const short=s=>{const t=String(s||"").replace(/\s+/g," ").trim();return t.length<=155?t:t.slice(0,152).replace(/\s+\S*$/,"")+"…";};
 const old=f=>`/pages/episode.html?id=${encodeURIComponent(f.id)}`;
 function write(url,title,description,body,image,schema,transcript) {
  const canonical=base+url;const graph={"@context":"https://schema.org","@graph":[{"@type":"WebPage","@id":canonical+"#webpage",name:title,url:canonical,description},...(schema?[schema]:[])]};
  const nav=`<header class="library-header"><a href="/"><img src="/assets/img/ui/main-logo.webp" alt="${brand}" width="320"></a><nav aria-label="Primary"><a href="/">Leaderboard</a><a href="/films/">The Cutting Room</a><a href="/pages/awards.html">Awards</a><a href="/pages/listen.html">Listen</a><a href="/pages/contact.html">Contact</a></nav></header>`;
  const foot=`<footer class="library-footer"><a href="/">Leaderboard</a> · <a href="/films/">The Cutting Room</a> · <a href="/pages/awards.html">Film Awards</a> · <a href="/pages/listen.html">Listen</a><p>Many films were harmed in the making of this podcast.</p></footer>`;
  const html=`<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(short(description))}"><link rel="canonical" href="${esc(canonical)}"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(short(description))}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(image||imageFor(null))}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(short(description))}"><meta name="twitter:image" content="${esc(image||imageFor(null))}"><link rel="icon" href="/assets/img/icons/favicon-32x32.png"><link rel="stylesheet" href="/assets/css/site.css"><link rel="stylesheet" href="/assets/css/film-library.css"><script type="application/ld+json">${JSON.stringify(graph).replace(/</g,"\\u003c")}</script><script async src="https://www.googletagmanager.com/gtag/js?id=G-BHEJTM2PGH"></script><script src="/assets/js/film-library.js" defer></script></head><body>${nav}<main class="library-main">${body}</main>${foot}</body></html>\n`;
  if(transcript){
   if(!/^[a-zA-Z0-9_-]+\.txt$/.test(transcript))throw Error("Invalid transcript path "+transcript);
   const src=`seo-generated-${url.split("/").filter(Boolean).join("-")}.html`;
   files[src]=`---\nlayout: null\npermalink: ${url}\n---\n`+html.replace("<!-- TRANSCRIPT -->",`<section><h2>Full episode transcript</h2><p><a href="/assets/data/transcripts/${transcript}">Read the plain-text transcript</a></p>{% capture episode_transcript %}{% include_relative assets/data/transcripts/${transcript} %}{% endcapture %}<details><summary>Read the full transcript</summary><pre class="transcript">{{ episode_transcript | escape }}</pre></details></section>`);
  }else files[url.slice(1)+"index.html"]=html;
  if(!urls.includes(url))urls.push(url);
 }
 const cover=f=>safeUrl(f.poster)?`<img class="film-poster" src="${esc(safeUrl(f.poster))}" alt="${esc(f.title)} film poster" width="220" height="330" loading="lazy" decoding="async">`:"";
 const description=f=>esc(f.summary||"");
 const share=`<button class="share" type="button" data-share>Share this film</button><span class="share-status" role="status"></span>`;

 const editorialIntro="Alternative movie plots, unlikely genre switches and stories that Hollywood never made. Discover the full reimaginings from No Context Cinema Club.";
 const editorialEntries=()=>mapped.flatMap(g=>g.rewrites.filter(x=>editorials[x.film.id]?.sections?.length && date(x)!==null).map(x=>({g,x,a:editorials[x.film.id]}))).sort((a,b)=>date(b.x)-date(a.x));
 const renderEditorialIndex=(archive)=>{const entries=editorialEntries();const card=({g,x,a},i)=>`<article class="cutting-card${i===0?" cutting-feature":""}"><a class="cutting-poster" href="${esc(routes[x.film.id])}">${cover(x.film)}</a><div><p class="cutting-kicker">${esc(a.genre)} · ${esc(String(x.film.podcastDate||x.film.podcasted_at).slice(0,10))}</p><h2>${link(routes[x.film.id],a.headline)}</h2><p>${esc(a.hook)}</p><a class="cutting-read" href="${esc(routes[x.film.id])}" data-event="editorial_read_click">Read the full story</a></div></article>`;return `<header class="cutting-heading"><h1>The Cutting Room</h1><p>${esc(editorialIntro)}</p></header><section class="cutting-grid" aria-label="Films reimagined">${entries.map(card).join("")||"<p>New stories are on their way.</p>"}</section><details class="cutting-archive"><summary>Browse the complete film archive</summary>${archive}</details>`;};
 const editorialBody=(g,x,a,w,published,transcript,others,related)=>{const f=x.film;const scores=["coherence","entertainment","originality"].filter(k=>typeof f[k]==="number"&&Number.isFinite(f[k]));return `<p class="crumb">${link("/films/","The Cutting Room")} / ${link(g.url,g.name)}</p><header class="cutting-heading"><p class="cutting-kicker">${esc(a.genre)} · Films reimagined</p><h1>${esc(a.headline)}</h1><p class="cutting-byline">Story by ${esc(w)} · From the No Context Cinema Club podcast${published?" · "+esc(String(published).slice(0,10)):""}</p></header><article class="cutting-story"><div class="cutting-story-lead">${cover(f)}<div><p class="cutting-hook">${esc(a.hook)}</p><p>This is an imagined film, not an official remake or sequel. Based on the story told on our podcast.</p><a class="primary-link" href="${esc(old(f))}" data-event="episode_listen_click">Listen to the episode</a></div></div><p class="cutting-spoilers">Full plot follows, including the ending.</p>${a.sections.map(s=>`<section><h2>${esc(s.heading)}</h2>${s.paragraphs.map(p=>`<p>${esc(p)}</p>`).join("")}</section>`).join("")}<section><h2>The imagined cast</h2><ul>${a.cast.map(p=>`<li>${esc(p)}</li>`).join("")}</ul></section><section><h2>How it compares with the original</h2><p>${esc(a.comparison)}</p></section>${scores.length===3?`<section><h2>The verdict</h2><div class="cutting-scores">${scores.map(k=>`<div><strong>${esc(f[k])}/10</strong><span>${esc(k[0].toUpperCase()+k.slice(1))}</span></div>`).join("")}</div></section>`:""}<section class="film-panel cutting-listen"><div><h2>Would you watch it?</h2><p>Hear how the story came together, the clues and the judging host's reaction.</p><a class="primary-link" href="${esc(old(f))}" data-event="episode_listen_click">Listen and rate this rewrite</a></div></section>${share}</article>${transcript?"<!-- TRANSCRIPT -->":""}<section><h2>Compare versions</h2><ul><li>${link(g.url,"Original film and all rewrites")}</li>${others}</ul></section>${related}<p>${link("/films/","Explore more stories in The Cutting Room")}</p>`;};

 for(const g of mapped){
   const other=mapped.filter(x=>x!==g).sort((a,b)=>Math.abs(mapped.indexOf(a)-mapped.indexOf(g))-Math.abs(mapped.indexOf(b)-mapped.indexOf(g))).slice(0,4);
   const related=`<section><h2>More movie rewrites</h2><ul>${other.map(x=>`<li>${link(x.url,x.name+" reimagined")}</li>`).join("")}</ul></section>`;
   const cards=g.rewrites.map(x=>{const w=owner(x);const f=x.film;const u=g.url+slug(w)+"s-version/";routes[f.id]=u;
    return `<article class="film-panel">${cover(f)}<div><h2>${esc(w)}’s version</h2><p>${description(f)}</p><p>${link(u,`Read ${w}’s alternative plot and episode details`)}</p><p>${link(old(f),"Listen to the episode and see scores")}</p></div></article>`;
   }).join("");
   if(g.real)routes[g.real.film.id]=g.url;
   const main=`<p class="crumb">${link("/films/","All films")} / ${esc(g.name)}</p><h1>${esc(g.name)} reimagined</h1><p>${esc(intro)}</p>${g.real?`<section class="film-panel"><div><h2>The original movie</h2><p>${description(g.real.film)}</p></div></section>`:""}<section aria-label="Alternative movie plots">${cards}</section>${share}${related}`;
   write(g.url,`${g.name} Reimagined – Alternative Movie Plots | ${brand}`,`${g.name} reimagined: compare the original film with ${g.rewrites.map(owner).join(" and ")}’s alternative movie plots on our comedy podcast.`,main,imageFor(g.rewrites[0].film));
   for(const x of g.rewrites){
    const f=x.film,w=owner(x),u=routes[f.id],title=`${g.name} Reimagined – ${w}’s Version | ${brand}`;
    const tr=typeof f.transcriptTxt==="string"?f.transcriptTxt.split("/").pop():String(f.transcriptId||f.transcript_id||f.id.replace(/^(rob|kev|bhav|real)-/,""))+".txt";
    const candidate=tr==="term2jd.txt"?"t2.txt":tr;
    const transcript=transcriptNames.includes(candidate)?candidate:null;
    const published=f.podcasted_at||f.podcastDate;
    const schema={"@type":"PodcastEpisode","@id":base+u+"#episode",name:`${g.name} reimagined – ${w}’s version`,description:f.summary,url:base+u,image:imageFor(f),partOfSeries:{"@type":"PodcastSeries","@id":base+"/#podcast",name:brand,url:base+"/"},...(published?{datePublished:published}:{})};
    const others=g.rewrites.filter(y=>y!==x).map(y=>`<li>${link(g.url+slug(owner(y))+"s-version/",owner(y)+"’s version")}</li>`).join("");
    const body=`<p class="crumb">${link("/films/","All films")} / ${link(g.url,g.name)}</p><h1>${esc(g.name)} – ${esc(w)}’s alternative movie plot</h1><article class="film-panel">${cover(f)}<div><h2>The rewrite</h2><p>${description(f)}</p>${published?`<p>Episode date: ${esc(String(published).slice(0,10))}</p>`:""}<p><a class="primary-link" href="${esc(old(f))}" data-event="episode_listen_click">Listen to this episode and see scores</a></p><p>${link("/","Vote on the leaderboard")}</p></div></article>${share}${transcript?"<!-- TRANSCRIPT -->":""}<section><h2>Compare versions</h2><ul><li>${link(g.url,"Original film and all rewrites")}</li>${others}</ul></section>${related}`;
    const editorial=editorials[f.id];
    if(editorial?.sections?.length){
      const articleSchema={"@type":"Article","@id":base+u+"#article",headline:editorial.headline,description:editorial.hook,image:imageFor(f),author:{"@type":"Person",name:w},publisher:{"@type":"Organization",name:brand,url:base+"/"},mainEntityOfPage:base+u,...(published?{datePublished:published}:{})};
      write(u,editorial.headline+" | "+brand,editorial.hook,editorialBody(g,x,editorial,w,published,transcript,others,related),imageFor(f),articleSchema,transcript);
    }else write(u,title,f.summary,body,imageFor(f),schema,transcript);
   }
 }
 const archive=`<ul class="film-index">${mapped.map(g=>`<li>${link(g.url,g.name+" reimagined")} <span>${g.rewrites.map(owner).join(", ")}</span></li>`).join("")}</ul>`;
 write("/films/",`The Cutting Room | Alternative Movie Plots | ${brand}`,editorialIntro,renderEditorialIndex(archive),imageFor(editorialEntries()[0]?.x.film));
 files["assets/data/seo-routes.json"]=JSON.stringify(routes,null,2)+"\n";
 files["sitemap.xml"]='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>"  <url><loc>"+esc(base+u)+"</loc></url>").join("\n")+"\n</urlset>\n";
 return {files,stats:{films:mapped.length,rewrites:Object.keys(routes).length-mapped.filter(g=>g.real).length,transcripts:Object.keys(files).filter(k=>k.startsWith("seo-generated-")).length,sitemap:urls.length}};
};
const {files,stats}=generate(records,transcripts,Date.now(),editorials);
for(const name of fs.readdirSync(root))if(/^seo-generated-.*\.html$/.test(name))fs.unlinkSync(path.join(root,name));
fs.rmSync(path.join(root,"films"),{recursive:true,force:true});
for(const [name,content] of Object.entries(files)){const dest=path.join(root,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,content,"utf8");}
console.log(stats);

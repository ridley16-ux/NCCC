// Rebuild static film pages, searchable transcripts, URL map and sitemap.
const fs=require("fs"),path=require("path");
const root=path.resolve(__dirname,"..");
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),"utf8").replace(/^\uFEFF/,""));
const manifest=read("assets/data/films/manifest.json");
const records=manifest.films.map(entry=>({entry,film:read(entry.path.replace(/^\//,""))}));
const features=read("assets/data/reimagined.json");
const transcripts=fs.readdirSync(path.join(root,"assets/data/transcripts"));
const generate=function generate(records, transcriptNames, now) {
 const crypto=require("crypto");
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
 function write(url,title,description,body,image,schema,transcript,kind="") {
  const canonical=base+url;const graph={"@context":"https://schema.org","@graph":[{"@type":"WebPage","@id":canonical+"#webpage",name:title,url:canonical,description},...(schema?[schema]:[])]};
  const nav=`<header class="library-header"><a href="/"><img src="/assets/img/ui/main-logo.webp" alt="${brand}" width="320"></a><nav aria-label="Primary"><a href="/">Leaderboard</a><a href="/films/"${kind?' aria-current="page"':""}>${kind?"Reimagined":"Films"}</a><a href="/pages/awards.html">Awards</a><a href="/pages/listen.html">Listen</a><a href="/pages/contact.html">Contact</a></nav></header>`;
  const foot=`<footer class="library-footer"><a href="/">Leaderboard</a> · <a href="/films/">All films</a> · <a href="/pages/awards.html">Film Awards</a> · <a href="/pages/listen.html">Listen</a><p>Many films were harmed in the making of this podcast.</p></footer>`;
  const html=`<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(short(description))}"><link rel="canonical" href="${esc(canonical)}"><meta property="og:type" content="${kind==="story"?"article":"website"}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(short(description))}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(image||imageFor(null))}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(short(description))}"><meta name="twitter:image" content="${esc(image||imageFor(null))}"><link rel="icon" href="/assets/img/icons/favicon-32x32.png"><link rel="stylesheet" href="/assets/css/site.css"><link rel="stylesheet" href="/assets/css/film-library.css${kind?"?v=20261215-reimagined":""}"><script type="application/ld+json">${JSON.stringify(graph).replace(/</g,"\\u003c")}</script><script async src="https://www.googletagmanager.com/gtag/js?id=G-BHEJTM2PGH"></script><script src="/assets/js/film-library.js" defer></script></head><body>${nav}<main class="library-main${kind?" reimagined-"+kind:""}">${body}</main>${foot}</body></html>\n`;
  if(transcript){
   if(!/^[a-zA-Z0-9_-]+\.txt$/.test(transcript))throw Error("Invalid transcript path "+transcript);
   const src=`seo-generated-${url.split("/").filter(Boolean).join("-")}.html`;
   files[src]=`---\nlayout: null\npermalink: ${url}\n---\n`+html.replace("<!-- TRANSCRIPT -->",`<section><h2>${kind==="story"?"Episode transcript":"Full episode transcript"}</h2><p><a href="/assets/data/transcripts/${transcript}">Read the plain-text transcript</a></p>{% capture episode_transcript %}{% include_relative assets/data/transcripts/${transcript} %}{% endcapture %}<details><summary>Read the full transcript</summary><pre class="transcript">{{ episode_transcript | escape }}</pre></details></section>`);
  }else files[url.slice(1)+"index.html"]=html;
  if(!urls.includes(url))urls.push(url);
 }
 const cover=f=>safeUrl(f.poster)?`<img class="film-poster" src="${esc(safeUrl(f.poster))}" alt="${esc(f.title)} film poster" width="220" height="330" loading="lazy" decoding="async">`:"";
 const description=f=>esc(f.summary||"");
 const share=`<button class="share" type="button" data-share>Share this film</button><span class="share-status" role="status"></span>`;
 const featureCards=[];
 // Use the club's own rewrite artwork, not unlicensed film-still hotlinks.
 const visual=(f,klass="",lazy=true)=>safeUrl(f.poster)?`<img class="story-art ${klass}" src="${esc(safeUrl(f.poster))}" alt="${esc(f.title)} reimagined artwork" ${lazy?'loading="lazy"':'fetchpriority="high"'} decoding="async">`:"";
 const storyMinutes=e=>Math.max(1,Math.ceil(e.sections.flatMap(x=>x.paragraphs).join(" ").split(/\s+/).length/200));
 const actorPhoto=(actor)=>{
  if(!actor.file||!actor.credit||!/^by(?:-sa)?\/[234]\.0$/.test(actor.license||""))return "";
  const file=actor.file.replace(/ /g,"_"), encoded=encodeURIComponent(file);
  const href="https://commons.wikimedia.org/wiki/File:"+encoded;
  const hash=crypto.createHash("md5").update(file).digest("hex");
  const original="https://upload.wikimedia.org/wikipedia/commons/"+hash[0]+"/"+hash.slice(0,2)+"/"+encoded;
  const photo=actor.file==="Simon Pegg 01.jpg"?original:"https://upload.wikimedia.org/wikipedia/commons/thumb/"+hash[0]+"/"+hash.slice(0,2)+"/"+encoded+"/330px-"+encoded;
  const license="https://creativecommons.org/licenses/"+actor.license+"/";
  return `<img class="cast-photo" src="${esc(photo)}" alt="${esc(actor.name)}" width="330" height="250" loading="lazy" decoding="async" referrerpolicy="no-referrer"><small class="cast-credit"><a href="${esc(href)}">${esc(actor.credit)}</a> · <a href="${esc(license)}">CC ${esc(actor.license.toUpperCase().replace("/"," "))}</a> · display crop</small>`;
 };
 function storyBody(f,w,g,e,transcript,related) {
   const actors=e.cast.map(a=>{const photo=actorPhoto(a);return `<figure class="cast-person">${photo}<figcaption><strong>${esc(a.name)}</strong><span>${esc(a.role||"")}</span></figcaption></figure>`;}).join("");
   const ratings=[["coherence","Coherence"],["entertainment","Entertainment"],["originality","Originality"]].map(([key,label])=>`<div class="verdict-score"><strong>${Number.isFinite(f[key])?esc(f[key])+"/10":"—"}</strong><span>${label}</span></div>`).join("");
   const full=e.sections.map(section=>`<div class="plot-section"><h3>${esc(section.heading)}</h3>${section.paragraphs.map(p=>`<p>${esc(p)}</p>`).join("")}</div>`).join("");
   return `<a class="story-back" href="/films/">← Films Reimagined</a><article class="story-feature"><header class="story-heading"><p class="story-kicker">${esc(e.genre)}</p><h1>${esc(e.headline)}</h1><p class="story-byline">Written by ${esc(w)} · No Context Cinema Club</p></header>${visual(f,"story-hero",false)}<h2 class="story-hook">${esc(e.hook)}</h2><div class="story-synopsis">${(e.intro||[f.summary]).map(p=>`<p>${esc(p)}</p>`).join("")}</div>${actors?`<section class="story-divider"><h2>Meet the cast</h2><p class="cast-note">Our imagined casting</p><div class="cast-grid">${actors}</div></section>`:""}<section class="story-divider"><details class="story-full"><summary><span><strong>Read the full story</strong><span class="story-description">The complete alternative plot · spoilers ahead</span></span><span class="story-chevron" aria-hidden="true">+</span></summary><div class="story-plot">${full}</div></details></section><section class="story-divider"><h2>The verdict</h2><div class="verdict-grid">${ratings}</div><a class="story-listen" href="${esc(old(f))}" data-event="episode_listen_click">▷ &nbsp; Listen to the full rewrite</a></section><div class="story-actions">${share}<a href="${esc(g.url)}">Compare with the original</a></div></article>${transcript?"<!-- TRANSCRIPT -->":""}<div class="story-related">${related}</div>`;
 }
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
    const e=features[f.id];
    if(e){
      featureCards.push({f,w,e,u,published:date(x)||0});
      const article={"@type":"Article","@id":base+u+"#story",headline:e.headline,description:e.hook,image:imageFor(f),url:base+u,author:{"@type":"Person",name:w},publisher:{"@type":"Organization",name:brand},...(published?{datePublished:published}:{}),about:{"@type":"Movie",name:g.name}};
      write(u,e.headline+" | "+brand,e.hook,storyBody(f,w,g,e,transcript,related),imageFor(f),article,transcript,"story");
    } else write(u,title,f.summary,body,imageFor(f),schema,transcript);
   }
 }
 featureCards.sort((a,b)=>b.published-a.published);
 const feedCard=(x,i)=>`<article class="feed-card ${i===0?"feed-lead":""}"><a class="feed-link" href="${esc(x.u)}">${visual(x.f,"feed-art",i!==0)}<div class="feed-copy"><p class="story-kicker">${esc(x.e.genre)}</p><h2>${esc(x.e.headline)}</h2><p class="feed-summary">${esc(x.e.hook)}</p><p class="feed-time">${storyMinutes(x.e)} min read</p></div></a></article>`;
 const archive=`<details class="story-archive"><summary>Explore the full film library</summary><ul class="film-index">${mapped.map(g=>`<li>${link(g.url,g.name+" reimagined")} <span>${g.rewrites.map(owner).join(", ")}</span></li>`).join("")}</ul></details>`;
 const catalogue=`<header class="feed-heading"><h1>Films Reimagined</h1><p>Familiar titles. Completely different stories. Explore our alternative takes on cinema.</p></header><div class="story-feed">${featureCards.map(feedCard).join("")}</div>${archive}`;
 write("/films/",`Films Reimagined – Alternative Movie Plots | ${brand}`,"Familiar titles. Completely different stories. Explore alternative film plots, imagined casts and reviews from No Context Cinema Club.",catalogue,imageFor(featureCards[0]?.f),{"@type":"CollectionPage",name:"Films Reimagined",mainEntity:{"@type":"ItemList",itemListElement:featureCards.map((x,i)=>({"@type":"ListItem",position:i+1,url:base+x.u,name:x.e.headline}))}},null,"feed");
 files["assets/data/seo-routes.json"]=JSON.stringify(routes,null,2)+"\n";
 files["sitemap.xml"]='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>"  <url><loc>"+esc(base+u)+"</loc></url>").join("\n")+"\n</urlset>\n";
 return {files,stats:{films:mapped.length,rewrites:Object.keys(routes).length-mapped.filter(g=>g.real).length,transcripts:Object.keys(files).filter(k=>k.startsWith("seo-generated-")).length,sitemap:urls.length}};
};
const {files,stats}=generate(records,transcripts,Date.now());
for(const name of fs.readdirSync(root))if(/^seo-generated-.*\.html$/.test(name))fs.unlinkSync(path.join(root,name));
fs.rmSync(path.join(root,"films"),{recursive:true,force:true});
for(const [name,content] of Object.entries(files)){const dest=path.join(root,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,content,"utf8");}
console.log(stats);

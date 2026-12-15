window.dataLayer=window.dataLayer||[];function gtag(){window.dataLayer.push(arguments)}gtag("js",new Date());gtag("config","G-BHEJTM2PGH");document.addEventListener("click",async e=>{const link=e.target.closest("a[data-event]");if(link)gtag("event",link.dataset.event,{link_url:link.href});const b=e.target.closest("[data-share]");if(!b)return;const s=document.querySelector(".share-status");try{if(navigator.share){await navigator.share({title:document.title,url:location.href});}else{await navigator.clipboard.writeText(location.href);if(s)s.textContent=" Link copied";}gtag("event","share",{method:navigator.share?"native":"copy",content_type:"film",item_id:location.pathname});}catch(err){if(err.name!=="AbortError"&&s)s.textContent=" Copy the address from your browser to share.";}});
// Keep cast names readable if an external photo is unavailable.
document.addEventListener("error",event=>{
  if(event.target instanceof HTMLImageElement && event.target.classList.contains("cast-photo")){
    event.target.hidden=true;
    event.target.closest(".cast-person")?.querySelector(".cast-credit")?.setAttribute("hidden","");
  }
},true);

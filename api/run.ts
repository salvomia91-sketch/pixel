import type { VercelRequest, VercelResponse } from "@vercel/node";

const GA_SSPD_DOMAINS: string[] = []; // es. ['ssg.tuodominio.it'] se usi GA4 server-side

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const target = String(req.query.u || "");
    if (!/^https?:\/\//i.test(target)) {
      res.status(400).send("Missing or bad ?u=");
      return;
    }

    // Header “innocui” da inoltrare
    const hopHeaders = ["accept", "accept-language", "user-agent", "referer"];
    const fwd: Record<string,string> = {};
    hopHeaders.forEach(h => { const v = req.headers[h]; if (typeof v === "string") fwd[h] = v; });

    const r = await fetch(target, { headers: fwd });
    const ct = (r.headers.get("content-type") || "").toLowerCase();

    if (!ct.includes("text/html")) {
      // Asset/JSON: passa-through
      res.status(r.status);
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.send(Buffer.from(await r.arrayBuffer()));
      return;
    }

    const html = await r.text();
    const headClose = html.indexOf("</head>");
    const bodyClose = html.lastIndexOf("</body>");
    const baseHref = new URL(target).origin + "/";

    const overlayScript = getOverlayScript("/api/run", baseHref, GA_SSPD_DOMAINS);

    let out = html;
    if (headClose !== -1) {
      out = out.slice(0, headClose) + `<base href="${baseHref}">` + out.slice(headClose);
    }
    if (bodyClose !== -1) {
      out = out.slice(0, bodyClose) + overlayScript + out.slice(bodyClose);
    } else {
      out += overlayScript;
    }

    res.setHeader("content-type", "text/html; charset=utf-8");
    res.status(200).send(out);
  } catch (e:any) {
    res.status(500).send("Proxy error: " + (e?.message || e));
  }
}

function getOverlayScript(proxyPrefix: string, targetOrigin: string, gaSspd: string[]) {
  const GA_SSPD_JSON = JSON.stringify(gaSspd);
  return `
<script>(function(){
  const PROXY="${proxyPrefix}";
  const TARGET_ORIGIN="${targetOrigin}";
  const GA_SSPD=${GA_SSPD_JSON};
  const ST = (window.__peo = window.__peo || { logs:[], paused:false, lastUrl:null });
  const now=()=>new Date(), ts=(d=now())=>d.toISOString();
  const short=(s,n=96)=> s && s.length>n ? s.slice(0,n)+'…' : (s||'');
  const mask=(v)=>{ try{ if(typeof v==='string'){ if(/.+@.+\\..+/.test(v)) return v.replace(/[^@]+@/,'[email]@'); if(/\\+?\\d[\\d\\s().-]{6,}/.test(v)) return v.replace(/\\d/g,'•'); } }catch{} return v; };
  const compact=(obj)=>{ try{ if(!obj||typeof obj!=='object') return obj; const out={}; Object.keys(obj).slice(0,10).forEach(k=>{const val=obj[k]; if(val!=null && typeof val!=='function'){ out[k]= typeof val==='object' ? '[object]' : String(mask(val)).slice(0,120); }}); return out; }catch{ return {}; } };

  // UI
  function ensureUI(){
    if(document.getElementById('peo')) return;
    const css = document.createElement('style');
    css.textContent = '#peo{position:fixed;z-index:2147483647;top:12px;right:12px;background:#0b0b0c;color:#fff;padding:12px 14px;border-radius:14px;font:12px/1.45 system-ui,Arial;max-width:520px;min-width:340px;box-shadow:0 8px 24px rgba(0,0,0,.35)}#peo .row{display:flex;align-items:center;gap:8px}#peo .btn{background:#1a1a1d;color:#fff;border:0;border-radius:8px;padding:2px 6px;cursor:pointer}#peo-body{margin-top:8px;max-height:260px;overflow:auto;background:#111;padding:8px;border-radius:10px;line-height:1.35}';
    document.head.appendChild(css);
    const box = document.createElement('div'); box.id='peo';
    box.innerHTML = '<div class="row"><b style="font-size:13px">Pixel Event Overlay</b><span id="peo-page" style="opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px"></span><span style="flex:1"></span><button id="peo-min" class="btn">—</button><button id="peo-pause" class="btn">⏸</button><button id="peo-exp" class="btn">⤓</button><button id="peo-clr" class="btn">✕</button></div><div id="peo-body"></div>';
    document.documentElement.appendChild(box);
    document.getElementById('peo-min').onclick = ()=>{ const b=document.getElementById('peo-body'); if(b.style.display==='none'){ b.style.display=''; box.style.opacity='1'; } else { b.style.display='none'; box.style.opacity='.75'; }};
    document.getElementById('peo-pause').onclick = ()=>{ ST.paused=!ST.paused; document.getElementById('peo-pause').textContent = ST.paused ? '▶' : '⏸'; };
    document.getElementById('peo-exp').onclick = ()=>{ try{ const rows=[["time","type","platform","event","url","params"], ...ST.logs.map(r=>[r.time,r.type||"",r.platform||"",r.event||"",r.url||"", r.params?JSON.stringify(r.params):""])]; const csv=rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\\n'); const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download='pixel_events.csv'; a.click(); URL.revokeObjectURL(a.href);}catch(e){console.error(e)} };
    document.getElementById('peo-clr').onclick = ()=>{ ST.logs=[]; try{ localStorage.setItem('__peo_log','[]'); }catch{} render(); };
  }
  function render(){
    ensureUI();
    const body = document.getElementById('peo-body');
    document.getElementById('peo-page').textContent = ' ' + short(location.href, 40);
    body.innerHTML='';
    ST.logs.slice(-500).forEach(r=>{
      const d=document.createElement('div');
      d.textContent = '['+r.time+'] ' + (r.type==='PAGE'?'PAGE':r.platform) + (r.event?(' → '+r.event):'') + (r.url?(' — '+short(r.url,120)):'') + (r.params?(' '+JSON.stringify(r.params)):'');
      body.appendChild(d);
    });
    body.scrollTop = body.scrollHeight;
  }
  function pushLog(rec){ if(ST.paused) return; ST.logs.push(rec); if(ST.logs.length>500) ST.logs=ST.logs.slice(-500); try{ localStorage.setItem('__peo_log', JSON.stringify(ST.logs)); }catch{} render(); }
  (function load(){ try{ const x=JSON.parse(localStorage.getItem('__peo_log')||'[]'); if(Array.isArray(x)) ST.logs=x; }catch{} })();

  // Log pagina
  function logPage(why){ const href=location.href; if(ST.lastUrl===href && why!=='manual') return; ST.lastUrl=href; pushLog({ time:ts(), type:'PAGE', url:href, platform:'', event:why||'load' }); }
  logPage('load');

  // Hook pixel
  function hookMeta(){ try{ if(window.fbq && !window.fbq.__peoWrapped){ const o=window.fbq; window.fbq=function(){ try{ const a=[].slice.call(arguments); if(a[0]==='track'){ pushLog({time:ts(),type:'EVENT',platform:'META',event:String(a[1]||'track'),url:location.href,params:compact(a[2]||{})}); } }catch{} return o.apply(this,arguments); }; window.fbq.__peoWrapped=true; } }catch{} }
  function hookGA(){ try{ if(window.gtag && !window.gtag.__peoWrapped){ const o=window.gtag; window.gtag=function(){ try{ const a=[].slice.call(arguments); if(a[0]==='event'){ pushLog({time:ts(),type:'EVENT',platform:'GA4',event:String(a[1]||'event'),url:location.href,params:compact(a[2]||{})}); } }catch{} return o.apply(this,arguments); }; window.gtag.__peoWrapped=true; } }catch{} try{ if(Array.isArray(window.dataLayer) && !window.dataLayer.__peoWrapped){ const p=window.dataLayer.push; window.dataLayer.push=function(obj){ try{ if(obj && obj.event && !/^gtm\\./.test(obj.event)){ pushLog({ time:ts(), type:'EVENT', platform:'GA4', event:String(obj.event), url:location.href, params:compact(obj)}); } }catch{} return p.apply(this,arguments); }; window.dataLayer.__peoWrapped=true; } }catch{} }
  function hookLinkedIn(){ try{ if(window.lintrk && !window.lintrk.__peoWrapped){ const o=window.lintrk; window.lintrk=function(){ try{ const a=[].slice.call(arguments); if(a[0]==='track'){ const id=(a[1]&&a[1].conversion_id)||''; pushLog({ time:ts(), type:'EVENT', platform:'LINKEDIN', event:id?('conversion:'+id):'conversion', url:location.href, params:compact(a[1]||{})}); } }catch{} return o.apply(this,arguments); }; window.lintrk.__peoWrapped=true; } }catch{} }
  function hookTikTok(){ try{ const tt=window.ttq && (window.ttq.track ? window.ttq : window.ttq.instance||null); if(tt && tt.track && !tt.track.__peoWrapped){ const o=tt.track; tt.track=function(ev,params){ try{ pushLog({ time:ts(), type:'EVENT', platform:'TIKTOK', event:String(ev||'track'), url:location.href, params:compact(params||{})}); }catch{} return o.apply(this,arguments); }; tt.track.__peoWrapped=true; } }catch{} }
  function tryHooks(){ hookMeta(); hookGA(); hookLinkedIn(); hookTikTok(); }
  tryHooks(); new MutationObserver(tryHooks).observe(document.documentElement,{childList:true,subtree:true});

  // Sniff rete (backup)
  function watchURL(u){ try{
    if(!u) return;
    if(/facebook\\.com\\/tr\\?/.test(u)){ const ev=decodeURIComponent((u.match(/[?&]ev=([^&]+)/)||[])[1]||''); pushLog({time:ts(),type:'EVENT',platform:'META',event:ev||'collect',url:u}); }
    const gaHit=/google-analytics\\.com\\/g\\/collect/.test(u) || GA_SSPD.some(d=>d && u.indexOf(d)!==-1);
    if(gaHit){ const en=decodeURIComponent((u.match(/[?&](en|ea)=([^&]+)/)||[])[2]||''); pushLog({time:ts(),type:'EVENT',platform:'GA4',event:en||'event',url:u}); }
    if(/px\\.ads\\.linkedin\\.com\\/collect/.test(u)){ const ln=decodeURIComponent((u.match(/[?&]eventName=([^&]+)/)||[])[1]||''); pushLog({time:ts(),type:'EVENT',platform:'LINKEDIN',event:ln||'collect',url:u}); }
    if(/analytics\\.tiktok\\.com\\/api\\/v2\\/pixel\\/collect/.test(u)){ const te=decodeURIComponent((u.match(/[?&]event=([^&]+)/)||[])[1]||''); pushLog({time:ts(),type:'EVENT',platform:'TIKTOK',event:te||'collect',url:u}); }
  }catch{}}
  (function hookNet(){
    try{ const of=window.fetch; window.fetch=function(){ const r=of.apply(this,arguments); try{ const U=arguments[0]; watchURL(typeof U==='string'?U:(U&&U.url)||''); }catch{} return r; }; }catch{}
    try{ const ox=XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open=function(m,u){ try{ watchURL(u||''); }catch{} return ox.apply(this,arguments); }; }catch{}
    try{ const po=new PerformanceObserver(l=>l.getEntries().forEach(e=>watchURL(e.name||''))); po.observe({entryTypes:['resource']}); }catch{}
  })();

  // Persistenza tra pagine: intercetta click su link interni
  function abs(h){ try{ return new URL(h, document.baseURI).href; } catch{ return h; } }
  document.addEventListener('click', function(e){
    const a = (e.target.closest && e.target.closest('a[href]')) || null;
    if(!a) return;
    const href = abs(a.getAttribute('href')||'');
    if(!href) return;
    const u = new URL(href, location.href);
    if(u.origin === TARGET_ORIGIN.replace(/\\/$/,'') ){
      e.preventDefault();
      location.href = PROXY + '?u=' + encodeURIComponent(u.href);
    }
  }, true);

  // SPA hooks
  (function hookHistory(){
    const hp=history.pushState; history.pushState=function(){ const r=hp.apply(this,arguments); setTimeout(()=>logPage('pushState'),0); return r; };
    const hr=history.replaceState; history.replaceState=function(){ const r=hr.apply(this,arguments); setTimeout(()=>logPage('replaceState'),0); return r; };
    window.addEventListener('popstate', ()=>logPage('popstate'));
  })();

  if(document.readyState==='loading'){ document.addEventListener('DOMContentLoaded', render, {once:true}); } else { render(); }
})();</script>`;
}

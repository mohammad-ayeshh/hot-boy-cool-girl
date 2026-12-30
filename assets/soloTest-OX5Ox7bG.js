import{f as e,i as t,l as n,r}from"./device-Dgj_z6m3.js";import{O as i,S as a,T as o,i as s,l as c,m as l,n as u,t as d,v as f,x as p,y as m}from"./stage-D1IQx7Dl.js";import{A as h,et as g}from"./hair-CpFFZC81.js";import{a as _,h as v,i as y}from"./unlock--h-vGvVs.js";var b={fire:`🔥 Hot Boy`,water:`💧 Cool Girl`},x={snake:`🐍`,monkey:`🐒`,jaguar:`🐆`,frog:`🐸`,bird:`🐦`,fish:`🐟`,bat:`🦇`,turtle:`🐢`},S=`hbcg.soloChecked.v2`,C=`hbcg.soloChecked.v1`,w=`hbcg.tester.v1`,T=e=>document.getElementById(e);function E(){try{let e=localStorage.getItem(S);return e?new Set(JSON.parse(e)):new Set(JSON.parse(localStorage.getItem(C)??`[]`).map(f))}catch{return new Set}}function D(e){try{localStorage.setItem(S,JSON.stringify([...e]))}catch{}}async function O(){try{localStorage.setItem(w,`1`)}catch{}let f=c(),S=await u(),C=e=>e.rows!==null&&y(e.id,_()),O=m.filter(C),k=o(new URLSearchParams(location.search).get(`solo`)??``),A=k&&C(k)?k:O[0],j=new Map,M=e=>{if(e.teamCode)return j.has(e.teamCode)||j.set(e.teamCode,l()),j.get(e.teamCode)},N=E(),P=!0,F=0,I=!1,L=new d(S,f,i(A,M(A)),{sandbox:!1,hooks:{localDeath:()=>{F||=(g.duck(),window.setTimeout(()=>{F=0,L.restart()},1300))}}});L.setLocal({fire:!0,water:!0});let R=T(`ui`);R.innerHTML=`
    <div class="lab-hud solo-hud">
      <button id="solo-levels" class="hud-btn" title="All levels (L)">☰</button>
      <button id="solo-prev" class="hud-btn" title="Previous level (P)">◀</button>
      <span id="solo-name" class="hud-btn solo-name"></span>
      <button id="solo-next" class="hud-btn" title="Next level (N)">▶</button>
      <button id="solo-swap" class="hud-btn" title="Swap character (Q / Tab)"></button>
      <button id="solo-eyes" class="hud-btn" title="Whose eyes (E)"></button>
      <button id="solo-reset" class="hud-btn" title="Restart (R)">↺</button>
    </div>
    <div class="overlay hidden" id="solo-menu"><div class="panel wide solo-panel" id="solo-menu-body"></div></div>
    <div class="overlay hidden" id="solo-done"><div class="panel" id="solo-done-body"></div></div>
    <div class="overlay" id="solo-start">
      <div class="panel">
        <h1><span class="hot">Hot Boy</span> &amp; <span class="cool">Cool Girl</span></h1>
        <h2>Solo test</h2>
        <p>Play every level alone: you control one character at a time and <b>swap</b> to the other. A death restarts the level, and the level is won when both stand in their doors.</p>
        <p>Nothing here counts as real progress or stars.</p>
        <button class="primary" id="solo-go">Tap to start</button>
        <p class="small">PC: arrows / A D walk · Space / W jump · Q swap · R restart · N / P next / previous · L all levels · E whose eyes</p>
      </div>
    </div>
    <div class="rotate-msg"><div>📱↻<br/>Turn your phone sideways</div></div>`;let z=T(`solo-swap`),B=T(`solo-eyes`);function V(){let e=L.controlled??`water`;z.textContent=b[e],z.classList.toggle(`hot`,e===`fire`),z.classList.toggle(`cool`,e===`water`);let t=!!A.seen||!!A.mechs?.some(e=>e.seen);B.classList.toggle(`hidden`,!t),B.textContent=P?`👁 ${e===`fire`?`🔥`:`💧`} eyes`:`👁 all`,L.setViewer(P&&t?e:null),T(`solo-name`).textContent=`${N.has(A.id)?`✓ `:``}${A.id} ${A.name}`}function H(e){A=e,I=!1,clearTimeout(F),F=0,L.setViewer(null),L.setLevel(i(e,M(e))),L.setTips(s[e.id]??[]),g.setMode(`level`),T(`solo-done`).classList.add(`hidden`),T(`solo-menu`).classList.add(`hidden`),V(),history.replaceState(null,``,`?solo=${e.id}`)}let U=e=>{let t=O.indexOf(A)+e;t>=0&&t<O.length&&H(O[t])},W=()=>{L.controlled=L.controlled===`fire`?`water`:`fire`,L.controls.reset(),L.showMarker(),V()},G=()=>{clearTimeout(F),F=0,I=!1,T(`solo-done`).classList.add(`hidden`),L.restart()};function K(){let e=T(`solo-menu-body`),t=e=>{let t=j.get(e);return t?`<p class="small">This visit's code: ${t.map(e=>x[e]).join(` `)}</p>`:``};e.innerHTML=`
      <div class="map-head"><span></span><h2>🧪 All levels</h2><button id="solo-close">✕</button></div>
      <p class="small">✓ = you've finished it here. ${N.size} of ${O.length} done.</p>
      ${p.map(e=>`
        <div class="map-chapter">Chapter ${e.n} · ${e.name}</div>
        ${e.levels[0]?.teamCode?t(e.n):``}
        <div class="solo-row">${e.levels.map(e=>`<button class="solo-lvl ${e===A?`on`:``} ${N.has(e.id)?`done`:``}" data-id="${e.id}" ${C(e)?``:`disabled`} title="${e.name}">
          <b>${N.has(e.id)?`✓ `:``}${e.id}</b><small>${e.name}</small></button>`).join(``)}</div>`).join(``)}
      <div class="row"><button id="solo-clear">Clear the ✓ marks</button><a class="small" href="./">Main menu</a></div>`,T(`solo-menu`).classList.remove(`hidden`),T(`solo-close`).addEventListener(`click`,()=>T(`solo-menu`).classList.add(`hidden`)),T(`solo-clear`).addEventListener(`click`,()=>{N.clear(),D(N),K(),V()});for(let t of e.querySelectorAll(`.solo-lvl`))t.addEventListener(`click`,()=>{let e=o(t.dataset.id);e&&H(e)})}function q(){I=!0;let e=A.id===a;L.celebrate(e);let t=L.gemCount(),n=Math.round(L.levelTime*10)/10,r=v(t.got===t.total,n,A.targetTime);N.add(A.id),D(N),V(),setTimeout(()=>{if(!I)return;g.jingle(r);let e=O[O.indexOf(A)+1];T(`solo-done-body`).innerHTML=`
        <h2>✓ ${A.id} ${A.name}</h2>
        <div class="stars">${[0,1,2].map(e=>`<span class="star ${e<r?`on`:``}">★</span>`).join(``)}</div>
        <p>⏱ ${n.toFixed(1)} s (3 stars under ${A.targetTime} s) · 💎 ${t.got}/${t.total}</p>
        <div class="row">
          <button id="solo-again">↺ Again</button>
          ${e?`<button class="primary" id="solo-nextlvl">Next: ${e.id} ▶</button>`:`<button class="primary" id="solo-all">All levels</button>`}
        </div>`,T(`solo-done`).classList.remove(`hidden`),T(`solo-again`).addEventListener(`click`,G),e?T(`solo-nextlvl`).addEventListener(`click`,()=>H(e)):T(`solo-all`).addEventListener(`click`,K)},1400)}z.addEventListener(`click`,W),B.addEventListener(`click`,()=>{P=!P,V()}),T(`solo-reset`).addEventListener(`click`,G),T(`solo-prev`).addEventListener(`click`,()=>U(-1)),T(`solo-next`).addEventListener(`click`,()=>U(1)),T(`solo-levels`).addEventListener(`click`,K),T(`solo-go`).addEventListener(`click`,()=>{e(),h(f.sound,f.volume),g.start(),g.configure(f.music,f.musicVolume),g.setMode(`level`),T(`solo-start`).classList.add(`hidden`),r()&&!n()&&matchMedia(`(pointer: coarse)`).matches&&t().catch(()=>{})}),window.addEventListener(`keydown`,e=>{e.target instanceof HTMLInputElement||(e.code===`KeyQ`||e.code===`Tab`?(e.preventDefault(),W()):e.code===`KeyR`?G():e.code===`KeyN`?U(1):e.code===`KeyP`?U(-1):e.code===`KeyL`?K():e.code===`KeyE`?B.click():e.code===`Escape`&&T(`solo-menu`).classList.add(`hidden`))}),R.addEventListener(`pointerdown`,()=>L.controls.reset()),setInterval(()=>g.setMovement(L.movement(`fire`),L.movement(`water`)),100),setInterval(()=>{!I&&!F&&L.atDoor(`fire`)&&L.atDoor(`water`)&&q()},100),L.controlled=`fire`,W(),H(A)}export{O as startSoloTest};
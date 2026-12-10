/* Nightreign Merchant Compass — static, local filtering and reference UI. */
(() => {
  'use strict';
  const app=document.getElementById('app'), C=window.MerchantCompassCore, catalogue=window.MERCHANT_CATALOGUE;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  const rawMode=(()=>{try{return localStorage.getItem('merchant-mode');}catch{return null;}})();
  let mode=rawMode==='normal'||rawMode==='"normal"'?'normal':'don';
  let count=Math.max(2,Math.min(12,Number(read('merchant-count',5))||5));
  let preferences,sets,allPriorityOptions=[];
  let merchant='normal',observations=new Map(),expanded=false,search='',showAll=false,browseLimit=40;
  let view='finder',detailId=null,detailTab='all',settingsOpen=false,priorY=0;
  let prioritySearch='',priorityLimit=12,pairOpen=false,pairWeapon='',pairEffect='';
  let holdTimer=null,pointerStart=null,suppressClick=false;
  const priorities=()=>C.targets(preferences);
  const merchantLabel=m=>({normal:'Normal',township:'Township',golden:'Golden (Great Hollow)',legendary:'Legendary (Great Hollow)',super:'Township / Golden (Great Hollow)',legend:'Legendary (Great Hollow)'}[m]);
  const locationLabel=m=>({normal:'Normal',super:'Upgraded',legend:'Legendary'}[m]);
  const savePreferences=()=>{write('merchant-priorities-v2',preferences);write('merchant-priorities',{...preferences.tiers,marais:preferences.marais?5:0});};
  const currentSets=()=>C.remaining(sets,observations);
  const activeOptions=()=>C.entries(currentSets(),merchant);

  function observationButton(entry) {
    const status=observations.get(entry.key)||'',symbol=status==='yes'?'✓':status==='no'?'✕':'○';
    return `<button class="mark ${status}" data-obs="${esc(entry.key)}" title="Tap: present · Hold: absent · Tap again: clear"><span class="itemName">${esc(entry.name)}${entry.kind==='passive'?'<span class="subtle"> · passive</span>':entry.kind==='pair'?'<span class="subtle"> · weapon + passive</span>':''}</span><span class="sym">${symbol}</span></button>`;
  }

  function rewardChip(reward,total,guaranteed) {
    const where=reward.locations.map(x=>locationLabel(x.merchant)+' '+x.count).join(' · ');
    return `<span class="tag ${guaranteed?'present':'possible'}">${esc(reward.name)} · ${guaranteed?'guaranteed':reward.count+'/'+total+' possible'}<small class="rewardLocation">${esc(where)}</small></span>`;
  }

  function summary(matching) {
    const result=C.outlook(matching,priorities(),preferences.marais);
    if(result.status==='conflict')return `<div class="valueBox negative"><div class="statusLine">No matching sets</div><div class="sub">The observations conflict. Tap a marked check to clear it, or remove one from Observations.</div></div>`;
    const title=result.status==='empty'?'No priority items found':result.status==='confirmed'?'Priority items confirmed':`${result.guaranteed.length} guaranteed · ${result.possible.length} possible`;
    const rewards=[...result.guaranteed.map(t=>rewardChip(t,matching.length,true)),...result.possible.map(t=>rewardChip(t,matching.length,false))].join('');
    const marais=result.maraisCount===null?'':`<div class="maraisGoal"><strong>Marais · ${result.maraisCount===0?'not in remaining sets':result.maraisCount===matching.length?'guaranteed':result.maraisCount+'/'+matching.length+' possible'}</strong><span>Great Hollow Legendary · day 2 · 98,000 runes</span></div>`;
    return `<div class="valueBox ${result.status==='empty'?'negative':''}"><div class="statusLine">${title}</div><div class="sub">${matching.length} of 21 sets remaining${matching.length===1?' · Set '+matching[0].id:''}</div>${rewards?`<div class="results">${rewards}</div>`:''}${result.combos?`<div class="results"><span class="tag special">Fist + Successive · ${result.combos===matching.length?'guaranteed':result.combos+'/'+matching.length+' possible'}</span></div>`:''}${result.status==='confirmed'?'<div class="sub confirmation">Further identification is optional.</div>':''}</div>${marais}`;
  }

  function setSummary(set) {
    const found=priorities().filter(t=>C.hits(set,t).length).sort((a,b)=>b.tier-a.tier||a.name.localeCompare(b.name));
    if(!found.length)return 'No tracked priorities · '+C.landmarks(set,sets).join(' · ');
    const labels=found.slice(0,2).map(target=>`${target.name} (${[...new Set(C.hits(set,target).map(h=>locationLabel(h.merchant)))].join('/')})`);
    return labels.join(' · ')+(found.length>2?' · +'+(found.length-2)+' priorities':'');
  }

  function matchingRows(matching) {
    return C.rankSets(matching,priorities()).map(set=>{
      const marais=preferences.marais&&C.stock(set,'legend').some(item=>C.norm(item.name)==='marais executioner s sword');
      const combo=C.comboInfo(set);
      return `<button class="setrow" data-set="${set.id}"><span class="setContent"><span class="setTitle"><b>Set ${set.id}</b>${marais?'<span class="pill special">Marais</span>':''}${combo&&priorities().some(t=>t.id==='fists')&&priorities().some(t=>t.id==='successive')?`<span class="pill">Fist + Successive · ${esc(combo)}</span>`:''}</span><span class="summary">${esc(setSummary(set))}</span></span><span class="right">›</span></button>`;
    }).join('') || '<div class="empty">No matching sets. Clear an observation above to recover.</div>';
  }

  function selectedHere() {
    return [...observations].filter(([key])=>key.split('|')[0]===merchant).map(([key])=>({key,kind:key.split('|')[1],name:C.describeObservation(key,sets)}));
  }

  function checksHTML() {
    const matching=currentSets(),selected=selectedHere();
    const full=search.trim()||showAll;
    let candidates=full?activeOptions().filter(entry=>C.norm(entry.name).includes(C.norm(search))&&!observations.has(entry.key)):C.suggestions(matching,merchant,priorities(),observations,count);
    const total=candidates.length;
    if(full)candidates=candidates.slice(0,browseLimit);
    const empty=!matching.length?'Clear a conflicting observation to see available choices.':matching.length===1?'Set identified. Open its inventory, or browse its available stock.':'No more distinguishing checks here. Switch merchant or browse the available stock.';
    const noResults=!matching.length?empty:full?'No matching items or passives in the remaining sets.':empty;
    return `${selected.length?`<div class="sectionLabel">Selected here</div><div class="itemlist selectedChecks">${selected.map(observationButton).join('')}</div>`:''}<div class="itemlist">${candidates.map(observationButton).join('')||`<span class="empty">${noResults}</span>`}</div>${full?`<div class="catalogueCount">${Math.min(browseLimit,total)} of ${total} checks${search?' matching your search':''} · ${matching.length} remaining ${matching.length===1?'set':'sets'}</div>${total>browseLimit?'<button class="btn mini moreChecks" id="moreChecks">Show 40 more</button>':''}`:''}`;
  }

  function pairHTML() {
    const weapons=new Map();
    for(const set of currentSets())for(const item of C.stock(set,merchant))if(item.kind==='weapon'){
      if(!weapons.has(C.norm(item.name)))weapons.set(C.norm(item.name),{name:item.name,effects:new Map()});
      for(const effect of C.effects(item))weapons.get(C.norm(item.name)).effects.set(effect.id,effect.name);
    }
    const options=[...weapons].sort((a,b)=>a[1].name.localeCompare(b[1].name));
    if(pairWeapon&&!weapons.has(pairWeapon))pairWeapon='';
    const effectOptions=[...(weapons.get(pairWeapon)?.effects||[])].sort((a,b)=>a[1].localeCompare(b[1]));
    if(!effectOptions.some(([id])=>id===pairEffect))pairEffect='';
    return `<details class="pairCheck" ${pairOpen?'open':''}><summary>Check a passive on a specific weapon</summary><form id="pairForm"><label>Weapon<select id="pairWeapon" ${!weapons.size?'disabled':''}><option value="">Choose a weapon</option>${options.map(([id,item])=>`<option value="${esc(id)}" ${pairWeapon===id?'selected':''}>${esc(item.name)}</option>`).join('')}</select></label><label>Passive<select id="pairEffect" ${!pairWeapon?'disabled':''}><option value="">Choose a passive</option>${effectOptions.map(([id,name])=>`<option value="${esc(id)}" ${pairEffect===id?'selected':''}>${esc(name)}</option>`).join('')}</select></label><div class="results"><button class="btn" type="submit" value="yes" ${!pairWeapon||!pairEffect?'disabled':''}>Present</button><button class="btn" type="submit" value="no" ${!pairWeapon||!pairEffect?'disabled':''}>Absent</button></div></form></details>`;
  }

  function priorityRows() {
    const defaults=C.DEFAULTS.map(t=>({...t,tier:Object.hasOwn(preferences.tiers,t.id)?preferences.tiers[t.id]:t.tier}));
    return [...defaults,...preferences.custom].map(target=>`<div class="choice"><span>${esc(target.name)}</span><select data-priority="${esc(target.id)}" aria-label="Priority for ${esc(target.name)}">${[5,4,3,2,1,0].map(t=>`<option value="${t}" ${Number(target.tier)===t?'selected':''}>${t?'Tier '+t:'Hide'}</option>`).join('')}</select>${target.id.startsWith('custom|')?`<button class="btn mini" data-remove-priority="${esc(target.id)}" aria-label="Remove ${esc(target.name)}">Remove</button>`:''}</div>`).join('');
  }

  function optionTracked(option) {
    const builtin=C.builtinFor(option);
    if(builtin==='marais')return preferences.marais;
    if(builtin)return priorities().some(t=>t.id===builtin);
    return preferences.custom.some(t=>t.kind===option.kind&&t.value===option.value);
  }

  function priorityResultsHTML() {
    const options=allPriorityOptions.filter(option=>C.norm(option.name).includes(C.norm(prioritySearch)));
    return options.slice(0,priorityLimit).map(option=>`<div class="priorityOption"><span>${esc(option.name)}<small>${option.kind==='passive'?'Passive':'Item'}${C.builtinFor(option)==='fists'?' · Iron Ball / Star Fist group':''}${C.builtinFor(option)==='marais'?' · separate Great Hollow goal':''}</small></span><button class="btn mini" data-add-priority="${esc(option.key)}" ${optionTracked(option)?'disabled':''}>${optionTracked(option)?'Tracked':'Add'}</button></div>`).join('')+`<div class="catalogueCount">${Math.min(priorityLimit,options.length)} of ${options.length} targets</div>${options.length>priorityLimit?'<button class="btn mini" id="morePriorities">Show 12 more</button>':''}`;
  }

  function settingsHTML() {
    return `<details class="settings" ${settingsOpen?'open':''}><summary><b>Settings and all 21 sets</b> <span class="subtle">· preferences · browse</span></summary><div class="settingsBody"><label>Suggested checks at once: <input id="count" type="number" min="2" max="12" value="${count}"></label><div class="sectionLabel">Priority tiers</div><div class="subtle">Higher tiers always outrank lower tiers. Your choices are saved.</div><div id="priorityRows">${priorityRows()}</div><label class="maraisSetting"><input id="trackMarais" type="checkbox" ${preferences.marais?'checked':''}> Track Marais as a separate Great Hollow goal</label><details class="addPriority"><summary>Add an item or passive</summary><label>Find a priority<input type="search" id="prioritySearch" autocomplete="off" placeholder="Search the complete item and passive catalogue" value="${esc(prioritySearch)}"></label><div id="priorityResults">${priorityResultsHTML()}</div></details><div class="sectionLabel">Browse any set</div><div class="results">${sets.map(set=>`<button class="btn mini" data-set="${set.id}">${set.id}</button>`).join('')}</div></div></details>`;
  }

  function footer(detail=false) {
    return `<div class="footer">${detail?'Township and Great Hollow Golden share upgraded stock. Legendary is separate and appears on day 2. ':''}Mode-specific merchant data: <a href="${esc(catalogue.source.url)}" target="_blank" rel="noopener">Artimuz catalogue</a> · ${esc(catalogue.version)}. Original data: Marco1522_ / ababab777. Prices appear at 42,000+ runes. Gold Scarab is absent from fixed merchant stock. Preferences are saved; observations reset on reload. Weapon art © FromSoftware / Bandai Namco; <a href="https://github.com/kideuler/Elden-Ring-Calculator" target="_blank" rel="noopener">icon atlas credits</a>.</div>`;
  }

  function finderHTML() {
    const matching=currentSets(),yes=[...observations.values()].filter(x=>x==='yes').length,no=observations.size-yes;
    return `<div class="top"><div class="brand"><small>Elden Ring Nightreign</small><h1>Merchant Compass</h1></div><button class="btn reset" id="reset">Reset</button></div><div class="mainbar"><div class="barline"><button class="btn obsToggle" id="obsToggle"><span>Observations · <b>${yes} ✓</b> &nbsp; <b>${no} ✕</b></span><span>${expanded?'▴':'▾'}</span></button><span class="pill">${matching.length}/21</span></div>${expanded?`<div class="obsExpanded">${observations.size?[...observations].map(([key,status])=>`<button class="obsChip ${status}" data-clear="${esc(key)}">${status==='yes'?'✓':'✕'} ${esc(merchantLabel(key.split('|')[0]))} · ${esc(C.describeObservation(key,sets))} ×</button>`).join(''):'<span class="subtle">No observations yet</span>'}</div>`:''}</div><div class="card"><div class="mode"><div><label class="eyebrow" for="mode">Game mode</label><div class="subtle">Saved across visits</div></div><select id="mode"><option value="don" ${mode==='don'?'selected':''}>Deep of Night</option><option value="normal" ${mode==='normal'?'selected':''}>Normal expedition</option></select></div></div><div class="card"><div class="cardhead"><h2>Priority outlook</h2><span class="pill">Live</span></div>${summary(matching)}</div><div class="card" id="identifyCard"><div class="cardhead"><h2>Identify your merchant</h2><span class="count">${matching.length} remaining</span></div><div class="tabs">${['normal','township','golden','legendary'].map(m=>`<button class="tab ${merchant===m?'active':''}" data-merchant="${m}">${m==='golden'?'Golden':m==='legendary'?'Legendary':m==='township'?'Township':'Normal'}</button>`).join('')}</div><div class="instructions">Tap = present · Hold = absent · Tap marked item again = clear</div><div id="checkPanel">${checksHTML()}</div><div class="tools"><input id="search" type="search" autocomplete="off" placeholder="Optional: search items or passives" value="${esc(search)}"><button class="btn mini" id="toggleAll">${showAll?'Close':'Browse'}</button></div>${pairHTML()}</div><div class="card"><div class="cardhead"><h2>Matching sets</h2><span class="pill">Ranked</span></div><div class="setlist">${matchingRows(matching)}</div></div>${settingsHTML()}${footer()}`;
  }

  function itemCard(item) {
    const tracked=priorities().filter(t=>C.targetMatches(item,t));
    const effectTargets=tracked.filter(t=>t.kind==='passive');
    const high=item.price>=42000;
    const rarity=item.rarity==='legendary'?'gold':item.rarity==='unique'?'unique':high?'purple':'';
    const passiveHTML=item.effects.map(effect=>`<div class="passive ${effectTargets.some(t=>t.value===effect.id)?'target':''}">${esc(C.effectText(effect))}</div>`).join('');
    return `<div class="invitem ${tracked.length?'top ':''}${rarity}"><div class="itemTitle">${esc(item.name)} ${high?`<span class="pill ${item.rarity==='legendary'?'legend':'price'}">${item.price.toLocaleString()} runes</span>`:''}</div>${item.skill?`<div class="meta">${esc(item.skill)}</div>`:''}${tracked.length?`<div class="pills">${tracked.map(t=>`<span class="pill ${t.kind==='passive'?'effectPriority':'special'}">${esc(t.name)}</span>`).join('')}${effectTargets.length>1?`<span class="pill special">${effectTargets.length} priority effects on one weapon</span>`:''}</div>`:''}${passiveHTML}${item.curse?`<div class="passive curse">Curse: ${esc(C.effectText(item.curse))}</div>`:''}</div>`;
  }

  function sectionHTML(set,m) {
    const items=[...C.stock(set,m)].sort((a,b)=>Number(priorities().some(t=>C.targetMatches(b,t)))-Number(priorities().some(t=>C.targetMatches(a,t))));
    return `<div class="sectionLabel">${esc(merchantLabel(m))} · ${items.length} entries${C.sourceKey(m)==='legend'?' · day 2':''}</div><div class="inventory">${items.map(itemCard).join('')}</div>`;
  }

  function detailHTML() {
    const set=sets.find(x=>x.id===detailId);
    if(!set){view='finder';return finderHTML();}
    const found=priorities().filter(t=>C.hits(set,t).length).sort((a,b)=>b.tier-a.tier);
    const tabs=['all','normal','township','golden','legendary'];
    const sections=detailTab==='all'?['normal','super','legend']:[detailTab];
    const marais=preferences.marais&&C.stock(set,'legend').some(item=>C.norm(item.name)==='marais executioner s sword');
    const combo=C.comboInfo(set);
    return `<div class="top"><div class="brand"><small>Nightreign</small><h1>Merchant Compass</h1></div><button class="btn mini reset" id="reset">Reset</button></div><div class="detailHero"><button class="btn" id="goBack">← Back to identification</button><span class="pill">${mode==='don'?'Deep of Night':'Normal expedition'}</span></div><div class="card"><div class="cardhead"><h2>Set ${set.id}</h2><span class="pill">${esc(C.stock(set,'normal').filter(x=>x.kind==='weapon').at(-1).name)}</span></div><div class="pills">${found.map(t=>`<span class="tag present">${esc(t.name)}</span>`).join('')||'<span class="pill none">No tracked priorities</span>'}${marais?'<span class="tag special">Marais · Great Hollow Legendary</span>':''}${combo&&priorities().some(t=>t.id==='fists')&&priorities().some(t=>t.id==='successive')?`<span class="tag special">Fist + Successive · ${esc(combo)}</span>`:''}</div><div class="settab">${tabs.map(m=>`<button class="btn ${detailTab===m?'active':''}" data-dtab="${m}">${m==='all'?'All':m==='golden'?'Golden':m==='legendary'?'Legendary':m==='township'?'Township':'Normal'}</button>`).join('')}</div>${sections.map(m=>sectionHTML(set,m)).join('')}</div>${footer(true)}`;
  }

  function render(restoreY=window.scrollY) {
    app.innerHTML=view==='detail'?detailHTML():finderHTML();
    if(Number.isFinite(restoreY))window.scrollTo(0,restoreY);
    document.querySelector('details.settings')?.addEventListener('toggle',event=>settingsOpen=event.currentTarget.open);
    document.querySelector('details.pairCheck')?.addEventListener('toggle',event=>pairOpen=event.currentTarget.open);
  }

  function reset() {
    observations.clear();merchant='normal';search='';showAll=false;browseLimit=40;view='finder';detailId=null;pairWeapon='';pairEffect='';pairOpen=false;
    history.replaceState(null,'',location.pathname);render(0);
  }

  function observe(key,status) {
    if(observations.get(key)===status)observations.delete(key);else observations.set(key,status);
    render();
  }

  function openSet(id) {priorY=window.scrollY;detailId=id;detailTab='all';view='detail';history.replaceState(null,'','#set-'+id);render(0);}

  function addPriority(key) {
    const option=allPriorityOptions.find(x=>x.key===key);if(!option)return;
    const builtin=C.builtinFor(option);
    if(builtin==='marais')preferences.marais=true;
    else if(builtin)preferences.tiers[builtin]=C.DEFAULTS.find(t=>t.id===builtin).tier;
    else if(!optionTracked(option))preferences.custom.push({...option,id:'custom|'+option.key,tier:3});
    savePreferences();render();
  }

  app.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.dataset.obs){event.preventDefault();if(suppressClick){suppressClick=false;return;}if(observations.has(button.dataset.obs)){observations.delete(button.dataset.obs);render();}else observe(button.dataset.obs,'yes');return;}
    if(button.id==='reset')return reset();
    if(button.id==='obsToggle'){expanded=!expanded;return render();}
    if(button.dataset.clear){observations.delete(button.dataset.clear);return render();}
    if(button.dataset.merchant){merchant=button.dataset.merchant;search='';showAll=false;pairWeapon='';pairEffect='';return render();}
    if(button.dataset.set)return openSet(Number(button.dataset.set));
    if(button.dataset.dtab){detailTab=button.dataset.dtab;return render();}
    if(button.id==='goBack'){view='finder';detailId=null;history.replaceState(null,'',location.pathname);render(priorY);requestAnimationFrame(()=>window.scrollTo(0,priorY));return;}
    if(button.id==='toggleAll'){showAll=!showAll;browseLimit=40;document.getElementById('checkPanel').innerHTML=checksHTML();button.textContent=showAll?'Close':'Browse';return;}
    if(button.id==='moreChecks'){browseLimit+=40;document.getElementById('checkPanel').innerHTML=checksHTML();return;}
    if(button.dataset.addPriority)return addPriority(button.dataset.addPriority);
    if(button.dataset.removePriority){preferences.custom=preferences.custom.filter(t=>t.id!==button.dataset.removePriority);savePreferences();return render();}
    if(button.id==='morePriorities'){priorityLimit+=12;document.getElementById('priorityResults').innerHTML=priorityResultsHTML();}
  });

  app.addEventListener('input',event=>{
    if(event.target.id==='search'){search=event.target.value;browseLimit=40;document.getElementById('checkPanel').innerHTML=checksHTML();}
    if(event.target.id==='prioritySearch'){prioritySearch=event.target.value;priorityLimit=12;document.getElementById('priorityResults').innerHTML=priorityResultsHTML();}
  });

  app.addEventListener('change',event=>{
    const input=event.target;
    if(input.id==='mode'){mode=input.value==='normal'?'normal':'don';try{localStorage.setItem('merchant-mode',mode);}catch{}sets=C.modeSets(catalogue,mode);pairWeapon='';pairEffect='';return render();}
    if(input.id==='count'){count=Math.max(2,Math.min(12,Number(input.value)||5));write('merchant-count',count);return render();}
    if(input.dataset.priority){const custom=preferences.custom.find(t=>t.id===input.dataset.priority);if(custom)custom.tier=Number(input.value);else preferences.tiers[input.dataset.priority]=Number(input.value);savePreferences();return render();}
    if(input.id==='trackMarais'){preferences.marais=input.checked;savePreferences();return render();}
    if(input.id==='pairWeapon'){pairWeapon=input.value;pairEffect='';return render();}
    if(input.id==='pairEffect'){pairEffect=input.value;return render();}
  });

  app.addEventListener('submit',event=>{
    if(event.target.id!=='pairForm')return;event.preventDefault();if(!pairWeapon||!pairEffect)return;
    observe(merchant+'|pair|'+pairWeapon+'|'+pairEffect,event.submitter?.value==='no'?'no':'yes');
  });

  app.addEventListener('pointerdown',event=>{
    clearTimeout(holdTimer);suppressClick=false;
    const button=event.target.closest('[data-obs]');if(!button||event.button!==0)return;
    pointerStart={x:event.clientX,y:event.clientY,key:button.dataset.obs};
    holdTimer=setTimeout(()=>{suppressClick=true;observe(pointerStart.key,'no');},500);
  });
  app.addEventListener('pointermove',event=>{if(pointerStart&&Math.hypot(event.clientX-pointerStart.x,event.clientY-pointerStart.y)>12){clearTimeout(holdTimer);pointerStart=null;}});
  for(const name of ['pointerup','pointercancel','pointerleave'])app.addEventListener(name,()=>{clearTimeout(holdTimer);holdTimer=null;pointerStart=null;});
  app.addEventListener('contextmenu',event=>{const button=event.target.closest('[data-obs]');if(!button)return;event.preventDefault();clearTimeout(holdTimer);if(!suppressClick){suppressClick=true;observe(button.dataset.obs,'no');}});
  app.addEventListener('keydown',event=>{const button=event.target.closest('[data-obs]');if(button&&event.key.toLowerCase()==='x'){event.preventDefault();observe(button.dataset.obs,'no');}});

  try {
    if(!C||!catalogue)throw Error('The saved merchant catalogue could not be loaded.');
    const legacy=read('merchant-priorities',{}),saved=read('merchant-priorities-v2',{});
    preferences=C.migratePreferences(legacy,saved);sets=C.modeSets(catalogue,mode);
    allPriorityOptions=C.priorityOptions([...C.modeSets(catalogue,'normal'),...C.modeSets(catalogue,'don')]);
    const match=location.hash.match(/^#set-(\d{1,2})$/);if(match&&Number(match[1])>=1&&Number(match[1])<=21){view='detail';detailId=Number(match[1]);}
    render(0);
  } catch(error) {
    app.innerHTML=`<div class="top"><div class="brand"><small>Nightreign</small><h1>Merchant Compass</h1></div></div><div class="card"><h2>Unable to load the merchant catalogue</h2><p>${esc(error.message)}</p><p class="sub">Reload the page to retrieve the complete catalogue. Identification waits until every merchant record is available.</p><button class="btn" id="retry">Retry loading</button></div>`;
    document.getElementById('retry').onclick=()=>location.reload();
  }
})();

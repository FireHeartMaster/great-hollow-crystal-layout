/* Merchant Compass: pure catalogue, observation and preference rules. */
(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.MerchantCompassCore = core;
})(typeof window === 'object' ? window : this, function () {
  'use strict';
  const MERCHANTS = ['normal', 'super', 'legend'];
  const LABELS = {normal:'Normal',super:'Township / Golden',township:'Township',golden:'Golden',legend:'Legendary',legendary:'Legendary'};
  const DEFAULTS = [
    {id:'fists',name:'Iron Ball / Star Fist',kind:'group',value:'fists',tier:4},
    {id:'successive',name:'Successive Attacks Negate Damage',kind:'passive',value:'successive_attacks_negate_damage',tier:4},
    {id:'fullhp',name:'Damage Negation at Full HP',kind:'passive',value:'improved_damage_negation_at_full_hp',tier:4},
    {id:'uplifting',name:'Uplifting Aromatic',kind:'item',value:'uplifting aromatic',tier:3},
    {id:'twohand',name:'Two-handing attack power',kind:'passive',value:'improved_attack_power_when_two_handing',tier:2},
    {id:'crimson',name:'Crimsonspill Crystal Tear',kind:'item',value:'crimsonspill crystal tear',tier:2}
  ];
  const norm = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/star fists\b/g,'star fist').replace(/iron balls\b/g,'iron ball').replace(/[^a-z0-9]+/g,' ').trim();
  const sourceKey = merchant => ({township:'super',golden:'super',legendary:'legend'}[merchant] || merchant);
  const stock = (set, merchant) => set[sourceKey(merchant)] || [];
  const effectText = effect => effect.name + (effect.magnitude == null ? '' : ' (' + effect.magnitude + ')');
  const effects = item => [...(item.effects || []), ...(item.curse ? [item.curse] : [])];
  const isFist = item => ['iron ball','star fist'].includes(norm(item.name));

  function modeSets(catalogue, mode) {
    if (!catalogue || catalogue.schemaVersion !== 1 || catalogue.sets?.length !== 21 || new Set(catalogue.sets.map(s=>s.id)).size!==21 || catalogue.sets.some(s=>!Number.isInteger(s.id)||s.id<1||s.id>21)) throw Error('Merchant data is missing or incomplete.');
    return catalogue.sets.map(set => {
      const result = {id:set.id};
      for (const merchant of MERCHANTS) {
        result[merchant] = set[merchant].map(item => {
          const variant = item.variants?.[mode] || item;
          if (!Number.isFinite(variant.price) || !Array.isArray(variant.effects)) throw Error('Invalid merchant record.');
          return {...item,...variant,passives:variant.effects.map(effectText)};
        });
      }
      if (result.normal.filter(x=>x.kind==='weapon').length!==7 || result.super.filter(x=>x.kind==='weapon').length!==14 || result.legend.length!==4) throw Error('Merchant stock failed validation.');
      return result;
    });
  }

  function migratePreferences(legacy = {}, saved = {}) {
    const tiers = {...legacy,...(saved.tiers || {})};
    for (const [id,tier] of Object.entries(tiers)) tiers[id] = Math.max(0,Math.min(5,Number(tier)||0));
    const custom=Array.isArray(saved.custom)?saved.custom.filter(x=>['item','passive'].includes(x.kind)&&typeof x.value==='string'&&typeof x.name==='string').map(x=>({...x,id:'custom|'+x.kind+'|'+x.value,tier:Math.max(0,Math.min(5,Number(x.tier)||0))})):[];
    return {version:2,tiers,custom,marais:typeof saved.marais==='boolean'?saved.marais:legacy.marais!==0};
  }

  function builtinFor(option) {
    if (option.kind==='item') {
      const name=norm(option.name);
      if (['iron ball','star fist'].includes(name)) return 'fists';
      if (name==='marais executioner s sword') return 'marais';
      return DEFAULTS.find(t=>t.kind==='item'&&norm(t.value)===name)?.id || null;
    }
    return DEFAULTS.find(t=>t.kind==='passive'&&(t.value===option.value||norm(t.value)===norm(option.name)))?.id || null;
  }

  function targets(preferences) {
    const result=DEFAULTS.map(t=>({...t,tier:Object.hasOwn(preferences.tiers,t.id)?preferences.tiers[t.id]:t.tier}));
    const seen=new Set(result.map(t=>t.kind+'|'+t.value));
    for (const target of preferences.custom) {
      const key=target.kind+'|'+target.value;
      if (builtinFor(target) || seen.has(key)) continue;
      seen.add(key);
      result.push({...target,tier:Math.max(0,Math.min(5,Number(target.tier)||0))});
    }
    return result.filter(t=>t.tier>0);
  }

  function targetMatches(item, target) {
    if (target.kind==='group') return isFist(item);
    if (target.kind==='item') return norm(item.name)===norm(target.value);
    return effects(item).some(e=>e.id===target.value || norm(e.name)===norm(target.value));
  }

  function hits(set, target) {
    return MERCHANTS.flatMap(merchant=>stock(set,merchant).filter(item=>targetMatches(item,target)).map(item=>({merchant,item})));
  }

  function rankingVector(set, priorities) {
    const ordinary=priorities.filter(t=>builtinFor(t)!=='marais' && norm(t.name)!=='marais executioner s sword');
    const found=ordinary.map(target=>({target,hits:hits(set,target)})).filter(x=>x.hits.length);
    const tiers=[5,4,3,2,1];
    return [...tiers.map(t=>found.filter(x=>x.target.tier===t).length),
      ...tiers.map(t=>found.filter(x=>x.target.tier===t&&x.hits.some(h=>h.merchant==='normal')).length),
      ...tiers.map(t=>found.filter(x=>x.target.tier===t&&x.hits.some(h=>h.merchant==='super')).length)];
  }

  function compareVectors(a,b) {for(let i=0;i<Math.max(a.length,b.length);i++){const delta=(b[i]||0)-(a[i]||0);if(delta)return delta;}return 0;}
  const rankSets = (sets,priorities) => [...sets].sort((a,b)=>compareVectors(rankingVector(a,priorities),rankingVector(b,priorities))||a.id-b.id);

  function observationMatches(set,key,status) {
    const [merchant,kind,value,passive]=key.split('|');
    const items=stock(set,merchant);
    const match=kind==='item'?items.some(item=>norm(item.name)===value):kind==='pair'?items.some(item=>norm(item.name)===value&&effects(item).some(e=>e.id===passive)):items.some(item=>effects(item).some(e=>e.id===value));
    return status==='yes'?match:!match;
  }
  const remaining = (sets,observations) => sets.filter(set=>[...observations].every(([key,status])=>observationMatches(set,key,status)));

  function entries(sets,merchant) {
    const records=new Map();
    for(const set of sets) for(const item of stock(set,merchant)) {
      const add=(kind,value,name,curse=false)=>{
        const key=merchant+'|'+kind+'|'+value;
        if(!records.has(key))records.set(key,{key,kind,name,value,curse,setIds:[]});
        const record=records.get(key);if(!record.setIds.includes(set.id))record.setIds.push(set.id);
      };
      add('item',norm(item.name),item.name);
      for(const effect of effects(item))add('passive',effect.id,effect.name,effect===item.curse);
    }
    return [...records.values()];
  }

  function describeObservation(key,sets) {
    const [merchant,kind,value,passive]=key.split('|');
    if(kind!=='pair')return entries(sets,merchant).find(x=>x.key===key)?.name || value;
    const item=sets.flatMap(s=>stock(s,merchant)).find(x=>norm(x.name)===value);
    const effect=sets.flatMap(s=>stock(s,merchant)).flatMap(effects).find(e=>e.id===passive);
    return (item?.name||value)+' · '+(effect?.name||passive);
  }

  function comboInfo(set) {
    const defensive=DEFAULTS.find(t=>t.id==='successive');
    const fists=MERCHANTS.filter(m=>stock(set,m).some(isFist));
    const successive=MERCHANTS.filter(m=>stock(set,m).some(i=>targetMatches(i,defensive)));
    if(!fists.length||!successive.length)return null;
    if(MERCHANTS.some(m=>stock(set,m).some(i=>isFist(i)&&targetMatches(i,defensive))))return 'same weapon';
    return fists.some(m=>successive.includes(m))?'same merchant':'across merchants';
  }

  function outlook(sets,priorities,maraisEnabled=true) {
    const rewards=priorities.map(target=>{
      const setHits=sets.map(set=>hits(set,target));
      return {...target,count:setHits.filter(x=>x.length).length,locations:MERCHANTS.map(merchant=>({merchant,count:setHits.filter(h=>h.some(x=>x.merchant===merchant)).length})).filter(x=>x.count)};
    }).filter(t=>t.count).sort((a,b)=>b.tier-a.tier||a.name.localeCompare(b.name));
    const guaranteed=rewards.filter(x=>x.count===sets.length),possible=rewards.filter(x=>x.count<sets.length);
    const maraisCount=maraisEnabled?sets.filter(set=>stock(set,'legend').some(item=>norm(item.name)==='marais executioner s sword')).length:null;
    return {status:!sets.length?'conflict':!rewards.length?'empty':!possible.length?'confirmed':'possible',guaranteed,possible,maraisCount,
      combos:priorities.some(t=>t.id==='fists')&&priorities.some(t=>t.id==='successive')?sets.filter(comboInfo).length:0};
  }

  function suggestions(sets,merchant,priorities,observations,limit=5) {
    if(!sets.length)return [];
    const ids=new Set(sets.map(s=>s.id)),n=sets.length;
    const available=entries(sets,merchant).filter(e=>!observations.has(e.key));
    const targetIds=priorities.map(target=>({target,ids:new Set(sets.filter(s=>hits(s,target).length).map(s=>s.id))}));
    const impurity=p=>p*(1-p);
    const ranked=available.map(entry=>{
      const yes=new Set(entry.setIds),a=yes.size,b=n-a,vector=[];
      for(const tier of [5,4,3,2,1]){
        let gain=0;
        for(const target of targetIds.filter(x=>x.target.tier===tier)){
          const total=target.ids.size,positive=[...yes].filter(id=>target.ids.has(id)).length;
          gain+=impurity(total/n)-(a? a/n*impurity(positive/a):0)-(b? b/n*impurity((total-positive)/b):0);
        }
        vector.push(Math.round(gain*1e8));
      }
      const direct=priorities.find(t=>(t.kind==='passive'&&t.value===entry.value)||(t.kind==='item'&&norm(t.value)===entry.value)||(t.kind==='group'&&['iron ball','star fist'].includes(entry.value)));
      vector.push(Math.min(a,b),direct?.tier||0,-entry.name.length);
      return {...entry,yes:a,no:b,vector,signature:[...yes].filter(id=>ids.has(id)).sort((x,y)=>x-y).join(',')};
    }).sort((a,b)=>compareVectors(a.vector,b.vector)||a.name.localeCompare(b.name));
    const result=[],seen=new Set();
    for(const entry of ranked){
      if(n>1&&(!entry.yes||!entry.no))continue;
      const complement=sets.filter(s=>!entry.setIds.includes(s.id)).map(s=>s.id).sort((a,b)=>a-b).join(',');
      const signature=[entry.signature,complement].sort().join('/');
      if(n>1&&seen.has(signature))continue;
      seen.add(signature);result.push(entry);if(result.length===limit)break;
    }
    return result;
  }

  function priorityOptions(sets) {
    const result=new Map();
    for(const set of sets)for(const m of MERCHANTS)for(const item of stock(set,m)){
      const key='item|'+norm(item.name);if(!result.has(key))result.set(key,{key,kind:'item',value:norm(item.name),name:item.name});
      for(const effect of effects(item)){const key='passive|'+effect.id;if(!result.has(key))result.set(key,{key,kind:'passive',value:effect.id,name:effect.name});}
    }
    return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.kind.localeCompare(b.kind));
  }

  function landmarks(set,allSets) {
    const items=stock(set,'normal').filter(x=>x.kind==='weapon');
    const first=items[items.length-1];
    const together=item=>allSets.filter(s=>stock(s,'normal').some(x=>x.id===first.id)&&stock(s,'normal').some(x=>x.id===item.id)).length;
    const second=items.filter(x=>x.id!==first.id).sort((a,b)=>together(a)-together(b)||b.price-a.price||a.name.localeCompare(b.name))[0];
    return [first,second].filter(Boolean).map(x=>x.name);
  }

  return {DEFAULTS,MERCHANTS,LABELS,norm,sourceKey,stock,effectText,effects,modeSets,migratePreferences,builtinFor,targets,targetMatches,hits,rankingVector,rankSets,observationMatches,remaining,entries,describeObservation,comboInfo,outlook,suggestions,priorityOptions,landmarks};
});

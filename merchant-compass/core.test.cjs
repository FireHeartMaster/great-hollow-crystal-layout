/* Run with: node core.test.cjs. No dependencies or network required. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const C=require('./compass-core-v3.js');
const context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'merchant-data-v2.js'),'utf8'),context);
const catalogue=JSON.parse(JSON.stringify(context.window.MERCHANT_CATALOGUE));
const don=C.modeSets(catalogue,'don'),normal=C.modeSets(catalogue,'normal');
const prefs=C.migratePreferences(),priorities=C.targets(prefs);
let checks=0;
function test(name,run){run();checks++;console.log('PASS',name);}
const fullHP='improved_damage_negation_at_full_hp';
const effect=(id,name=id)=>({id,name,magnitude:null});
const weapon=(name,effects=[])=>({name,kind:'weapon',effects,curse:null});
const fixture=(id,early=[],late=[],legend=[])=>({id,normal:early,super:late,legend});

test('all 21 patterns contain 7 Normal, 14 upgraded and 4 Legendary weapons in both modes',()=>{
  for(const mode of [don,normal]){
    assert.deepEqual(mode.map(s=>s.id),Array.from({length:21},(_,i)=>i+1));
    for(const set of mode){assert.equal(set.normal.filter(i=>i.kind==='weapon').length,7);assert.equal(set.super.filter(i=>i.kind==='weapon').length,14);assert.equal(set.legend.length,4);assert.equal(set.normal.length,11);assert.equal(set.super.length,18);}
  }
});
test('DoN Full-HP occurs in exactly eight early/upgraded patterns',()=>{
  const ids=don.filter(s=>['normal','super'].some(m=>s[m].some(i=>i.effects.some(e=>e.id===fullHP)))).map(s=>s.id);
  assert.deepEqual(ids,[2,4,10,11,14,15,17,20]);
  assert.equal(don.flatMap(s=>['normal','super'].flatMap(m=>s[m])).filter(i=>i.effects.some(e=>e.id===fullHP)).length,9);
});
test('regular expeditions contain nine early/upgraded Full-HP patterns',()=>{
  assert.deepEqual(normal.filter(s=>['normal','super'].some(m=>s[m].some(i=>i.effects.some(e=>e.id===fullHP)))).map(s=>s.id),[2,4,10,11,12,14,15,17,20]);
});
test('Set 4 Full-HP is on Eclipse Crest Greatshield, not Cipher Pata',()=>{
  assert.ok(don[3].normal.find(i=>i.name==='Eclipse Crest Greatshield').effects.some(e=>e.id===fullHP&&e.magnitude==='+32%'));
  assert.ok(!don[3].normal.find(i=>i.name==='Cipher Pata').effects.some(e=>e.id===fullHP));
});
test('Set 15 Frozen Needle and Warped Axe both carry DoN Full-HP',()=>{
  for(const [merchant,name] of [['normal','Warped Axe'],['super','Frozen Needle']])assert.ok(don[14][merchant].find(i=>i.name===name).effects.some(e=>e.id===fullHP));
});
test('Harp Bow in pattern 11 changes effects, price and curse with game mode',()=>{
  const a=normal[10].super.find(i=>i.name==='Harp Bow'),b=don[10].super.find(i=>i.name==='Harp Bow');
  assert.deepEqual(a.effects.map(e=>e.id),['reduced_skill_fp_cost']);
  assert.deepEqual(b.effects.map(e=>e.id),['improved_skill_attack_power','defeating_enemies_restores_fp']);
  assert.equal(b.effects[0].magnitude,'+18%');assert.equal(a.price,10000);assert.equal(b.price,13000);assert.equal(b.curse.id,'reduced_maximum_stamina');
});
test('Legendary Full-HP availability is distinguished from early availability',()=>{
  const result=C.outlook(don,priorities);
  const hp=[...result.guaranteed,...result.possible].find(t=>t.id==='fullhp');
  assert.equal(hp.count,10);assert.ok(hp.locations.some(l=>l.merchant==='legend'&&l.count===3));
});
test('Marais is confined to Legendary patterns 4–6 and remains a separate goal',()=>{
  assert.deepEqual(don.filter(s=>s.legend.some(i=>i.name==="Marais Executioner's Sword")).map(s=>s.id),[4,5,6]);
  assert.equal(C.outlook(don,priorities).maraisCount,3);assert.ok(priorities.every(t=>t.id!=='marais'));
  const sword={id:'marais',name:"Marais Executioner's Sword",kind:'item',value:"Marais Executioner's Sword",tier:5};
  const good=fixture(9,[weapon('Iron Ball')]),special=fixture(1,[],[],[weapon("Marais Executioner's Sword")]);
  assert.equal(C.rankSets([special,good],[...priorities,sword])[0].id,9);
});
test('one higher-tier result outranks 200 lower-tier priorities',()=>{
  const lower=Array.from({length:200},(_,i)=>({id:'low'+i,name:'Item '+i,kind:'item',value:'Item '+i,tier:3}));
  const high=fixture(2,[weapon('Iron Ball')]),many=fixture(1,lower.map(t=>weapon(t.name)));
  assert.equal(C.rankSets([many,high],[...priorities,...lower])[0].id,2);
});
test('multiple same-tier priorities outrank one, and fists are counted once',()=>{
  const bothFists=fixture(1,[weapon('Iron Ball'),weapon('Star Fist')]);
  assert.equal(C.rankingVector(bothFists,priorities)[1],1);
  const two=fixture(3,[weapon('Iron Ball'),weapon('Shield',[effect(fullHP)])]);
  const one=fixture(1,[weapon('Star Fist'),weapon('Uplifting Aromatic'),weapon('Crimsonspill Crystal Tear')]);
  assert.equal(C.rankSets([one,two],priorities)[0].id,3);
});
test('Normal availability breaks an otherwise equal reward tie',()=>{
  const early=fixture(20,[weapon('Iron Ball')]),late=fixture(1,[],[weapon('Iron Ball')]);
  assert.equal(C.rankSets([late,early],priorities)[0].id,20);
});
test('defensive successive is never confused with offensive successive',()=>{
  const target=priorities.find(t=>t.id==='successive');
  assert.equal(C.targetMatches(weapon('Sword',[effect('successive_attacks_increase_attack_power','Successive Attacks Increase Attack Power')]),target),false);
  assert.equal(C.targetMatches(weapon('Sword',[effect('successive_attacks_negate_damage')]),target),true);
});
test('exact passive-on-weapon observations and absence use the correct weapon',()=>{
  const right='normal|pair|eclipse crest greatshield|'+fullHP;
  const wrong='normal|pair|cipher pata|'+fullHP;
  assert.deepEqual(C.remaining(don,new Map([[right,'yes']])).map(s=>s.id),[4]);
  assert.equal(C.remaining(don,new Map([[right,'no']])).length,20);
  assert.equal(C.remaining(don,new Map([[wrong,'yes']])).length,0);
});
test('observations combine across merchants and a single removal recovers a conflict',()=>{
  const observations=new Map([['normal|pair|eclipse crest greatshield|'+fullHP,'yes'],['township|pair|frozen needle|'+fullHP,'yes']]);
  assert.equal(C.remaining(don,observations).length,0);
  observations.delete('township|pair|frozen needle|'+fullHP);
  assert.deepEqual(C.remaining(don,observations).map(s=>s.id),[4]);
});
test('same-weapon, same-merchant and cross-merchant combos remain distinct',()=>{
  const successive=effect('successive_attacks_negate_damage');
  assert.equal(C.comboInfo(fixture(1,[weapon('Iron Ball',[successive])])),'same weapon');
  assert.equal(C.comboInfo(fixture(1,[weapon('Iron Ball'),weapon('Shield',[successive])])),'same merchant');
  assert.equal(C.comboInfo(fixture(1,[weapon('Iron Ball')],[weapon('Shield',[successive])])),'across merchants');
});
test('legacy tiers migrate, custom targets persist, and removing one preserves other choices',()=>{
  const migrated=C.migratePreferences({fists:2,fullhp:0,marais:0,scarab:3},{custom:[{name:'Caestus',kind:'item',value:'caestus',tier:5}]});
  assert.equal(C.targets(migrated).find(t=>t.id==='fists').tier,2);assert.ok(!C.targets(migrated).some(t=>t.id==='fullhp'));assert.equal(migrated.marais,false);assert.equal(migrated.tiers.scarab,3);
  const reloaded=C.migratePreferences({},JSON.parse(JSON.stringify(migrated)));
  assert.ok(C.targets(reloaded).some(t=>t.name==='Caestus'&&t.tier===5));
  reloaded.custom=[];assert.equal(C.targets(reloaded).find(t=>t.id==='fists').tier,2);
});
test('catalogue options are complete rather than silently limited to 100',()=>{
  const options=C.priorityOptions([...normal,...don]);
  assert.ok(options.length>300);assert.ok(options.some(t=>t.name==="Maliketh's Black Blade"));assert.ok(options.some(t=>t.name==='Frozen Needle'));
});
test('suggested checks split the remaining patterns without duplicate partitions',()=>{
  const suggestions=C.suggestions(don,'normal',priorities,new Map(),5);
  assert.equal(suggestions.length,5);
  assert.ok(suggestions.every(x=>x.yes>0&&x.no>0));assert.equal(new Set(suggestions.map(x=>x.signature)).size,5);
});
test('all-guaranteed and empty reward states are explicit',()=>{
  assert.equal(C.outlook([don[3]],priorities).status,'confirmed');
  assert.equal(C.outlook([fixture(1,[weapon('Longsword')])],priorities).status,'empty');
  assert.equal(C.outlook([],priorities).status,'conflict');
});
test('every set has two real Normal-merchant reference names',()=>{
  for(const set of don){const names=C.landmarks(set,don);assert.equal(names.length,2);assert.ok(names.every(name=>set.normal.some(i=>i.name===name)));}
});
test('mode changes rebuild stable source effects without accumulating patches',()=>{
  assert.deepEqual(C.modeSets(catalogue,'don'),don);C.modeSets(catalogue,'normal');assert.deepEqual(C.modeSets(catalogue,'don'),don);
});
test('one observation narrows the available catalogue across all four merchant tabs',()=>{
  const observation=new Map([['normal|pair|eclipse crest greatshield|'+fullHP,'yes']]);
  const matching=C.remaining(don,observation);
  assert.deepEqual(matching.map(s=>s.id),[4]);
  const cases=[['normal','Eclipse Crest Greatshield','Star Fist'],['township','Erdtree Greatshield','Golden Order Seal'],['golden','Erdtree Greatshield','Golden Order Seal'],['legendary',"Marais Executioner's Sword",'Grafted Blade Greatsword']];
  for(const [merchant,present,eliminated] of cases){
    const choices=C.entries(matching,merchant);
    assert.ok(choices.some(e=>e.kind==='item'&&e.name===present),merchant+' retains possible stock');
    assert.ok(!choices.some(e=>e.kind==='item'&&e.name===eliminated),merchant+' removes eliminated stock');
    assert.ok(choices.length<C.entries(don,merchant).length);
    assert.ok(choices.every(e=>e.setIds.length===1&&e.setIds[0]===4));
  }
});
test('an absent check stays describable and clearing it restores every merchant catalogue',()=>{
  const key='normal|item|star fist',observations=new Map([[key,'no']]);
  const matching=C.remaining(don,observations);
  assert.equal(matching.length,17);
  assert.ok(!C.entries(matching,'normal').some(e=>e.key===key));
  assert.equal(C.describeObservation(key,don),'Star Fist');
  assert.equal(observations.get(key),'no');
  observations.delete(key);
  for(const merchant of ['normal','township','golden','legendary'])assert.deepEqual(C.entries(C.remaining(don,observations),merchant),C.entries(don,merchant));
});
test('an identified set still offers five possible checks at every merchant',()=>{
  const matching=[don[3]];
  for(const merchant of ['normal','township','golden','legendary']){
    const choices=C.suggestions(matching,merchant,priorities,new Map(),5);
    assert.equal(choices.length,5,merchant+' uses the configured shortlist size');
    assert.equal(new Set(choices.map(c=>c.key)).size,5);
    assert.ok(choices.every(c=>C.observationMatches(matching[0],c.key,'yes')));
  }
});
console.log(`${checks} regression checks passed.`);

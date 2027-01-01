// Makes docs/examples/pathfinder2-bestiary.json from the data of Foundry's Pathfinder 2 system (github.com/foundryvtt/pf2e): only the
// rules, none of its code or pictures. The data folder has its JSON files side by side, named <pack>__<file>.json, and its
// static/lang/en.json as lang__en.json. The creature's sheet is in rules.mjs, the notice in credits.txt.
//   node tools/pathfinder2-bestiary/monsters.mjs <data folder> docs/examples/pathfinder2-system.json <output file> ["Name|Name"]
import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {creatureSections as C,strikeF,abilityF,passiveF,creatureSpellF,TYPES,lists} from "./rules.mjs";
const [,,dir,systemFile,out,only]=process.argv,read=f=>JSON.parse(readFileSync(`${dir}/${f}`,"utf8"));
const system=JSON.parse(readFileSync(systemFile,"utf8")),lib=new Map(system.actions.library.filter(x=>x.action?.kind==="Spell").map(x=>[x.label.toLowerCase(),x]));
const GLOSS=read("lang__en.json").PF2E.NPC.Abilities.Glossary,EFFECTS=new Set(system.effects.map(x=>x.name.toLowerCase()));
const RANGES=new Map(lists.find(l=>l.name==="Range").options.map(o=>[o.name,o.value]));
const warn={};const W=(k,x)=>(warn[k]??=new Set()).add(x);
const cap=s=>s?s[0].toUpperCase()+s.slice(1):s,sign=n=>n>=0?`+${n}`:`${n}`,words=s=>s.replace(/-/g," ");
const SIZE={tiny:"Tiny",sm:"Small",med:"Medium",lg:"Large",huge:"Huge",grg:"Gargantuan"};
const SAVE={fortitude:"Fortitude",reflex:"Reflex",will:"Will"};
// ---- Foundry's text, as words
const dmgParts=s=>{const list=[];let d=0,cur="";for(const c of s.split("|")[0]){if(c==="["||c==="(")d++;if(c==="]"||c===")")d--;if(c===","&&!d){list.push(cur);cur="";}else cur+=c;}list.push(cur);
 return list.map(x=>{const m=/^(.*?)((?:\[[^\]]*\])*)$/s.exec(x.trim());let f=m[1],kinds=[...m[2].matchAll(/\[([^\]]*)\]/g)].flatMap(k=>k[1].split(","));
  const inner=/^\((.*)\[(\w+)\]\)$/.exec(f);if(inner){f=inner[1];kinds.unshift(inner[2]);}
  return {dice:f.replace(/^\(([^()]*)\)$/,"$1").replace(/\s/g,""),kinds};});};
const says=(t,label)=>label?label:t;
function plain(html,missing=""){
 let s=html;
 for(let i=0;i<3;i++)s=s.replace(/@Localize\[([\w.]+)\]/g,(m,k)=>{const g=k.startsWith("PF2E.NPC.Abilities.Glossary.")?GLOSS[k.split(".").pop()]:undefined;if(g===undefined)W("localize",k);return g??"";});
 s=s.replace(/@UUID\[[^\]]*?(?:bestiary-effects|Item\.Effect:)[^\]]*\](\{([^}]*)\})?/g,"");
 s=s.replace(/@UUID\[([^\]]*)\](?:\{([^}]*)\})?/g,(m,p,l)=>{const n=l??p.split(".Item.").pop();if(/^[A-Za-z0-9]{16}$/.test(n))W("uuid",p);return l??n;});
 s=s.replace(/@Check\[([^\]]*)\](?:\{([^}]*)\})?/g,(m,p,l)=>{if(l)return l;const [k,...r]=p.split("|"),o=Object.fromEntries(r.map(x=>x.split(":"))),names=k.replace(/^type:/,"").split(",").map(x=>cap(words(x))).join(" or ");return [o.dc&&/^\d+$/.test(o.dc)?`DC ${o.dc}`:"", "basic" in o?"basic":"",k==="flat"?"flat":names].filter(Boolean).join(" ");});
 s=s.replace(/@Damage\[((?:[^\[\]]|\[[^\[\]]*\])*)\](?:\{([^}]*)\})?/g,(m,p,l)=>l??dmgParts(p).map(x=>{const k=x.kinds.filter(y=>!["healing","untyped"].includes(y)).map(words);return [x.dice,...(k.includes("persistent")?["persistent",...k.filter(y=>y!=="persistent")]:k)].join(" ");}).join(" and "));
 s=s.replace(/@Template\[([^\]]*)\](?:\{([^}]*)\})?/g,(m,p,l)=>{if(l)return l;const k=p.split("|")[0].replace("type:",""),d=/distance:(\d+)/.exec(p)?.[1];return `${d}-foot ${k}`;});
 s=s.replace(/\[\[\/(\w+) ((?:[^\[\]]|\[[^\]]*\])*)\]\](?:\{([^}]*)\})?/g,(m,c,p,l)=>{if(l)return l;if(c==="act"){const [a,...o]=p.split(" "),dc=o.find(x=>x.startsWith("dc="));return cap(words(a))+(dc?` (DC ${dc.slice(3)})`:"");}const [f,n]=p.split("#").map(x=>x.trim());return n&&/^(rounds?|days?|hours?|minutes?)$/.test(n)?`${f} ${n}`:f;});
 if(/@\w+\[|\[\[/.test(s))W("macro",/.{0,20}(@\w+\[|\[\[).{0,60}/.exec(s)[0]);
 s=s.replace(/\r/g,"").replace(/\n+/g," ")
  .replace(/<table.*?<\/table>/gs,t=>"\n"+[...t.matchAll(/<tr.*?<\/tr>/gs)].map(r=>[...r[0].matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map(c=>c[1].replace(/<[^>]+>/g,"").trim()).join(" | ")).join("\n")+"\n")
  .replace(/<hr ?\/?>/g,"\n").replace(/<li[^>]*>(\s*<p>)?/g,"\n• ").replace(/<h\d[^>]*>/g,"\n").replace(/<(?:p|ul|ol|\/p|\/ul|\/ol|\/li|\/h\d|br ?\/?)[^>]*>/g,"\n")
  .replace(/(^|\n|• )(\s*)<strong>([^<]*?):?<\/strong>:?\s*/g,"$1$3: ").replace(/<[^>]+>/g,"")
  .replace(/&nbsp;/g," ").replace(/&mdash;/g,"—").replace(/&ndash;/g,"–").replace(/&rsquo;|&lsquo;/g,"'").replace(/&times;/g,"×").replace(/&quot;/g,'"').replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").replace(/\u2011/g,"-");
 if(/&\w+;/.test(s))W("entity",/&\w+;/.exec(s)[0]);
 return s.split("\n").map(l=>l.replace(/\s+/g," ").replace(/ ([.,;)])/g,"$1").trim()).filter(l=>l&&l!=="•"&&!/^[:.]$/.test(l)).join("\n");
}
// ---- dice
const addDice=(a,b,n)=>{const dice=new Map();let flat=0;for(const [s,k] of [[a,1],[b,n]])for(const m of s.replace(/\s/g,"").matchAll(/([+-]?)(?:(\d+)d(\d+)|(\d+))/g)){const g=(m[1]==="-"?-1:1)*k;if(m[3])dice.set(m[3],(dice.get(m[3])??0)+g*m[2]);else flat+=g*m[4];}
 return [...[...dice].map(([d,c])=>`${c}d${d}`),...(flat||!dice.size?[flat]:[])].join("+").replace(/\+-/g,"-");};
const mean=s=>[...s.matchAll(/([+-]?)(?:(\d+)d(\d+)|(\d+))/g)].reduce((n,m)=>n+(m[1]==="-"?-1:1)*(m[3]?m[2]*(+m[3]+1)/2:+m[4]),0);
const isDice=s=>/^\d+d\d+([+-]\d+)?$|^\d+$|^\d+d\d+(\+\d+d\d+)+([+-]\d+)?$/.test(s);
const known=t=>TYPES.includes(t)&&t!=="untyped";
const tidy=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined&&v!==""&&v!==null));
// ---- what it is to damage
const TAG={"cold-iron":"cold iron",silver:"silver",adamantine:"adamantine",holy:"holy",unholy:"unholy","area-damage":"area","splash-damage":"splash",spells:"spell",magical:"magic"};
const KIND=t=>t==="physical"?["bludgeoning","piercing","slashing"]:known(t)?[t]:TAG[t]?[TAG[t]]:null;
const listed=(xs)=>xs.map(x=>`${words(x.type).replace("all damage","all damage")} ${x.value}${x.exceptions?.length?` (except ${x.exceptions.map(y=>words(typeof y==="string"?y:y.label??"")).join(", ")}${x.doubleVs?.length?`; double against ${x.doubleVs.map(words).join(", ")}`:""})`:x.doubleVs?.length?` (double against ${x.doubleVs.map(words).join(", ")})`:""}`).join(", ");
// what its traits give, and what Foundry keeps inside an ability (not what has to be turned on)
const CONSTRUCT=["bleed","death-effects","disease","doomed","drained","fatigued","healing","nonlethal-attacks","paralyzed","poison","sickened","spirit","unconscious","vitality","void"],SWARM=["grabbed","prone","restrained"];
const SPECIAL={"PF2E.IWR.Custom.MagicalSilver":{label:"magical silver",tag:"silver"},"PF2E.IWR.Custom.MagicalBludgeoning":{label:"magical bludgeoning",tag:"bludgeoning"},"PF2E.IWR.Custom.AcidAndSpellsThatCauseRust":{label:"acid and spells that cause rust",tag:"acid"},"PF2E.IWR.Custom.WispVulnerabilities":{label:"force barrage, quandary, revealing light"}};
const always=p=>!p?.length||p.every(x=>typeof x==="object"&&(x.not||x.gte?.[0]==="hp-percent"));
function defenses(m){const a=m.system.attributes,t=m.system.traits.value,im=[...(a.immunities??[])],re=[...(a.resistances??[])],add=x=>{if(!im.some(y=>y.type===x.type))im.push(x);};
 if(t.includes("construct"))CONSTRUCT.forEach(type=>add({type}));if(t.includes("mindless"))add({type:"mental"});if(t.includes("swarm"))SWARM.forEach(type=>add({type}));
 for(const i of m.items)for(const r of i.system.rules??[]){if(r.key==="Immunity"&&r.mode==="remove"&&always(r.predicate)){const k=im.findIndex(y=>y.type===r.type);if(k>=0)im.splice(k,1);continue;}if(!["Immunity","Resistance"].includes(r.key)||r.mode==="remove"||r.type==="custom"||r.type==="immobilized"||!always(r.predicate))continue;
  const x={type:r.type,...(r.value?{value:r.value}:{}),...(r.exceptions?{exceptions:r.exceptions.map(e=>typeof e==="string"?e:SPECIAL[e.label]??(W("special",e.label),e))}:{}),...(r.doubleVs?{doubleVs:r.doubleVs}:{})};if(r.key==="Immunity")add(x);else re.push(x);}
 const once=new Map(im.map(x=>[x.type,x]));return {...a,immunities:[...once.values()].sort((x,y)=>x.type.localeCompare(y.type,"en")),resistances:re};}
function toDamage(a,name){
 const effects=[],group=(list,base)=>{const g=new Map();let all=0;for(const x of list??[]){
   const ex=(x.exceptions??[]).flatMap(y=>typeof y==="string"?KIND(y)??[]:y.tag?[y.tag]:[]),lost=(x.exceptions??[]).some(y=>typeof y==="string"?!KIND(y):!y.tag);
   if(x.type==="all-damage"&&base==="Resistance"){if(!all++)effects.push({name:"Resistance to all",params:{Value:x.value,...(ex.length?{Except:ex.join(", ")}:{})}});continue;}
   const k=KIND(x.type);if(!k){W(`${base} as text`,x.type);continue;}if(lost)W("exception as text",JSON.stringify(x.exceptions));
   const key=`${x.value}|${ex.join(", ")}`;g.set(key,[...(g.get(key)??[]),...k]);}
  [...g].forEach(([key,to],i)=>{const [v,ex]=key.split("|");if(i>1){W(`third ${base}`,name);return;}const text=[...new Set(to)].join(", ");if(text.length>60)W("long To",name);
   effects.push({name:i?`${base} 2`:base,params:{To:text,Value:+v,...(ex?{Except:ex}:{})}});});};
 group(a.weaknesses,"Weakness");group(a.resistances,"Resistance");
 const im=[...new Set((a.immunities??[]).flatMap(x=>x.exceptions?.length?[]:(known(x.type)||x.type==="physical")?KIND(x.type):[]))];
 if(im.length)effects.push({name:"Immunity",params:{To:im.join(", ")}});
 const heal=/(?:fast healing|regeneration) (\d+)/i.exec(a.hp.details??"");if(heal)effects.push({name:"Fast healing",params:{Amount:+heal[1]}});
 return effects;}
// ---- strikes
const distance=n=>{const k=`${n.toLocaleString("en-US")} ft`;if(!RANGES.has(k))W("range",k);return k;};
const traitWords=ts=>ts.map(t=>words(t).replace(/^(reach|thrown|volley|range increment) (\d+)$/,"$1 $2 feet").replace(/ b$/," B").replace(/ p$/," P").replace(/ s$/," S")).join(", ");
function strike(i){const s=i.system,t=s.traits.value,num=p=>{const x=t.find(y=>new RegExp(`^${p}-\\d+$`).test(y));return x&&+x.split("-").pop();},rolls=Object.values(s.damageRolls).map(d=>({dice:d.damage.replace(/\s/g,""),type:d.damageType,cat:d.category}));
 const ranged=!!s.range||num("thrown")!==undefined,main=rolls.filter(r=>!r.cat).sort((x,y)=>mean(y.dice)-mean(x.dice)),rest=rolls.filter(r=>r.cat),extra=main[1],plus=[];
 const f={"Attack with":ranged?"Ranged attack":t.includes("finesse")?"Finesse attack":"Melee attack",Bonus:s.bonus.value};
 if(main[0]){f.Damage=main[0].dice;f["Damage type"]=main[0].type;if(!isDice(f.Damage))W("dice",f.Damage);}
 if(extra){f["Extra damage"]=extra.dice;f["Extra type"]=extra.type;}
 for(const r of [...main.slice(2),...rest]){plus.push(`${r.dice} ${r.cat?`${r.cat} `:""}${r.type}`);if(r.cat==="persistent"&&r.type===f["Damage type"]&&EFFECTS.has(`persistent ${r.dice}`))f.Effect=`Persistent ${r.dice}`;}
 const deadly=t.map(x=>/^deadly-(\d*)d(\d+)$/.exec(x)).find(Boolean),fatal=t.map(x=>/^fatal-d(\d+)$/.exec(x)).find(Boolean);
 if(deadly)f["On a critical"]=`+${deadly[1]||1}d${deadly[2]}`;
 if(fatal&&f.Damage){const big=f.Damage.replace(/d\d+/,`d${fatal[1]}`);f["On a critical"]=`2*(${big})+1d${fatal[1]}`;}
 const tags=[...(t.includes("magical")?["magic"]:[]),...["cold-iron","silver","adamantine","holy","unholy"].filter(x=>t.includes(x)).map(x=>TAG[x])];if(tags.length)f["Counts as"]=tags.join(", ");
 const far=s.range?.increment??s.range?.max??num("thrown"),reach=num("reach");f.Range=ranged?distance(far):t.includes("reach")?distance(10):reach===undefined||reach===5?"Melee":distance(reach);
 const shown=[...(s.range?.increment?[`range increment ${far} feet`]:s.range?.max?[`range ${far} feet`]:[]),traitWords(t)].filter(Boolean).join(", ");if(shown)f.Traits=shown;
 const agile=t.includes("agile"),options=[{name:"2nd attack this turn",fields:{Bonus:agile?"-4":"-5"},max:1},{name:"3rd attack or later",fields:{Bonus:agile?"-8":"-10"},max:1}];
 for(const v of t.map(x=>/^versatile-(.+)$/.exec(x)).filter(Boolean)){const k={b:"bludgeoning",p:"piercing",s:"slashing"}[v[1]]??v[1];if(known(k))options.push({name:cap(k),fields:{"Damage type":k},max:1});}
 const two=t.map(x=>/^two-hand-d(\d+)$/.exec(x)).find(Boolean);if(two&&f.Damage)options.push({name:`Two hands (d${two[1]})`,fields:{Damage:f.Damage.replace(/d\d+/,`d${two[1]}`)},max:1});
 plus.push(...(s.attackEffects?.value??[]).map(x=>cap(words(x))));
 const desc=plain(s.description?.value??"");
 const text=[plus.length?`Plus ${plus.join(", ")}.`:"",desc].filter(Boolean).join("\n");
 return {label:i.name,...(text?{text}:{}),cells:tidy(f),action:{kind:"Strike",options}};}
// ---- abilities
const COST=n=>["Free action","Action","2 actions","3 actions"][n];
function ability(i){const s=i.system,raw=s.description?.value??"",full=plain(raw),lines=full.split("\n"),f={},kind=s.actionType.value;
 f.Actions=kind==="action"?COST(s.actions.value??1):kind==="reaction"?"Reaction":kind==="free"?"Free action":"No action";
 if(s.traits.value.length)f.Traits=traitWords(s.traits.value);
 const left=lines.filter(l=>{const m=/^(Trigger|Requirements?|Frequency): (.+)$/.exec(l);if(!m||m[2].length>500)return true;const k=m[1].replace(/^Requirement$/,"Requirements");if(f[k])return true;f[k]=m[2];return false;});
 if(!f.Frequency&&s.frequency)f.Frequency=`${{1:"once",2:"twice"}[s.frequency.max]??`${s.frequency.max} times`} per ${({PT1M:"minute",PT10M:"10 minutes",PT1H:"hour",PT24H:"day",day:"day",P1D:"day",round:"round",turn:"turn",P1W:"week",P1M:"month",P1Y:"year"})[s.frequency.per]??(W("freq",s.frequency.per),s.frequency.per)}`;
 if(left.length&&/^Effect: /.test(left[0])&&left.length)left[0]=cap(left[0].slice(8));
 const all=raw.replace(/@Localize\[([\w.]+)\]/g,(m,k)=>GLOSS[k.split(".").pop()]??"");
 const checks=[...all.matchAll(/@Check\[(?:type:)?(fortitude|reflex|will)\b([^\]]*)\]/g)],first=checks[0];
 const dmg=[...all.matchAll(/@Damage\[((?:[^\[\]]|\[[^\[\]]*\])*)\]/g)].flatMap(m=>dmgParts(m[1]));
 const area=/@Template\[(?:type:)?(\w+)\|distance:(\d+)/.exec(all);if(area)f.Area=`${area[2]}-foot ${area[1]}`;
 let basic=false;
 const poison=/^Saving Throw:|^Stage 1:/m.test(full);
 if(first){const dc=/dc:(\d+)/.exec(first[2])?.[1];basic=/\|basic/.test(first[2]);if(dc){f.Defense=(basic?"basic ":"")+SAVE[first[1]];f.DC=+dc;}}
 else{const dc=/\bDC (\d+)/.exec(full)?.[1],sv=/\b(basic )?(Fortitude|Reflex|Will) save/.exec(full);if(dc&&sv){basic=!!sv[1];f.Defense=(basic?"basic ":"")+sv[2];f.DC=+dc;}}
 const hurt=dmg.filter(x=>!x.kinds.includes("persistent")&&!x.kinds.includes("healing")&&!x.kinds.includes("splash")&&x.kinds.some(known)&&isDice(x.dice)),heal=dmg.find(x=>x.kinds.includes("healing")&&isDice(x.dice));
 if(hurt.length&&!poison&&(basic||!f.Defense&&kind!=="passive")){f.Damage=hurt[0].dice;f["Damage type"]=hurt[0].kinds.find(known);
  const one=/@Damage\[((?:[^\[\]]|\[[^\[\]]*\])*)\]/.exec(all),p=one&&dmgParts(one[1]);if(p?.length===2&&p.every(x=>x.kinds.some(known)&&isDice(x.dice)&&!x.kinds.includes("persistent"))&&p[0].dice===hurt[0].dice){f["Extra damage"]=p[1].dice;f["Extra type"]=p[1].kinds.find(known);}}
 if(heal&&!f.Defense)f.Healing=heal.dice;
 // what a failed save leaves, when it's a single condition of the table's
 const fail=/^Failure: (.+)$/m.exec(full)?.[1];
 if(fail&&f.Defense&&!basic){const hit=[...fail.matchAll(/\b(blinded|clumsy|confused|controlled|dazzled|deafened|doomed|drained|enfeebled|fascinated|fatigued|fleeing|frightened|grabbed|immobilized|off-guard|paralyzed|petrified|prone|restrained|sickened|slowed|stunned|stupefied|unconscious)\b(?: (\d))?/gi)].map(m=>[m[1].toLowerCase(),m[2]]);
  if(new Set(hit.map(x=>x[0])).size===1){const [n,v]=hit[0],name=/^(slowed|stunned)$/.test(n)?v&&+v<4&&`${cap(n)} ${v}`:cap(n);if(name&&EFFECTS.has(name.toLowerCase())){f.Effect=name;if(v&&!/ \d/.test(name))f.Value=+v;}}}
 const uses=/^(once|twice) per (day|round)$/i.exec(f.Frequency??"");
 const text=left.join("\n");if(text.length>4000)W("long text",i.name);
 return {where:kind==="action"?"Actions":kind==="passive"?"Abilities":"Reactions",order:s.category,entry:{label:i.name.slice(0,80),...(text?{text}:{}),cells:tidy(f),...(uses?{action:{kind:"Creature ability",uses:{n:uses[1].toLowerCase()==="once"?1:2,per:uses[2].toLowerCase()}}}:{})}};}
// ---- spells
const NOTE=/ \(([^()]*)\)/g;
function spell(i,entry,level,primary){const s=i.system,notes=[...i.name.matchAll(NOTE)].map(m=>m[1]).join(", "),name=i.name.replace(NOTE,"").trim(),known=lib.get(name.toLowerCase()),pub=s.publication?.title??"";
 const traits=s.traits.value,cantrip=traits.includes("cantrip"),focus=traits.includes("focus"),ritual=!!s.ritual,base=s.level.value,rank=cantrip||(focus&&!s.location.heightenedLevel)?Math.max(1,Math.ceil(level/2)):Math.max(base,s.location.heightenedLevel??base);
 let f={},text="",options=[];
 if(known){const k=known.action.fields;f={...k};text=known.text??"";delete f.Traditions;
  const up=(known.action.options??[]),step=up.find(o=>/^Higher slot \(\+\d\)$/.test(o.name)),n=step&&!cantrip?Math.floor((rank-(k.Rank??base))/+/\d/.exec(step.name)[0]):0;
  if(step?.dice&&n>0)for(const x of ["Hit damage","Damage","Healing"])if(f[x]){if(isDice(f[x].replace(/\s/g,"")))f[x]=addDice(f[x],step.dice,n);else W("not heightened",`${name}: ${f[x]}`);break;}
  const two=up.find(o=>o.name==="2 actions");if(two)options=[{...two,dice:`+${8*rank}`}];}
 else{W("not in library",`${name} [${pub}]`);const ours=/Monster Core|Player Core$/.test(pub)&&s.publication.license==="ORC";text=ours?plain(s.description?.value??""):`This spell isn't in the library: see ${pub==="Pathfinder Player Core 2"?"Player Core 2":"its own book"}.`;
  const t=s.time?.value??"";f={Actions:/^[123]$/.test(t)?COST(+t):t==="reaction"?"Reaction":undefined,Targets:s.target?.value||undefined,Duration:s.duration?.value||undefined,Traits:traits.join(", ")};const r=/^(\d+) feet$/.exec(s.range?.value??"");if(r&&RANGES.has(`${r[1]} ft`))f.Range=`${r[1]} ft`;else if(s.range?.value==="touch")f.Range="Touch";
  if(s.area?.value)f.Area=`${s.area.value}-foot ${s.area.type}`;
  if(ours&&s.defense?.save)f.Defense=(s.defense.save.basic?"basic ":"")+SAVE[s.defense.save.statistic];
  const d=Object.values(s.damage??{})[0];if(ours&&d&&isDice(d.formula)){const k=s.heightening?.type==="interval"&&Object.values(s.heightening.damage??{})[0];f.Damage=k?addDice(d.formula,k,Math.floor((rank-base)/s.heightening.interval)):d.formula;f["Damage type"]=d.type;}}
 f.Rank=rank;delete f.Slot;delete f.Type;delete f.Traits;
 const mode=entry?.system.prepared.value??(ritual?"ritual":"innate"),free=cantrip||ritual||/at will|constant/i.test(notes),uses=[];
 if(focus&&!cantrip&&mode==="focus")f.Slot="Focus Points";else if(mode==="spontaneous"&&!cantrip)f.Slot=`Slot ${rank}`;
 const dc=entry?.system.spelldc?.dc,atk=entry?.system.spelldc?.value;
 if(dc&&dc!==primary.dc)f.DC=dc;if(ritual&&i.ritualDc)f.DC=i.ritualDc;
 if(f.Attack&&atk&&atk!==primary.attack)f.Attack=sign(atk);
 let times=0;if(!free&&!f.Slot&&!/\bcoven\b/i.test(entry?.name??"")){if(mode==="prepared"){for(const v of Object.values(entry.system.slots??{}))for(const p of v.prepared??[])if(p.id===i._id)times++;times||=1;}else times=s.location.uses?.max??1;}
 if(!Number.isFinite(f.Value))delete f.Value;
 return {rank:cantrip?0:rank,name,notes:[cantrip?"cantrip":"",notes.toLowerCase()].filter(Boolean).join(", "),entry:{label:name,...(text?{text}:{}),cells:tidy(f),...(times||options.length?{action:{kind:"Spell",...(times?{uses:{n:times,per:"day"}}:{}),...(options.length?{options}:{})}}:{})}};}
// ---- a creature
function creature(m,id){const s=m.system,a=defenses(m),level=s.details.level.value,size=SIZE[s.traits.size.value],by=t=>m.items.filter(i=>i.type===t).sort((x,y)=>(x.sort??0)-(y.sort??0));
 const entries=by("spellcastingEntry"),top=entries.filter(e=>e.system.spelldc?.dc).sort((x,y)=>y.system.spelldc.dc-x.system.spelldc.dc)[0],primary={dc:top?.system.spelldc.dc??10,attack:top?.system.spelldc.value??0};
 const more=[],row=(label,v)=>v&&more.push({label,value:v});
 if(a.hardness?.value)more.push({label:"Hardness",value:a.hardness.value});
 row("Immunities",(a.immunities??[]).map(x=>words(x.type)+(x.exceptions?.length?` (except ${x.exceptions.map(y=>words(typeof y==="string"?y:y.label)).join(", ")})`:"")).join(", "));row("Weaknesses",listed(a.weaknesses??[]));row("Resistances",listed(a.resistances??[]));row("All saves",a.allSaves?.value);
 const others=(a.speed.otherSpeeds??[]).map(x=>`${x.type} ${x.value} feet`).join(", "),best=a.speed.value||Math.max(0,...(a.speed.otherSpeeds??[]).map(x=>x.value));
 const senses=[s.perception.details,...(s.perception.senses??[]).map(x=>`${words(x.type)}${x.acuity&&x.acuity!=="precise"?` (${x.acuity})`:""}${x.range?` ${x.range} feet`:""}`)].filter(Boolean).join(", ");
 const lang=[...(s.details.languages.value??[]).map(l=>cap(words(l))),s.details.languages.details].filter(Boolean).join(", ");
 const rarity=s.traits.rarity!=="common"?cap(s.traits.rarity):"",traits=s.traits.value.map(t=>cap(words(t)));
 const init=s.initiative?.statistic??"perception";
 const sheetSections=[
  C.top({level,size,traits:[rarity,...traits].filter(Boolean).join(", "),languages:lang}),
  C.attributes(["str","dex","con","int","wis","cha"].map(k=>s.abilities[k].mod)),
  C.senses({perception:sign(s.perception.mod),initiative:`+%${cap(init)}`,senses}),
  C.defenses({hp:a.hp.max,hpText:a.hp.details,ac:a.ac.value,acText:a.ac.details,speed:best,speedText:[a.speed.details,others].filter(Boolean).join("; "),saves:["fortitude","reflex","will"].map(k=>sign(s.saves[k].value)),saveText:["fortitude","reflex","will"].map(k=>s.saves[k].saveDetail),more})];
 const skills=[...Object.entries(s.skills??{}).map(([k,v])=>({label:cap(words(k)),roll:sign(v.base),...(v.special?.length?{text:v.special.map(x=>`${sign(x.base)} ${x.label}`).join("; ")}:v.note?{text:plain(v.note)}:{})})),...by("lore").map(l=>({label:/lore/i.test(l.name)?l.name:`${l.name} Lore`,roll:sign(l.system.mod?.value??0)}))];
 if(skills.length)sheetSections.push(C.skills(skills));
 const names=new Set(),own=e=>{let n=e.label,k=2;while(names.has(n.toLowerCase()))n=`${e.label} (${k++})`;names.add(n.toLowerCase());return {...e,label:n};};
 const strikes=by("melee").map(strike);for(const x of strikes)if(strikes.some(y=>y!==x&&y.label===x.label)&&x.cells["Attack with"]==="Ranged attack"&&strikes.some(y=>y.label===x.label&&y.cells["Attack with"]!=="Ranged attack"))x.label+=" (thrown)";
 if(strikes.length)sheetSections.push(C.list("Strikes","Main","Strike",strikes.map(own),strikeF));
 const abilities=by("action").filter(x=>!(a.allSaves?.value&&!x.system.description.value&&/^\+\d status to all saves/i.test(x.name))).map(ability);
 for(const [t,fs] of [["Actions",abilityF],["Reactions",abilityF],["Abilities",passiveF]]){const here=abilities.filter(x=>x.where===t).map(x=>own(x.entry));
  for(const x of here)if(t==="Abilities"){delete x.cells.Actions;for(const k of ["Trigger","Requirements","Frequency"])if(x.cells[k]){x.text=`${k}: ${x.cells[k]}\n${x.text??""}`.trim();delete x.cells[k];}}
  if(here.length)sheetSections.push(C.list(t,"Main","Creature ability",here,fs));}
 sheetSections.push(C.strikeBonus(),C.attacks({attack:sign(primary.attack),dc:primary.dc}));
 // spells: a section for each of its ways to cast
 const slots=new Map();
  const spells=by("spell");
 const groups=[...entries.map(e=>[e.name,e,spells.filter(x=>x.system.location?.value===e._id)]),["Rituals",null,spells.filter(x=>!entries.some(e=>e._id===x.system.location?.value)).map(x=>({...x,ritualDc:s.spellcasting?.rituals?.dc}))]];
 const spellSections=[];
 for(const [title,e,list] of groups){if(!list.length)continue;
  if(e?.system.prepared.value==="spontaneous")for(const [k,v] of Object.entries(e.system.slots??{})){const n=+k.slice(4);if(n&&+v.max)slots.set(`Slot ${n}`,(slots.get(`Slot ${n}`)??0)+ +v.max);}
  if(list.some(x=>!x.system.ritual)&&!e)W("spell with no entry",m.name);
  const made=list.map(x=>spell(x,e,level,primary)).sort((x,y)=>y.rank-x.rank||x.name.localeCompare(y.name,"en"));
  const rows=made.map(x=>{const twice=made.some(y=>y!==x&&y.name===x.name);return own({...x.entry,label:`${x.name}${x.notes||twice?` (${[x.notes,twice?`rank ${x.entry.cells.Rank}`:""].filter(Boolean).join(", ")})`:""}`.slice(0,80)});});
  let n=title.trim(),k=2;while(spellSections.some(z=>z.title===n))n=`${title.trim()} ${k++}`;
  spellSections.push(C.list(n,"Spells","Spell",rows,creatureSpellF));}
 if(spellSections.some(z=>z.entries.some(e=>e.cells?.Slot==="Focus Points")))slots.set("Focus Points",s.resources?.focus?.max||1);
 if(slots.size)sheetSections.push(C.slots([...slots].sort((x,y)=>x[0].localeCompare(y[0],"en",{numeric:true})).map(([label,v])=>({label,value:v,max:v}))));
 sheetSections.push(...spellSections);
 const gear=["weapon","armor","shield","equipment","consumable","ammo","treasure","backpack"].flatMap(by).map(i=>i.name+((i.system.quantity??1)>1?` (${i.system.quantity})`:""));
 const effects=toDamage(a,m.name);
 return {id,name:m.name,size,keywords:[...new Set([...traits,size,`Level ${level}`,...(rarity?[rarity]:[])])],...(effects.length?{effects}:{}),
  sheet:{format:"criticaltable-sheet",name:m.name,system:system.name,...(gear.length?{notes:`Items: ${[...new Set(gear)].join(", ")}.`}:{}),sections:sheetSections}};}
const OWN=[[/(Religious Symbol) of [A-Z][\w-]+/g,"$1"],[/, like Desna, Magdh, or Pharasma,/g,""],[/invokes Droskar's name/g,"invokes their god's name"],[/ \(such as a dagger for an ex-Pharasmin herexen\)/g,""]],SKIP=["Treerazer"];
const HEADS="each head: 15 HP, immune to area damage, weakness to slashing 5";
const files=readdirSync(dir).filter(f=>f.startsWith("pathfinder-monster-core__")),pick=only?.split("|");
const monsters=[];
for(const f of files){let m=read(f);if(SKIP.includes(m.name))continue;if(pick&&!pick.includes(m.name))continue;const p=m.system.details.publication;if(p.license!=="ORC"){W("not ORC",m.name);continue;}let s=JSON.stringify(m);for(const [a,b] of OWN)s=s.replace(a,b);m=JSON.parse(s);if(m.name==="Hydra")m.system.attributes.hp.details=`${m.system.attributes.hp.details}; ${HEADS}`;monsters.push(creature(m,f.replace("pathfinder-monster-core__","").replace(".json","")));}
monsters.sort((a,b)=>a.name.localeCompare(b.name,"en"));
let credits="";try{credits=readFileSync(new URL("./credits.txt",import.meta.url),"utf8").trim();}catch{}
const head={format:"criticaltable-bestiary",version:1,name:"Pathfinder Monster Core",system:system.name,credits};
const text=`${JSON.stringify(head).slice(0,-1)},"monsters":[\n${monsters.map(m=>JSON.stringify(m)).join(",\n")}\n]}\n`;JSON.parse(text);writeFileSync(out,text);
for(const k in warn)console.log(k,warn[k].size,[...warn[k]].slice(0,14).join(" ; ").slice(0,700));
console.log(monsters.length,"monsters",(Buffer.byteLength(text)/1e6).toFixed(2),"MB");

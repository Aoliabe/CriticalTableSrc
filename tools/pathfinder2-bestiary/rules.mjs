// The table's side of the file: rolls, turns, resources, conditions, targets, lists, kinds and the sheets
export const SAVES=["Fortitude","Reflex","Will"];
export const SKILLS={Acrobatics:"DEX",Arcana:"INT",Athletics:"STR",Crafting:"INT",Deception:"CHA",Diplomacy:"CHA",Intimidation:"CHA",Medicine:"WIS",Nature:"WIS",Occultism:"INT",Performance:"CHA",Religion:"WIS",Society:"INT",Stealth:"DEX",Survival:"WIS",Thievery:"DEX"};
export const ATTRS=["STR","DEX","CON","INT","WIS","CHA"];
export const TYPES=["bludgeoning","piercing","slashing","acid","cold","electricity","fire","sonic","force","vitality","void","spirit","mental","poison","bleed","untyped"];
export const WEAPONS=["Unarmed attacks","Simple weapons","Martial weapons","Advanced weapons"];
export const ARMORS=["Unarmored defense","Light armor","Medium armor","Heavy armor"];
const mod=(rollable,value,more={})=>({rollable,value,...more});
const wh=(resource,value)=>({resource,value,when:"while"});
const all=v=>[mod("Attack rolls",v),mod("Saving throws",v),mod("Skills",v),mod("Perception",v)];
const V=[{name:"Value",default:1}];
const cond=(name,o={})=>({name,mods:[],...o,tags:["Condition",...(o.tags??[])]});
const N="-%Value";
const noActs=[{part:"Action",value:0,set:true},{part:"Reaction",value:0,set:true}];
const count=(name,o)=>cond(name,{params:V,count:"Value",...o});
const persistent=(d)=>({name:`Persistent ${d}`,mods:[],params:[{name:"Damage type",text:"bleed"}],res:[{resource:"HP",value:/d/.test(d)?`-${d}`:-d,when:"turn",type:"%{Damage type}"}],turnRoll:{dice:"1d20",ends:15},tags:["Persistent damage"]});
export const effects=[
 cond("Blinded",{mods:[mod("Perception",-4)],miss:{by:50},immune:["Dazzled"]}),
 count("Clumsy",{mods:[mod("Ranged attack",N),mod("Finesse attack",N),mod("Reflex",N),mod("Acrobatics",N),mod("Stealth",N),mod("Thievery",N)],res:[wh("AC",N)]}),
 cond("Concealed",{miss:{at:20}}),
 cond("Confused",{includes:["Off-guard"],turn:[{part:"Reaction",value:0,set:true}]}),
 cond("Controlled"),
 cond("Dazzled",{miss:{by:20}}),
 cond("Deafened",{mods:[mod("Initiative",-2)]}),
 count("Doomed",{}),
 count("Drained",{params:[{name:"Value",default:1},{name:"Its level",default:1}],mods:[mod("Fortitude",N)],res:[{resource:"HP",value:"-%Value*%{Its level}",when:"while",part:"both"}]}),
 count("Dying",{includes:["Unconscious"]}),
 cond("Encumbered",{includes:["Clumsy"],res:[wh("Speed",-10)]}),
 count("Enfeebled",{mods:[mod("Melee attack",N),mod("Athletics",N)]}),
 cond("Fascinated",{mods:[mod("Perception",-2),mod("Skills",-2)]}),
 cond("Fatigued",{mods:[mod("Saving throws",-1)],res:[wh("AC",-1)]}),
 cond("Fleeing"),
 count("Frightened",{mods:all(N),res:[wh("AC",N)],on:[{when:"end",count:-1}]}),
 cond("Grabbed",{includes:["Off-guard","Immobilized"]}),
 cond("Hidden",{miss:{at:50}}),
 cond("Immobilized",{turn:[{part:"Move",value:-9}]}),
 cond("Invisible",{miss:{at:50}}),
 cond("Off-guard",{res:[wh("AC",-2)]}),
 cond("Paralyzed",{includes:["Off-guard"],turn:noActs}),
 cond("Petrified",{turn:noActs}),
 cond("Prone",{mods:[mod("Attack rolls",-2)],includes:["Off-guard"]}),
 cond("Quickened",{turn:[{part:"Action",value:1}]}),
 cond("Restrained",{includes:["Off-guard","Immobilized"]}),
 count("Sickened",{mods:all(N),res:[wh("AC",N)]}),
 ...[1,2,3].map(n=>cond(`Slowed ${n}`,{group:"Slowed",turn:[{part:"Action",value:-n}]})),
 ...[1,2,3].map(n=>cond(`Stunned ${n}`,{group:"Stunned",turn:[{part:"Action",value:-n},{part:"Reaction",value:0,set:true}],on:[{when:"end",end:true}]})),
 count("Stupefied",{mods:["Spell attack","Will","Arcana","Crafting","Occultism","Society","Medicine","Nature","Religion","Survival","Perception","Deception","Diplomacy","Intimidation","Performance"].map(s=>mod(s,N))}),
 cond("Unconscious",{includes:["Blinded","Off-guard","Prone"],mods:[mod("Reflex",-4)],res:[wh("AC",-4)],turn:noActs}),
 cond("Undetected",{miss:{at:50}}),
 count("Wounded",{}),
 ...["1","2","5","10","1d4","1d6","1d8","1d10","1d12","2d4","2d6","2d8","2d10","3d6","3d8","4d6","4d8","5d6","6d6"].map(persistent),
 {name:"Persistent amount",mods:[],params:[{name:"Amount",default:5},{name:"Damage type",text:"bleed"}],res:[{resource:"HP",value:"-%Amount",when:"turn",type:"%{Damage type}"}],turnRoll:{dice:"1d20",ends:15},tags:["Persistent damage"]},
 // what creatures and spells are to damage
 {name:"Weakness",mods:[],params:[{name:"To",text:"fire"},{name:"Value",default:5}]},
 {name:"Weakness 2",mods:[],params:[{name:"To",text:"cold iron"},{name:"Value",default:5}]},
 {name:"Resistance",mods:[],params:[{name:"To",text:"fire"},{name:"Value",default:5},{name:"Except",text:"none"}]},
 {name:"Resistance 2",mods:[],params:[{name:"To",text:"cold"},{name:"Value",default:5},{name:"Except",text:"none"}]},
 {name:"Resistance to all",mods:[],params:[{name:"Value",default:5},{name:"Except",text:"none"}]},
 {name:"Immunity",mods:[],params:[{name:"To",text:"fire"}]},
 {name:"Fast healing",mods:[],params:[{name:"Amount",default:5}],start:true,res:[{resource:"HP",value:"%Amount",when:"turn"}]},
 // what actions and spells put on
 {name:"Raised shield",mods:[],params:[{name:"Shield AC",default:2}],duration:"1",res:[wh("AC","%{Shield AC}")]},
 {name:"Cover",mods:[mod("Reflex",2),mod("Stealth",2)],res:[wh("AC",2)],group:"Cover"},
 {name:"Lesser cover",mods:[],res:[wh("AC",1)],group:"Cover"},
 {name:"Greater cover",mods:[mod("Reflex",4),mod("Stealth",4)],res:[wh("AC",4)],group:"Cover"},
 {name:"Shield",mods:[],duration:"1",res:[wh("AC",1)],tags:["Magic"]},
 {name:"Guidance",mods:all(1),duration:"1",group:"Status bonus",tags:["Magic"]},
 {name:"Bless",mods:[mod("Attack rolls",1)],duration:"10",group:"Status bonus",tags:["Magic"]},
 {name:"Bane",mods:[mod("Attack rolls",-1)],duration:"10",group:"Status penalty",tags:["Magic"]},
 {name:"Heroism",mods:all("%Value"),params:V,duration:"scene",group:"Status bonus",tags:["Magic"]},
 {name:"Courageous Anthem",mods:[mod("Attack rolls",1),mod("Damage rolls",1)],duration:"1",group:"Status bonus",tags:["Magic"]},
 {name:"Rallying Anthem",mods:[mod("Saving throws",1)],res:[wh("AC",1)],duration:"1",group:"Status bonus",tags:["Magic"]},
 {name:"Haste",mods:[],includes:["Quickened"],duration:"10",tags:["Magic"]},
 {name:"Protection",mods:[mod("Saving throws",1)],res:[wh("AC",1)],duration:"10",group:"Status bonus",tags:["Magic"]},
 {name:"Mystic Armor",mods:[],res:[wh("AC",1)],duration:"scene",tags:["Magic"]},
 {name:"Mirror Image",mods:[],params:[{name:"Images",default:3}],count:"Images",on:[{when:"missed",count:-1}],duration:"10",tags:["Magic"]},
 {name:"Blur",mods:[],includes:["Concealed"],duration:"10",tags:["Magic"]},
 {name:"Invisibility",mods:[],includes:["Invisible"],duration:"scene",tags:["Magic"]},
 {name:"Light",mods:[],duration:"scene",light:{level:"normal",range:20,color:"#fff3c4",strength:1},tags:["Magic"]},
 {name:"Darkness",mods:[],duration:"10",light:{level:"dark",range:20,strength:2},tags:["Magic"]},
 {name:"Torch",mods:[],duration:"scene",light:{level:"normal",range:20,color:"#ffb74d"}},
 {name:"Darkvision",mods:[],duration:"scene",vision:{twilight:120,dark:120},tags:["Magic"]},
 {name:"Enlarge",mods:[],size:1,duration:"50",includes:["Clumsy"],tags:["Magic"]},
 {name:"Fly",mods:[],duration:"50",tags:["Magic"]},
 {name:"Rage",mods:[],duration:"10"},
 {name:"Hunted prey",mods:[],duration:"scene"},
];
const color=["#1e88e5","#3949ab","#5e35b1","#00897b","#00acc1","#039be5","#7cb342","#c0ca33","#f4511e","#8e24aa"];
const pc={for:["pc"]};
export const resources=[
 {name:"HP",color:"#e53935",kind:"bar",target:true,pinned:true},
 {name:"Temp HP",color:"#fdd835",kind:"bar",target:true},
 {name:"AC",color:"#43a047",kind:"value",pinned:true},
 {name:"Speed",color:"#4caf50",kind:"value"},
 {name:"Hero Points",color:"#ffb300",kind:"bar",...pc},
 {name:"Focus Points",color:"#00838f",kind:"bar"},
 ...color.map((c,i)=>({name:`Slot ${i+1}`,color:c,kind:"bar"})),
 {name:"Divine Font",color:"#fbc02d",kind:"bar",...pc},
];
const opt=(name,cells)=>({name,...(cells?{cells}:{})});
const act=(name,n)=>({name,turn:{takes:n?[{name:"Action",n}]:[]}});
export const lists=[
 {name:"Actions",options:[{name:"Action",value:3},{name:"Move",value:0,turn:{role:"move",or:"Action"}},{name:"Reaction",value:1,turn:{role:"reaction"}},act("2 actions",2),act("3 actions",3),act("1 to 2 actions",1),act("1 to 3 actions",1),act("2 to 3 actions",2),act("Free action",0),act("No action",0),act("1 minute",0),act("10 minutes",0),act("1 hour",0),act("1 day",0),act("3 days",0)]},
 {name:"Saving throws",columns:[{name:"Attribute",kind:"text"}],missing:"%Attribute",options:[opt("Fortitude",{Attribute:"CON"}),opt("Reflex",{Attribute:"DEX"}),opt("Will",{Attribute:"WIS"})]},
 {name:"Skills",columns:[{name:"Attribute",kind:"text"}],missing:"%Attribute",options:Object.entries(SKILLS).map(([n,a])=>opt(n,{Attribute:a}))},
 {name:"Save",columns:[{name:"Save",kind:"save"},{name:"On a success",kind:"outcome"}],options:[opt("None"),...SAVES.map(s=>opt(`basic ${s}`,{Save:s,"On a success":"half"})),...SAVES.map(s=>opt(s,{Save:s,"On a success":"none"}))]},
 {name:"Slot",options:[...Array.from({length:10},(_,i)=>({name:`Slot ${i+1}`,value:i+1})),opt("Focus Points"),opt("Divine Font")]},
 {name:"Range",options:[["Melee",5],["Self",0],["Touch",5],...[5,10,15,20,25,30,40,50,60,70,75,80,90,100,120,140,150,500,800,1000].map(n=>[`${n.toLocaleString("en-US")} ft`,n]),["0 ft",0],["Planetary"],["Interplanar"],["Unlimited"],["Varies"]].map(([name,value])=>({name,...(value===undefined?{}:{value})}))},
 {name:"Weapon category",options:WEAPONS.map(n=>opt(n))},
 {name:"Armor category",options:ARMORS.map(n=>opt(n))},
 {name:"Weapon group",options:["Axe","Bomb","Bow","Brawling","Club","Crossbow","Dart","Flail","Hammer","Knife","Pick","Polearm","Shield","Sling","Spear","Sword"].map(n=>opt(n))},
 {name:"Armor group",options:["Cloth","Leather","Chain","Composite","Plate"].map(n=>opt(n))},
 {name:"Hands",options:["1","1+","2"].map(n=>opt(n))},
 {name:"Tradition",options:["Arcane","Divine","Occult","Primal"].map(n=>opt(n))},
 {name:"Spell type",options:["Spell","Cantrip","Focus spell","Focus cantrip","Ritual"].map(n=>opt(n))},
 {name:"Item type",options:["Gear","Alchemical","Consumable","Magic","Assistive","Service","Animal","Ammunition"].map(n=>opt(n))},
 {name:"Size",options:[["Tiny",0.5],["Small",1],["Medium",1],["Large",2],["Huge",3],["Gargantuan",4]].map(([name,value])=>({name,value}))},
];
const f=(name,type="text",more={})=>({name,type,...more});
const ch=(name,list,more={})=>f(name,"choice",{list,...more});
export const kinds=[
 {name:"Weapon",fields:[ch("Attack with","@attacks",{default:"Melee attack"}),ch("Category","Weapon category",{default:"Simple weapons"}),f("Bonus","number",{default:"0"}),f("Dice","number",{default:"1"}),f("Damage","formula"),ch("Damage type","@damage",{role:"type"}),f("Extra damage","formula"),ch("Extra type","@damage"),f("On a critical","formula"),f("Counts as"),ch("Range","Range",{default:"Melee",role:"range"}),f("Reload"),ch("Hands","Hands"),ch("Group","Weapon group"),f("Traits"),f("Bulk","number"),f("Price"),ch("Effect","@effects")],
  costs:[],steps:[{do:"atk",hit:"%{Attack with}+%{Category}+%Bonus",dice:"%Damage+%{Weapon specialization}",extra:"%{Extra damage}",extraType:"%{Extra type}",critDamage:"%{On a critical}",tags:"%{Counts as}",effect:"%Effect"}],mods:[{kind:"Rune",field:"Fits",is:"Weapon"}]},
 {name:"Armor",check:true,fields:[ch("Category","Armor category"),f("AC bonus","text"),f("Dex cap","number"),f("Check penalty","text"),f("Speed penalty","text"),f("Strength","number"),ch("Group","Armor group"),f("Traits"),f("Bulk","number"),f("Price")],costs:[],steps:[],mods:[{kind:"Rune",field:"Fits",is:"Armor"}]},
 {name:"Shield",fields:[ch("Actions","Actions",{default:"Action"}),f("Shield AC","number",{default:"2"}),f("Hardness","number"),f("HP (BT)","text"),f("Bulk","number"),f("Price"),ch("Effect","@effects",{default:"Raised shield"})],costs:[],steps:[{do:"effect",effect:"%Effect",label:"Raise a Shield"}]},
 {name:"Spell",fields:[f("Rank","number"),ch("Type","Spell type"),ch("Slot","Slot"),ch("Actions","Actions"),f("Traditions"),f("Traits"),ch("Range","Range",{role:"range"}),f("Area"),f("Targets"),f("Duration","text",{role:"duration"}),ch("Defense","Save",{role:"save"}),f("DC","formula",{default:"%{Spell DC}",role:"dc"}),ch("Attack","@attacks"),f("Hit damage","formula"),f("Damage","formula"),ch("Damage type","@damage",{role:"type"}),f("Healing","formula"),ch("Effect","@effects"),f("Value","number")],
  costs:[{resource:"%Slot",formula:"1"}],steps:[{do:"atk",hit:"%Attack",dice:"%{Hit damage}",tags:"spell, magic"},{do:"atk",dice:"%Damage",tags:"spell, magic"},{do:"heal",dice:"%Healing"},{do:"effect",effect:"%Effect",label:"%Effect"}]},
 {name:"Feature",fields:[ch("Actions","Actions",{default:"No action"}),f("Level","number"),f("Traits"),f("Prerequisites"),f("Trigger"),f("Requirements"),f("Frequency"),f("Healing","formula"),f("Damage","formula"),ch("Damage type","@damage",{role:"type"}),ch("Effect","@effects"),f("Value","number"),f("Says")],costs:[],steps:[{do:"heal",dice:"%Healing"},{do:"atk",dice:"%Damage"},{do:"effect",effect:"%Effect",label:"%Effect"},{do:"say",label:"%Says"}]},
 {name:"Item",fields:[ch("Type","Item type",{default:"Gear"}),f("Level","number"),f("Price"),f("Bulk","number"),f("Hands"),ch("Actions","Actions"),f("Healing","formula"),f("Damage","formula"),ch("Damage type","@damage",{role:"type"}),ch("Defense","Save",{role:"save"}),f("DC","formula",{role:"dc"}),ch("Effect","@effects")],costs:[],steps:[{do:"heal",dice:"%Healing"},{do:"atk",dice:"%Damage"},{do:"effect",effect:"%Effect",label:"%Effect"}]},
 {name:"Rune",fields:[f("Level","number"),f("Price"),f("Fits")],costs:[],steps:[]},
 // a creature's: its numbers are whole, as its stat block gives them
 {name:"Strike",fields:[ch("Attack with","@attacks",{default:"Melee attack"}),f("Bonus","number",{default:"0"}),f("Damage","formula"),ch("Damage type","@damage",{role:"type"}),f("Extra damage","formula"),ch("Extra type","@damage"),f("On a critical","formula"),f("Counts as"),ch("Range","Range",{default:"Melee",role:"range"}),f("Traits"),ch("Effect","@effects"),f("Value","number")],
  costs:[],steps:[{do:"atk",hit:"%{Attack with}+%Bonus",dice:"%Damage",extra:"%{Extra damage}",extraType:"%{Extra type}",critDamage:"%{On a critical}",tags:"%{Counts as}",effect:"%Effect"}]},
 {name:"Creature ability",fields:[ch("Actions","Actions",{default:"No action"}),f("Traits"),f("Trigger"),f("Requirements"),f("Frequency"),f("Area"),ch("Defense","Save",{role:"save"}),f("DC","formula",{role:"dc"}),f("Damage","formula"),ch("Damage type","@damage",{role:"type"}),f("Extra damage","formula"),ch("Extra type","@damage"),f("Healing","formula"),ch("Effect","@effects"),f("Value","number")],
  costs:[],steps:[{do:"atk",dice:"%Damage",extra:"%{Extra damage}",extraType:"%{Extra type}"},{do:"heal",dice:"%Healing"},{do:"effect",effect:"%Effect",label:"%Effect"}]},
];
// ---- the sheets
const RANKS=["expert","master","legendary"];
const prof=(attr,item=false)=>[...(attr?[{label:attr.label??attr,of:attr.of??attr}]:[]),{label:"trained",value:"=2+%Level",check:true},...RANKS.map(r=>({label:r,value:"=2",check:true})),...(item?[{label:"item",value:0}]:[])];
const field=(kind,names)=>names.map(n=>{const x=kinds.find(k=>k.name===kind).fields.find(y=>y.name===n);return {name:n,type:x.type==="formula"?"text":x.type,...(x.list?{list:x.list,options:[]}:{}),...(n==="Bulk"&&kind!=="Item"?{total:"all"}:{})};});
const sec=(title,tab,columns,width,entries,more={})=>({title,tab,columns,look:{width},...more,entries});
const add=(title,tab,kind,names)=>sec(title,tab,1,12,[],{addable:true,kind,fields:field(kind,names)});
const spellF=["Slot","Actions","Range","Area","Targets","Duration","Defense","Attack","Hit damage","Damage","Damage type","Healing","Effect","Value"];
const featF=["Actions","Level","Traits","Trigger","Frequency","Healing","Damage","Damage type","Effect","Says"];
const weaponF=["Attack with","Category","Bonus","Dice","Damage","Damage type","Extra damage","Extra type","On a critical","Counts as","Range","Reload","Hands","Group","Traits","Effect","Bulk"];
const e=(label,value,text)=>({label,value,...(text?{text}:{})});
const attributes=sec("Attributes","Main",3,6,ATTRS.map(a=>({label:a,value:0})));
const attacks=sec("Attacks","Combat",1,6,[{label:"Melee attack",roll:"+%STR"},{label:"Ranged attack",roll:"+%DEX"},{label:"Finesse attack",roll:"+max(%STR,%DEX)"},e("Weapon specialization",0,"Extra damage of your weapons and unarmed attacks.")]);
const hero=[
 sec("Character","Main",2,12,[e("Class",""),e("Level",1),e("Ancestry",""),e("Heritage",""),e("Background",""),e("Size","Medium"),e("Traits",""),e("Experience",0)]),
 attributes,
 sec("From class and ancestry","Main",1,6,[e("Ancestry HP",0),e("Class HP",0,"Each level gives this much plus your Constitution."),e("Bonus HP",0,"Toughness and the like."),e("Key attribute",0,"The modifier your class DC uses: =%STR, for example."),e("Spell attribute",0,"The modifier your spells use: =%INT, for example.")]),
 sec("Saving throws","Main",1,6,[["Fortitude","CON"],["Reflex","DEX"],["Will","WIS"]].map(([label,a])=>({label,parts:prof(a,true)}))),
 sec("Perception and senses","Main",1,6,[{label:"Perception",parts:prof("WIS",true)},{label:"Initiative",roll:"+%Perception",kind:"initiative"},e("Senses",""),e("Languages","Common")]),
 sec("Skills","Main",2,12,[...Object.entries(SKILLS).map(([label,a])=>({label,parts:prof(a,true)})),...["Lore","Lore 2"].map(label=>({label,parts:prof("INT",true),text:"What it's about: write it here."}))],{addable:true}),
 sec("Health and defense","Combat",2,6,[{label:"HP",value:0,max:"=%{Ancestry HP}+%Level*(%{Class HP}+%CON)+%{Bonus HP}"},{label:"Temp HP",value:0,max:0},e("AC","=10+min(%DEX,5)+%{Unarmored defense}"),e("Speed",25),{label:"Hero Points",value:1,max:3,text:"Spend 1 to reroll a check and use the second result. Spend all of them (at least 1) to avoid death: you lose the dying condition and stay at 0 HP, without gaining wounded."},{label:"Focus Points",value:0,max:"=min(3,%{Focus spells known})",text:"10 minutes of Refocus give 1 back."}]),
 attacks,
 add("Weapons","Combat","Weapon",weaponF),
 add("Armor","Combat","Armor",["Category","AC bonus","Dex cap","Check penalty","Speed penalty","Strength","Traits","Bulk"]),
 add("Shields","Combat","Shield",["Actions","Shield AC","Hardness","HP (BT)","Effect","Bulk"]),
 sec("Weapon proficiencies","Combat",1,6,WEAPONS.map(label=>({label,parts:prof()}))),
 sec("Armor proficiencies","Combat",1,6,ARMORS.map(label=>({label,parts:prof()}))),
 sec("Class DC and recovery","Combat",2,12,[{label:"Class check",parts:prof({label:"key",of:"Key attribute"})},e("Class DC","=10+%{Class check}"),{label:"Recovery check",roll:"+0",text:"While dying, at the start of your turn: a flat check, DC 10 + your dying value.\nCritical success: dying goes down by 2. Success: down by 1. Failure: up by 1. Critical failure: up by 2.\nYou die at dying 4 (less your doomed value). When you lose the dying condition, your wounded value goes up by 1; a new dying starts higher by your wounded value."},{label:"Flat check",roll:"+0",text:"Only the die, against a DC: 5 for a concealed target, 11 for a hidden one, 15 to end persistent damage."}]),
 sec("Spellcasting","Spells",2,6,[e("Tradition",""),{label:"Spell attack",parts:prof({label:"attribute",of:"Spell attribute"})},e("Spell DC","=10+%{Spell attack}"),e("Focus spells known",0,"Each one gives a Focus Point, up to 3."),e("Cantrip rank","=ceil(%Level/2)","Cantrips and focus spells are heightened to half your level, rounded up.")]),
 sec("Spell slots","Spells",3,6,[...Array.from({length:10},(_,i)=>({label:`Slot ${i+1}`,value:0,max:0})),{label:"Divine Font",value:0,max:0}]),
 add("Cantrips","Spells","Spell",spellF.filter(x=>x!=="Slot")),
 add("Focus spells","Spells","Spell",spellF),
 ...Array.from({length:10},(_,i)=>add(`Rank ${i+1}`,"Spells","Spell",spellF)),
 add("Rituals","Spells","Spell",["Rank","Actions","Range","Targets","Duration"]),
 ...["Ancestry and heritage","Class features","Class feats","Ancestry feats","Skill feats","General feats"].map(t=>add(t,"Features","Feature",featF)),
 sec("Equipment","Items",1,12,[],{addable:true,kind:"Item",fields:[{name:"Quantity",type:"number",blank:1},...field("Item",["Actions","Bulk"]),{name:"Total",type:"number",total:"all",formula:"=%Quantity*%Bulk"}]}),
 sec("Coins","Items",1,6,["Copper (cp)","Silver (sp)","Gold (gp)","Platinum (pp)"].map(label=>({label,cells:{Quantity:0}})),{fields:[{name:"Quantity",type:"number",total:"all"}]}),
 sec("Bulk","Items",1,6,[e("Bulk carried","=floor(%{Equipment.Total}+%{Weapons.Bulk}+%{Armor.Bulk}+%{Shields.Bulk}+floor(%{Coins.Quantity}/1000))","Ten light items (L, written 0.1) make 1 Bulk."),e("Encumbered above","=5+%STR"),e("Most you can carry","=10+%STR")]),
 sec("About","Background",1,12,["Appearance","Personality","Beliefs","Edicts and anathema","Allies and enemies","Notes"].map(l=>e(l,""))),
];
const attackNames=["Melee attack","Ranged attack","Finesse attack"];
export const creatureSections={
 top:(v)=>sec("Creature","Main",2,12,[e("Level",v.level),e("Size",v.size),e("Traits",v.traits),e("Languages",v.languages)]),
 attributes:(v)=>sec("Attributes","Main",3,6,ATTRS.map((a,i)=>({label:a,value:v[i]}))),
 senses:(v)=>sec("Perception","Main",1,6,[{label:"Perception",roll:v.perception},{label:"Initiative",roll:v.initiative,kind:"initiative"},e("Senses",v.senses)]),
 defenses:(v)=>sec("Defenses","Main",2,12,[{label:"HP",value:v.hp,max:v.hp,...(v.hpText?{text:v.hpText}:{})},{label:"Temp HP",value:0,max:0},e("AC",v.ac,v.acText),e("Speed",v.speed,v.speedText),...SAVES.map((l,i)=>({label:l,roll:v.saves[i],...(v.saveText[i]?{text:v.saveText[i]}:{})})),...v.more]),
 strikeBonus:()=>sec("Bonus to every strike","Main",3,12,attackNames.map(label=>({label,roll:"+0",text:"Each strike has its whole bonus in its own row. What you write here is added to every strike of this kind."}))),
 attacks:(v)=>sec("Spellcasting","Spells",3,12,[{label:"Spell attack",roll:v.attack},e("Spell DC",v.dc),e("Cantrip rank","=ceil(%Level/2)")]),
 skills:(v)=>sec("Skills","Main",2,12,v,{addable:true}),
 slots:(v)=>sec("Spell slots","Spells",3,12,v),
 list:(title,tab,kind,entries,names)=>({...add(title,tab,kind,names),entries}),
};
export const strikeF=["Attack with","Bonus","Damage","Damage type","Extra damage","Extra type","On a critical","Counts as","Range","Traits","Effect","Value"];
export const abilityF=["Actions","Traits","Trigger","Requirements","Frequency","Area","Defense","DC","Damage","Damage type","Extra damage","Extra type","Healing","Effect","Value"];
export const passiveF=["Traits","Area","Defense","DC","Damage","Damage type","Healing","Effect","Value"];
export const creatureSpellF=["Rank","Slot","Actions","Range","Area","Targets","Duration","Defense","DC","Attack","Hit damage","Damage","Damage type","Healing","Effect","Value"];
const C=creatureSections,creature=[
 C.top({level:1,size:"Medium",traits:"",languages:""}),
 C.attributes(ATTRS.map(()=>0)),
 C.senses({perception:"+0",initiative:"+%Perception",senses:""}),
 C.defenses({hp:0,ac:10,speed:25,saves:["+0","+0","+0"],saveText:[],more:["Immunities","Weaknesses","Resistances"].map(l=>e(l,""))}),
 C.skills([]),
 C.list("Strikes","Main","Strike",[],strikeF),
 C.list("Actions","Main","Creature ability",[],abilityF),
 C.list("Reactions","Main","Creature ability",[],abilityF),
 C.list("Abilities","Main","Creature ability",[],passiveF),
 C.strikeBonus(),
 C.attacks({attack:"+0",dc:10}),
 C.list("Spells","Spells","Spell",[],creatureSpellF),
];
const sheet=(name,sections)=>({format:"criticaltable-sheet",name,system:"Pathfinder 2e",sections});
export const models=[{title:"Character",for:["pc"],sheet:sheet("Character",hero)},{title:"Creature",for:["monster","npc"],sheet:sheet("Creature",creature)}];
export const base={format:"criticaltable-system",version:1,name:"Pathfinder 2e",
 rolls:{way:"total",count:1,die:20,advantage:true,luck:"cancel",explode:false},
 criticals:{threat:20,sheetThreat:true,effect:"total",times:2,sheetTimes:false,confirm:false,missOn1:true,hitOnBest:true,extra:true},
 measures:{unit:"ft",diagonals:"alternate"},
 turns:{mode:"warn",moves:0,actions:3,bonus:0,reactions:1,movesAsActions:false,actionsAsMoves:true,splitMoves:false,speed:"Speed",list:"Actions"},
 bestiaries:["https://raw.githubusercontent.com/Aoliabe/CriticalTableSrc/main/docs/examples/pathfinder2-bestiary.json"],resources,effects,holds:[{name:"Sustained",max:0}],
 targets:{players:"apply",defense:"AC",beats:"ge",margin:10,types:TYPES,elements:[],tags:["melee","ranged","spell","magic","area","splash","silver","cold iron","adamantine","holy","unholy"],
  rules:[{name:"Weakness",kind:"weak",types:["%To"],value:0,by:"%Value"},{name:"Weakness 2",kind:"weak",types:["%To"],value:0,by:"%Value"},{name:"Resistance",kind:"reduce",types:["%To"],value:0,by:"%Value",except:["%Except"]},{name:"Resistance 2",kind:"reduce",types:["%To"],value:0,by:"%Value",except:["%Except"]},{name:"Resistance to all",kind:"reduce",types:[],value:0,by:"%Value",except:["%Except"]},{name:"Immunity",kind:"immune",types:["%To"]}],
  order:"flat",highest:true,save:"half",saveEffects:"none",degrees:[{name:"Critical success",made:true,by:10,damage:"none",effects:"none"},{name:"Critical failure",made:false,by:10,damage:"double"}],
  attackFrom:["Melee attack","Ranged attack","Finesse attack","Spell attack"],damageFrom:ATTRS,stacking:"stack",saveFrom:SAVES,soak:["Temp HP","HP"],
  down:{pc:{faint:"0",dead:""},npc:{faint:"",dead:"0"},monster:{faint:"",dead:"0"}},saveBy:"targets"},
 actions:{lists,kinds,creation:[],library:[],sizes:"Size"},models};

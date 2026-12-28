// Reads the rules catalogues held in the Ficha T20 app's page and writes them as JSON, for generate.mjs.
//   node extract-rules.mjs <the saved page .html> <rules.json>
import fs from "fs";
const t=fs.readFileSync(process.argv[2],"utf8"),out={};
for(const m of t.matchAll(/\{tipoDocumento:`catalogoRegras`,versaoEsquema:`[\d.]+`,catalogo:\{id:`(\w+)`/g)){
 let d=0,j=m.index,q=null,code="";
 for(;j<t.length;j++){const c=t[j]; if(q){ if(c==="\\"){j++;continue} if(c===q)q=null; if(q==="`"&&c==="$"&&t[j+1]==="{")console.log("TEMPLATE",j); continue}
  if(c==="`"||c==='"'||c==="'"){q=c;code+='""';continue} code+=c; if("{[(".includes(c))d++; if("}])".includes(c)&&--d===0)break;}
 const src=t.slice(m.index,j+1);
 const bare=code.replace(/[{,]\s*(\w+|"")\s*:/g,"{").replace(/!0|!1|""|[\d.e-]+|[{}\[\],\s]/g,"");
 console.log(m[1],src.length,"leftover:",JSON.stringify(bare.slice(0,200)));
 if(!bare.replace(/null|split\(\)/g,"")) out[m[1]]=(out[m[1]]??[]).concat([Function("return "+src)()]);
}
fs.writeFileSync(process.argv[3],JSON.stringify(out));
for(const k in out) for(const o of out[k]) console.log(k,o.catalogo.versao,o.catalogo.licenca,Object.entries(o).filter(([,v])=>Array.isArray(v)).map(([a,b])=>a+":"+b.length).join(" "));

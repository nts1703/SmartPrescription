import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";

type CatalogItem = {
    id: string; name: string; nameNormalized: string;
    aliases: string[]; attribute: string; isActive: boolean;
    dataVersionId: string;
};
type TestCase = {
    id: string; category: string; query: string;
    attribute: string | null; expectedIds: string[];
    requiresReview: boolean; synthetic: boolean;
};
const normalize = (s: string) => s.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
const dir = path.resolve("data/evaluation/matching-independent");
const names = [
    "Qivaro", "Zunelith", "Wexomarin", "Pryvessa", "Kaldorune",
    "Xemori", "Tazivon", "Rulpexia", "Nuvakelor", "Yomirath",
    "Quendrix", "Zaforim", "Wulavex", "Pexunari", "Krysolen",
    "Xavudor", "Trelomix", "Ravuneth", "Nexuphor", "Yalvirex",
    "Qorvanel", "Zimureth", "Wavolix", "Prynelor", "Kexavuni",
    "Xulperin", "Tavorex", "Rimuzal", "Nolaveth", "Yexorim",
    "Qalun", "Zevrix", "Womel", "Praxil", "Kuvon",
    "Xerathun", "Tovirelan", "Rexumador", "Nivolaxen", "Yuraphel",
    "Qestavorn", "Zolumekir", "Wexirath", "Pavunexor", "Krelavith",
    "Xonuravel", "Tazumelix", "Rovikanel", "Nexurathil", "Yavomirex"
];
const catalog: CatalogItem[] = names.map((name, i) => ({
    id: `SYN-I-${String(i+1).padStart(3,"0")}`,
    name, nameNormalized: normalize(name),
    aliases: [`Independent Token ${i+1}`],
    attribute: "TYPE-A", isActive: true,
    dataVersionId: "SYNTHETIC-V548-INDEPENDENT"
}));
const base = [...catalog];
for (const item of base.slice(0,20)) {
    catalog.push({...item, id: item.id+"-B", attribute:"TYPE-B", aliases:[]});
}
const samples: TestCase[] = [];
function add(category: string, query: string, expectedIds: string[], attribute: string|null=null) {
    samples.push({id:`IND-${String(samples.length+1).padStart(3,"0")}`,
        category, query, attribute, expectedIds:[...expectedIds].sort(),
        requiresReview:true, synthetic:true});
}
function ids(i:number) {
    return i<20 ? [base[i].id,base[i].id+"-B"] : [base[i].id];
}
for(let i=0;i<20;i++) add("exact",base[i+20].name,ids(i+20));
for(let i=0;i<20;i++) add("alias",base[i].aliases[0],[base[i].id]);
for(let i=0;i<30;i++){
    const n=base[i].name;
    const q=i%3===0 ? n.slice(1) : i%3===1 ? n+"q" : n.slice(0,2)+"j"+n.slice(3);
    add("typo_one",q,ids(i));
}
for(let i=0;i<30;i++){
    const n=base[i+20].name;
    const q=i%3===0 ? n.slice(2) : i%3===1 ? n+"jq" : n.slice(0,1)+"jq"+n.slice(3);
    add("typo_two",q,ids(i+20));
}
for(let i=0;i<20;i++) add("format_variation"," \t"+base[i].name.toUpperCase()+"  ",ids(i));
for(let i=0;i<10;i++){
    add("attribute",base[i].name,[base[i].id],"TYPE-A");
    add("attribute",base[i].name,[base[i].id+"-B"],"TYPE-B");
}
for(let i=0;i<20;i++) add("ambiguous",base[i].name,ids(i));
for(let i=0;i<20;i++) add("unknown",`Outside Independent Fixture ${i+1}`,[]);
for(let i=0;i<5;i++) add("edge_cases",base[i].name,[],"TYPE-Z");
for(let i=0;i<5;i++) add("edge_cases",base[i+10].name,[base[i+10].id]," type-a ");
for(let i=0;i<5;i++) add("edge_cases",base[i+30].name.toLowerCase(),ids(i+30));
for(const q of [""," ","\t","---","123456"]) add("edge_cases",q,[]);
const original = JSON.parse(readFileSync("data/evaluation/matching/manifest.json","utf8").replace(/^\uFEFF/,"")) as TestCase[];
const key = (s:TestCase) => JSON.stringify([normalize(s.query),s.attribute===null?null:normalize(s.attribute)]);
const oldKeys = new Set(original.map(key));
const seen = new Map<string,string>();
const valid = new Set(catalog.map(c=>c.id));
assert.equal(catalog.length,70);
assert.equal(valid.size,70);
assert.equal(samples.length,200);
assert.equal(new Set(samples.map(s=>s.id)).size,200);
const categories:Record<string,number>={};
for(const s of samples){
    assert.ok(!oldKeys.has(key(s)),`Overlap: ${s.id}`);
    assert.ok(s.expectedIds.every(id=>valid.has(id)));
    const labels=JSON.stringify(s.expectedIds);
    assert.ok(!seen.has(key(s))||seen.get(key(s))===labels,`Conflict: ${s.id}`);
    seen.set(key(s),labels);
    categories[s.category]=(categories[s.category]??0)+1;
}
mkdirSync(dir,{recursive:true});
for(const [file,value] of Object.entries({
    "catalog.json":catalog,"manifest.json":samples,
    "summary.json":{synthetic:true,catalogRecords:70,totalSamples:200,
        uniqueInputs:seen.size,originalOverlap:0,categories}
})) writeFileSync(path.join(dir,file),JSON.stringify(value,null,2),"utf8");
console.table(categories);
console.log("Catalog records:",catalog.length);
console.log("Total samples:",samples.length);
console.log("Unique inputs:",seen.size);
console.log("Original overlap: 0");
console.log("INDEPENDENT DATASET AUDIT: PASS");

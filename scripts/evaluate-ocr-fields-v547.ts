import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseOcrFields } from '../src/lib/backend/ocr-field-parser';

const keys = ['strengthText','quantity','quantityUnit','dosePerIntake','doseUnit','frequencyPerDay','durationDays','route','usageText'] as const;
type Key = typeof keys[number];
type Value = string | number | null;
type Sample = { id: string; category: string; synthetic: boolean; raw: string; expected: Record<Key, Value>; indeterminateSchedule: boolean; requiresReview: boolean };
const round = (n: number) => Number(n.toFixed(4));
const pct = (a: number,b: number) => b ? round(100*a/b) : null;
function csv<T extends object>(rows: T[]) {
    if (!rows.length) return '';
    const headers = Object.keys(rows[0]);
    const esc = (v: unknown) => '"'+String(v ?? '').replace(/"/g,'""')+'"';
    return [headers.join(','), ...rows.map(r => headers.map(k => esc((r as Record<string, unknown>)[k])).join(','))].join('\n');
}
function main() {
    const manifest = path.resolve('data/evaluation/structured-fields/manifest.json');
    const samples = JSON.parse(fs.readFileSync(manifest,'utf8').replace(/^\uFEFF/,'')) as Sample[];
    const counts: Record<string,number> = {complete:20,partial:15,missing:15,format_variation:15,ambiguous:10,ocr_noise:10,invalid:10,edge_cases:5};
    if (!Array.isArray(samples) || samples.length !== 100 || new Set(samples.map(s=>s.id)).size !== 100) throw new Error('Invalid dataset count or IDs');
    for (const [category,count] of Object.entries(counts)) if(samples.filter(s=>s.category===category).length!==count) throw new Error('Invalid category: '+category);
    for(const s of samples) {
        if(s.synthetic!==true || s.requiresReview!==true || typeof s.raw!=='string' || typeof s.indeterminateSchedule!=='boolean') throw new Error('Invalid sample: '+s.id);
        for(const k of keys) {
            const v=s.expected?.[k];
            if(v!==null && (['quantity','dosePerIntake','frequencyPerDay','durationDays'].includes(k) ? typeof v!=='number' || !Number.isFinite(v) : typeof v!=='string')) throw new Error('Invalid label: '+s.id+'/'+k);
        }
    }
    console.log('DATASET VALIDATION: PASS');
    const evaluated = samples.map(s=>{
        const start=performance.now();
        const parsed=parseOcrFields(s.raw);
        const processingMs=round(performance.now()-start);
        const fields=keys.map(field=>{
            const f=parsed[field], expected=s.expected[field], actual=f.value;
            return {id:s.id,category:s.category,field,expected,actual,evidence:f.raw,correct:actual===expected,expectedNull:expected===null,actualNull:actual===null,unexpectedValue:expected===null&&actual!==null,reviewPassed:f.requiresReview===true,confidencePassed:f.confidence===null};
        });
        const incorrectFields=fields.filter(f=>!f.correct).length;
        const scheduleCorrect=parsed.indeterminateSchedule===s.indeterminateSchedule;
        const record={id:s.id,category:s.category,rawText:s.raw,exactRecord:incorrectFields===0&&scheduleCorrect,rawPreserved:parsed.rawText===s.raw,reviewPassed:parsed.requiresReview===true&&fields.every(f=>f.reviewPassed),confidencePassed:fields.every(f=>f.confidencePassed),scheduleCorrect,incorrectFields,processingMs};
        return {fields,record};
    });
    const fields=evaluated.flatMap(e=>e.fields), records=evaluated.map(e=>e.record);
    function summarize(scope:string, rows:typeof fields) {
        const total=rows.length, correct=rows.filter(r=>r.correct).length;
        const expectedPresent=rows.filter(r=>!r.expectedNull).length, actualPresent=rows.filter(r=>!r.actualNull).length;
        const tp=rows.filter(r=>r.correct&&!r.expectedNull).length, fp=actualPresent-tp, fn=expectedPresent-tp;
        const expectedNull=total-expectedPresent, preservedNull=rows.filter(r=>r.expectedNull&&r.actualNull).length, unexpected=rows.filter(r=>r.unexpectedValue).length;
        return {scope,total,correct,incorrect:total-correct,expectedPresent,actualPresent,expectedNull,preservedNull,unexpected,tp,fp,fn,accuracy:pct(correct,total),precision:pct(tp,tp+fp),recall:pct(tp,tp+fn),f1:pct(2*tp,2*tp+fp+fn),nullPreservationRate:pct(preservedNull,expectedNull),unexpectedValueRate:pct(unexpected,expectedNull),reviewCoverage:pct(rows.filter(r=>r.reviewPassed).length,total),confidenceIntegrity:pct(rows.filter(r=>r.confidencePassed).length,total)};
    }
    const fieldSummary=[summarize('ALL',fields),...keys.map(k=>summarize(k,fields.filter(f=>f.field===k)))];
    const categorySummary=Object.keys(counts).map(k=>summarize(k,fields.filter(f=>f.category===k)));
    const failures=fields.filter(f=>!f.correct||!f.reviewPassed||!f.confidencePassed);
    const recordFailures=records.filter(r=>!r.exactRecord||!r.rawPreserved||!r.reviewPassed||!r.confidencePassed);
    const safetyFailures=records.filter(r=>!r.rawPreserved||!r.reviewPassed||!r.confidencePassed);
    const exactRecords=records.filter(r=>r.exactRecord).length;
    const report={version:'V547',datasetType:'SYNTHETIC_TEXT',evaluationFunction:'parseOcrFields',sourceManifest:manifest,samples:samples.length,evaluatedFields:fields.length,exactRecords,exactRecordRate:pct(exactRecords,records.length),rawTextPreservationRate:pct(records.filter(r=>r.rawPreserved).length,records.length),recordReviewCoverage:pct(records.filter(r=>r.reviewPassed).length,records.length),scheduleAccuracy:pct(records.filter(r=>r.scheduleCorrect).length,records.length),averageProcessingMs:round(records.reduce((a,r)=>a+r.processingMs,0)/records.length),failedFields:failures.length,failedRecords:recordFailures.length,safetyFailureRecords:safetyFailures.length,fieldSummary,categorySummary};
    const output=path.resolve('data/evaluation/results','ocr_fields_v547_'+new Date().toISOString().replace(/[:.]/g,'-'));
    fs.mkdirSync(output,{recursive:true});
    const json=(name:string,data:unknown)=>fs.writeFileSync(path.join(output,name),JSON.stringify(data,null,2),'utf8');
    json('fields_details.json',{fields,records}); json('fields_summary.json',report); json('fields_failures.json',{fields:failures,records:recordFailures});
    fs.writeFileSync(path.join(output,'fields_details.csv'),'\uFEFF'+csv(fields));
    fs.writeFileSync(path.join(output,'fields_summary.csv'),'\uFEFF'+csv(fieldSummary));
    fs.writeFileSync(path.join(output,'fields_category_summary.csv'),'\uFEFF'+csv(categorySummary));
    fs.writeFileSync(path.join(output,'fields_records.csv'),'\uFEFF'+csv(records));
    console.log('FIELD SUMMARY'); console.table(fieldSummary.map(({scope,total,correct,accuracy,precision,recall,f1,nullPreservationRate})=>({scope,total,correct,accuracy,precision,recall,f1,nullPreservationRate})));
    console.log('CATEGORY SUMMARY'); console.table(categorySummary.map(({scope,total,correct,accuracy})=>({scope,total,correct,accuracy})));
    console.log('TOTAL SAMPLES:',samples.length); console.log('EVALUATED FIELDS:',fields.length); console.log('EXACT RECORDS:',exactRecords); console.log('FAILED FIELDS:',failures.length); console.log('FAILED RECORDS:',recordFailures.length); console.log('SAFETY FAILURE RECORDS:',safetyFailures.length); console.log('RAW PRESERVATION:',report.rawTextPreservationRate); console.log('REVIEW COVERAGE:',report.recordReviewCoverage); console.log('RESULT DIRECTORY:',output);
    if(recordFailures.length||failures.length){console.warn('BENCHMARK COMPLETED WITH MISMATCHES');process.exitCode=1;} else console.log('STRUCTURED FIELD BENCHMARK PASS');
}
try { main(); } catch(error) { console.error('BENCHMARK FAILED:',error); process.exitCode=1; }

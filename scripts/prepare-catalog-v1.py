"""Prepare deterministic, review-only catalog import. No database connection."""
import csv, hashlib, json, os, re, sys, tempfile, shutil, unicodedata
from pathlib import Path
from collections import Counter
from datetime import date
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
VERSION = 'smartprescription-catalog-20261129-draft-v1'
PREFIX = 'sp26v1_'
DAV = PREFIX+'source_dav'
DD = PREFIX+'source_ddinter'
VID = PREFIX+'version'
FILES = {'drugs':55030, 'active_ingredient_candidates':5680,
         'ddinter_ingredients':1939, 'drug_ingredient_candidates':59835,
         'active_ingredient_alias_candidates':15906, 'ddinter_interactions':160235,
         'drug_documents':16799, 'dav_ddinter_mapping':5680, 'dav_alias_review':32}
csv.field_size_limit(10_000_000)

def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
    return h.hexdigest()
def digest(s): return hashlib.sha256(s.encode('utf-8')).hexdigest()[:32]
def ident(stage,*parts): return PREFIX+stage+'_'+digest(json.dumps(parts,ensure_ascii=False,separators=(',',':')))
def val(r,k):
    v=r[k].strip()
    return v or None

def req(r,k):
    v=val(r,k)
    if not v: raise ValueError('Missing required '+k)
    return v

def norm(v): return ' '.join(unicodedata.normalize('NFC',v).split()).casefold()
def flag(v):
    if not v: return None
    if v.lower() in ('true','1'): return True
    if v.lower() in ('false','0'): return False
    raise ValueError('Invalid boolean: '+v)
def dt(v): return date.fromisoformat(v).isoformat() if v else None

def read(path, expected):
    with path.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        if not reader.fieldnames or len(set(reader.fieldnames))!=len(reader.fieldnames): raise ValueError(f'Bad CSV headers: {path.name}')
        rows=list(reader)
    if len(rows)!=expected: raise ValueError(f'{path.name}: expected {expected}, got {len(rows)}')
    if any(None in r or any(v is None for v in r.values()) for r in rows): raise ValueError(f'Malformed CSV: {path.name}')
    return rows

def unique(rows, key):
    result={}
    for r in rows:
        k=req(r,key)
        if k in result: raise ValueError(f'Duplicate {key}: {k}')
        result[k]=r
    return result

def build(processed, output, expected=FILES):
    paths={k:processed/(k+'.csv') for k in expected}
    for p in paths.values():
        if not p.is_file(): raise FileNotFoundError(str(p))
    hashes={k:sha(p) for k,p in paths.items()}
    fingerprint=digest(json.dumps(hashes,sort_keys=True))
    output.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix='prepare-',dir=output))
    stages=[]; stats=Counter()
    def load(k): return read(paths[k],expected[k])
    def stage(name,table,source,rows,review=None):
        p=tmp/(name+'.jsonl'); n=0; seen=set(); columns=None
        with p.open('w',encoding='utf-8',newline='\n') as f:
            for row in rows:
                if row['id'] in seen: raise ValueError(f'Duplicate output ID: {name} {row["id"]}')
                seen.add(row['id'])
                if columns is None: columns=list(row)
                if set(row)!=set(columns): raise ValueError(f'Inconsistent columns: {name}')
                f.write(json.dumps(row,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n'); n+=1
        if columns is None: raise ValueError('Empty stage: '+name)
        stages.append({'name':name,'table':table,'sourceId':source,'file':p.name,'sha256':sha(p),'count':n,'columns':columns,'reviewRecords':n if review is None else review})
        print(f'{name}: {n:,}',flush=True)
    try:
        dav=unique(load('active_ingredient_candidates'),'code')
        dd=unique(load('ddinter_ingredients'),'ddinterId')
        dnames={req(r,'nameNormalized') for r in dd.values()}
        anames={req(r,'nameNormalized') for r in dav.values()}
        if len(dnames)!=len(dd) or len(anames)!=len(dav): raise ValueError('Nonunique normalized ingredient names within source')
        if any(flag(req(r,'nameConflict')) for r in dd.values()): raise ValueError('DDInter name conflict requires review')
        drugs=unique(load('drugs'),'code')
        if len({req(r,'externalId') for r in drugs.values()})!=len(drugs): raise ValueError('Duplicate DAV external ID')
        aids={k:ident('dav_ing',k) for k in dav}; dids={k:ident('dd_ing',k) for k in dd}; drugids={k:ident('drug',k) for k in drugs}
        used=set(dnames)|anames
        def dav_rows():
            for code,r in dav.items():
                original=req(r,'nameNormalized'); namekey=original
                if original in dnames:
                    namekey=original+' [dav:'+code.lower()+']'
                    if namekey in used: raise ValueError('Name key collision: '+code)
                    used.add(namekey); stats['davNameKeyCollisions']+=1
                yield dict(id=aids[code],code=code,dataVersionId=VID,sourceId=DAV,name=req(r,'name'),nameNormalized=namekey,sourceLocator='DAV candidate:'+code,description=None,ddinterId=None)
        stage('dav_ing','active_ingredients',DAV,dav_rows())
        stage('dd_ing','active_ingredients',DD,(dict(id=dids[k],code=k,dataVersionId=VID,sourceId=DD,name=req(r,'name'),nameNormalized=req(r,'nameNormalized'),sourceLocator='DDInter:'+k,description=None,ddinterId=k) for k,r in dd.items()),0)
        drug_fields='name nameNormalized registrationNumber manufacturer country strengthText dosageForm route externalId ingredientTextRaw manufacturerAddress packaging previousRegistrationNumber qualityStandard registrationCompany registrationDecision shelfLife'.split()
        def drug_rows():
            for k,r in drugs.items():
                fields={f:val(r,f) for f in drug_fields}
                for f in ('name','nameNormalized','registrationNumber','externalId'): req(r,f)
                status=req(r,'ingredientMappingStatus')
                if status not in ('UNMAPPED','NEEDS_REVIEW'): raise ValueError('Unexpected DAV mapping status: '+status)
                expired=flag(val(r,'isExpired')); withdrawn=flag(val(r,'isWithdrawn'))
                # isActive is catalog visibility, not a marketing authorization assertion.
                active=flag(val(r,'sourceIsActive')) is True and expired is not True and withdrawn is not True
                yield dict(id=drugids[k],code=k,dataVersionId=VID,sourceId=DAV,**fields,sourceLocator='DAV registration record:'+fields['externalId'],isActive=active,isExpired=expired,isWithdrawn=withdrawn,ingredientMappingStatus=status,registrationDate=dt(val(r,'registrationDate')),registrationExpiryDate=dt(val(r,'registrationExpiryDate')))
        stage('drug','drugs',DAV,drug_rows())
        def links():
            groups = {}

            for line_no, r in enumerate(
                load('drug_ingredient_candidates'), 2
            ):
                d = req(r, 'drugCode')
                a = req(r, 'ingredientCode')
                key = (d, a)

                candidates = (
                    json.loads(req(r, 'strengthCandidates'))
                    if val(r, 'strengthCandidates')
                    else []
                )

                strength = (
                    json.dumps(
                        candidates,
                        ensure_ascii=False,
                        separators=(',', ':')
                    )
                    if candidates else None
                )

                row = dict(
                    id=ident('link', d, a),
                    drugId=drugids[d],
                    ingredientId=aids[a],
                    ingredientNameRaw=val(
                        r, 'ingredientNameRaw'
                    ),
                    substanceForm=val(
                        r, 'substanceForm'
                    ),
                    strengthText=strength,
                    mappingStatus='NEEDS_REVIEW'
                )

                groups.setdefault(key, []).append(
                    (row, line_no, r)
                )

            review_path = tmp / 'link_duplicate_review.jsonl'

            with review_path.open(
                'w', encoding='utf-8', newline='\n'
            ) as report:

                for key, entries in groups.items():

                    first = entries[0][0].copy()

                    if len(entries) > 1:

                        stats['duplicateLinks'] += (
                            len(entries) - 1
                        )

                        stats['duplicateLinkGroups'] += 1

                        conflicts = []

                        for field in (
                            'ingredientNameRaw',
                            'substanceForm',
                            'strengthText'
                        ):

                            if any(
                                row[field] != first[field]
                                for row, _, _ in entries
                            ):
                                conflicts.append(field)
                                first[field] = None

                        if conflicts:
                            stats['conflictingLinkGroups'] += 1

                        record = dict(
                            drugCode=key[0],
                            ingredientCode=key[1],
                            conflictingFields=conflicts,
                            mergedRow=first,
                            sourceRows=[
                                dict(
                                    recordNumber=n,
                                    record=raw
                                )
                                for _, n, raw in entries
                            ]
                        )

                        report.write(
                            json.dumps(
                                record,
                                ensure_ascii=False,
                                allow_nan=False
                            ) + '\n'
                        )

                    yield first

            if (
                len(groups) + stats['duplicateLinks']
                != expected['drug_ingredient_candidates']
            ):
                raise ValueError(
                    'Drug ingredient reconciliation failed'
                )

        stage('link','drug_ingredients',DAV,links())
        alias_rows={}
        def alias(stagekey,target,name,key,typ,locator):
            pair=(target,key)
            if pair in alias_rows:
                stats['duplicateAliases']+=1; return
            alias_rows[pair]=dict(id=ident('alias',target,key),ingredientId=target,sourceId=DAV,alias=name,aliasNormalized=key,aliasType=typ,sourceLocator=locator,isVerified=False)
        for r in load('active_ingredient_alias_candidates'):
            k=req(r,'ingredientCode')
            if flag(req(r,'isVerified')): raise ValueError('Unexpected verified DAV alias')
            alias('alias',aids[k],req(r,'alias'),req(r,'aliasNormalized'),req(r,'aliasType'),'DAV candidate:'+k)
        for k,r in dav.items():
            if req(r,'nameNormalized') in dnames:
                alias('alias',aids[k],req(r,'name'),req(r,'nameNormalized'),'DAV_ORIGINAL_NAME','DAV candidate:'+k)
        mapping=unique(load('dav_ddinter_mapping'),'ingredientCode')
        if set(mapping)!=set(dav): raise ValueError('DAV mapping dictionary differs from ingredients')
        curated=unique(load('dav_alias_review'),'ingredientCode')
        mapping_rows=[]
        for k,r in curated.items():
            if k not in dav or req(r,'ddinterIdCandidate') not in dd or req(r,'davName')!=dav[k]['name'] or flag(req(r,'isVerified')): raise ValueError('Bad curated alias: '+k)
        for k,r in mapping.items():
            if flag(req(r,'isVerified')) or req(r,'davName')!=dav[k]['name']: raise ValueError('Invalid mapping: '+k)
            selected=r
            if k in curated:
                if val(r,'ddinterIdCandidate') and r['ddinterIdCandidate']!=curated[k]['ddinterIdCandidate']: raise ValueError('Conflicting candidate: '+k)
                selected=curated[k]
            target=val(selected,'ddinterIdCandidate')
            if not target: continue
            method=req(selected,'matchMethod')
            if method not in ('EXACT_NAME','ALIAS_CANDIDATE','CURATED_ALIAS_CANDIDATE'): raise ValueError('Unexpected candidate method: '+method)
            if req(selected,'ddinterNameCandidate')!=dd[target]['name']: raise ValueError('DDInter target name mismatch: '+k)
            alias('alias',dids[target],dav[k]['name'],norm(dav[k]['name']),'DAV_'+method,'DAV candidate:'+k+'; DDInter:'+target)
            mapping_rows.append(dict(
                id=ident('mapping',k,target),
                sourceIngredientId=aids[k],
                targetIngredientId=dids[target],
                dataVersionId=VID,
                matchMethod=method,
                matchScore=None,
                reviewStatus='NEEDS_REVIEW',
                sourceLocator='DAV candidate:'+k+'; DDInter:'+target,
                reviewNote='Candidate synonym mapping; requires independent review.'
            ))
            stats['crossSourceCandidates']+=1
        stage('alias','active_ingredient_aliases',DAV,alias_rows.values())
        stage('mapping','ingredient_mappings',DAV,mapping_rows)
        def interactions():
            for r in load('ddinter_interactions'):
                a,b=req(r,'ddinterIdA'),req(r,'ddinterIdB'); x,y=sorted((dids[a],dids[b]))
                if x==y: raise ValueError('Self interaction')
                if req(r,'drugA')!=dd[a]['name'] or req(r,'drugB')!=dd[b]['name']: raise ValueError('DDInter interaction names disagree')
                level=req(r,'level'); evidence=req(r,'evidence'); conflict=flag(req(r,'levelConflict'))
                if level not in ('RED','YELLOW','GREEN','UNKNOWN') or evidence not in ('INTERACTION_FOUND','NOT_REVIEWED'): raise ValueError('Unexpected interaction level/evidence')
                if (conflict or level=='UNKNOWN') and evidence!='NOT_REVIEWED': raise ValueError('Unreviewed interaction evidence mismatch')
                note='DDInter source severity: '+req(r,'originalLevels')+'; highest reported: '+req(r,'highestReportedLevel')+'; source files: '+req(r,'sourceFiles')+'; occurrences: '+req(r,'occurrences')+'; not independently clinically verified. GREEN means minor interaction, not safe.'
                raw_severities=[value.strip() for value in req(r,'originalLevels').split('|') if value.strip()]
                severity_rank={'major':3,'moderate':2,'minor':1,'unknown':0}
                source_severity=max(raw_severities,key=lambda value:severity_rank.get(value.casefold(),-1)) if raw_severities else 'Unknown'
                if source_severity.casefold() not in severity_rank: raise ValueError('Unexpected source severity: '+source_severity)
                source_severity={'major':'Major','moderate':'Moderate','minor':'Minor','unknown':'Unknown'}[source_severity.casefold()]
                yield dict(id=ident('interaction',x,y),ingredientAId=x,ingredientBId=y,sourceId=DD,dataVersionId=VID,level=level,evidence=evidence,sourceSeverity=source_severity,sourceLocator=req(r,'sourceLocator'),reviewNote=note)
        stage('interaction','drug_interactions',DD,interactions())
        def documents():
            seen={}
            for r in load('drug_documents'):
                d=req(r,'drugCode'); typ=req(r,'documentType')
                # Preserve unknown source classifications without inventing document URLs.
                if typ not in ('PACKAGE_INSERT','PRODUCT_LABEL','REGISTRATION_DOCUMENT','PRODUCT_MONOGRAPH','OTHER'):
                    stats['documentOtherType']+=1; dbtyp='OTHER'
                else: dbtyp=typ
                url=val(r,'url'); locator=val(r,'sourceLocator'); title=val(r,'title')
                if url and urlsplit(url).scheme.lower() not in ('http','https'):
                    locator=locator or url; url=None
                raw=val(r,'rawData'); rawhash=digest(raw or '')
                id=ident('document',d,typ,title,locator,url,rawhash)
                if id in seen: stats['duplicateDocuments']+=1; continue
                seen[id]=True
                yield dict(id=id,drugId=drugids[d],sourceId=DAV,documentType=dbtyp,title=title,url=url,sourceLocator=locator,externalId=None)
        stage('document','drug_documents',DAV,documents())
        manifest=dict(version=VERSION,versionId=VID,prefix=PREFIX,davSourceId=DAV,ddSourceId=DD,fingerprint=fingerprint,inputHashes=hashes,statistics=dict(stats),stages=stages,clinicalVerified=False)
        # Ensure input was not modified during preparation.
        if hashes!={k:sha(p) for k,p in paths.items()}: raise ValueError('Source changed while preparing')
        (tmp/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
        for s in stages: os.replace(tmp/s['file'],output/s['file'])
        os.replace(tmp/'link_duplicate_review.jsonl',output/'link_duplicate_review.jsonl')
        os.replace(tmp/'manifest.json',output/'manifest.json')
        print(json.dumps({'fingerprint':fingerprint,'statistics':dict(stats),'totalRows':sum(s['count'] for s in stages)},indent=2))
        return manifest
    finally: shutil.rmtree(tmp)

if __name__=='__main__':
    try: build(ROOT/'data/processed', ROOT/'data/import_catalog_v1')
    except Exception as e:
        print(f'PREPARATION FAILED: {type(e).__name__}: {e}',file=sys.stderr); sys.exit(1)

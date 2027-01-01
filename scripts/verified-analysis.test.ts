import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateVerifiedAnalysis,
  type VerifiedEntry
} from '../src/lib/backend/verified-analysis';
import { analyze } from '../src/lib/backend/analysis-v3';

import type {
  VerifiedInteraction
} from '../src/lib/backend/verified-risk-policy';

const version={

  id:'synthetic-version',

  status:'PUBLISHED'
};

const a:VerifiedEntry={

  itemId:'item-a',

  ingredientId:'A',

  targetId:'TA',

  name:'Synthetic A',

  identityVerified:true,

  mappingVerified:true
};

const b:VerifiedEntry={

  ...a,

  itemId:'item-b',

  ingredientId:'B',

  targetId:'TB',

  name:'Synthetic B'
};

const c:VerifiedEntry={

  ...a,

  itemId:'item-c',

  ingredientId:'C',

  targetId:'TC',

  name:'Synthetic C'
};

const major:VerifiedInteraction={

  id:'synthetic-interaction',

  ingredientAId:'TA',

  ingredientBId:'TB',

  dataVersionId:version.id,

  level:'RED',

  evidence:'INTERACTION_FOUND',

  sourceSeverity:'Major',

  reviewStatus:'VERIFIED',

  reviewedById:'synthetic-reviewer',

  reviewedAt:'2026-01-01T00:00:00Z',

  sourceLocator:'synthetic-fixture',

  source:{
    name:'Synthetic test'
  }
};

function map(
  rows:VerifiedInteraction[]=[]
){

  return new Map(

    rows.map(row=>[

      JSON.stringify([
        row.ingredientAId,
        row.ingredientBId
      ].sort()),

      row
    ])
  );
}

const green:VerifiedInteraction={

  ...major,

  level:'GREEN',

  evidence:'REVIEWED_NO_INTERACTION',

  sourceSeverity:null
};

test('UT-VA-01 | Verified red pair',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map([major]),version
  );

  assert.equal(
    result.highestLevel,'RED'
  );

  assert.equal(
    result.verifiedPairs,1
  );
});

test('UT-VA-02 | Draft is unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map([major]),
    {...version,status:'DRAFT'}
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );

  assert.equal(
    result.verifiedPairs,0
  );
});

test('UT-VA-03 | Missing pair is unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map(),version
  );

  assert.equal(
    result.unknownPairs,1
  );
});

test('UT-VA-04 | Three ingredients produce three pairs',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b,c],map(),version
  );

  assert.equal(
    result.totalPairs,3
  );
});

test('UT-VA-05 | Partial red remains red',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b,c],map([major]),version
  );

  assert.equal(
    result.highestLevel,'RED'
  );

  assert.equal(
    result.unknownPairs,2
  );

  assert.equal(
    result.fullyAssessed,false
  );
});

test('UT-VA-06 | Partial green remains unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b,c],map([green]),version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );
});

test('UT-VA-07 | Explicit complete green',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,b],map([green]),version
  );

  assert.equal(
    result.highestLevel,'GREEN'
  );
});

test('UT-VA-08 | Unverified mapping blocks evaluation',()=>{

  const result=evaluateVerifiedAnalysis(

    [a,{...b,mappingVerified:false}],

    map([major]),

    version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );

  assert.deepEqual(
    result.unresolvedItemIds,
    ['item-b']
  );
});

test('UT-VA-09 | Unverified identity blocks evaluation',()=>{

  const result=evaluateVerifiedAnalysis(

    [{...a,identityVerified:false},b],

    map([major]),

    version
  );

  assert.equal(
    result.verifiedPairs,0
  );
});

test('UT-VA-10 | Missing ingredient blocks green',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,b,

      {
        ...c,
        ingredientId:null,
        targetId:null
      }
    ],

    map([green]),

    version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );

  assert.equal(
    result.unresolvedItems,1
  );
});

test('UT-VA-11 | Verified duplicate',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,

      {...a,itemId:'item-other'}
    ],

    map(),

    version
  );

  assert.equal(
    result.highestLevel,'YELLOW'
  );

  assert.equal(
    result.duplicates.length,1
  );
});

test('UT-VA-12 | Suspected duplicate is unknown',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,

      {
        ...a,
        itemId:'item-other',
        identityVerified:false
      }
    ],

    map(),

    version
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );
});

test('UT-VA-13 | Same item is not duplicate',()=>{

  const result=evaluateVerifiedAnalysis(
    [a,a],map(),version
  );

  assert.equal(
    result.duplicates.length,0
  );
});

test('UT-VA-14 | Conflicting mapping is unknown',()=>{

  const result=evaluateVerifiedAnalysis(

    [
      a,

      {
        ...a,
        itemId:'item-other',
        targetId:'TC'
      },

      b
    ],

    map([major]),

    version
  );

  assert.equal(
    result.verifiedPairs,0
  );
});

test('UT-VA-15 | Empty analysis is unknown',()=>{

  const result=evaluateVerifiedAnalysis(
    [],map(),version
  );

  assert.equal(
    result.totalPairs,0
  );

  assert.equal(
    result.highestLevel,'UNKNOWN'
  );
});

function pipelineDatabase(options:{
  newIngredients:Array<{id:string;name:string;targetId:string}>;
  oldIngredients:Array<{id:string;name:string;targetId:string;usageStatus:'ACTIVE'|'STOPPED'}>;
  interactions?:Array<Record<string,unknown>>;
}) {
  const versionId='pipeline-published-v1';
  const reviewer='reviewer-1';
  const reviewedAt=new Date('2026-01-01T00:00:00.000Z');
  const currentPrescription={
    id:'rx-new',profileId:'profile-1',revision:2,confirmedRevision:2,status:'CONFIRMED',
    prescriptionDate:new Date('2026-12-30T00:00:00.000Z'),
    items:options.newIngredients.map((ingredient,index)=>({
      id:`item-new-${index+1}`,prescriptionId:'rx-new',drugId:`drug-new-${index+1}`,drugName:ingredient.name,
      isConfirmed:true,usageStatus:'ACTIVE' as const,strengthText:null,dosageForm:null,route:null,dosePerIntake:null,
      doseUnit:null,frequencyPerDay:null,usageText:null
    }))
  };
  const oldPrescription={
    id:'rx-old',profileId:'profile-1',revision:1,confirmedRevision:1,status:'CONFIRMED',
    prescriptionDate:new Date('2026-11-15T00:00:00.000Z'),
    items:options.oldIngredients.map((ingredient,index)=>({
      id:`item-old-${index+1}`,prescriptionId:'rx-old',drugId:`drug-old-${index+1}`,drugName:ingredient.name,
      isConfirmed:true,usageStatus:ingredient.usageStatus,strengthText:null,dosageForm:null,route:null,
      dosePerIntake:null,doseUnit:null,frequencyPerDay:null,usageText:null
    }))
  };
  const prescriptions=[currentPrescription,oldPrescription];
  const products=[
    ...options.newIngredients.map((ingredient,index)=>({id:`drug-new-${index+1}`,ingredient})),
    ...options.oldIngredients.map((ingredient,index)=>({id:`drug-old-${index+1}`,ingredient}))
  ];
  const mappings=products.map(product=>({
    sourceIngredientId:product.ingredient.id,targetIngredientId:product.ingredient.targetId,
    dataVersionId:versionId,reviewStatus:'VERIFIED',reviewedById:reviewer,reviewedAt,
    sourceLocator:`DAV:${product.ingredient.id}; DDInter:${product.ingredient.targetId}`
  }));
  const drugs=products.map(product=>({
    id:product.id,
    ingredients:[{
      ingredient:{id:product.ingredient.id,code:product.ingredient.id,name:product.ingredient.name,ddinterId:null},
      strengthValue:null,strengthUnit:null,denominatorValue:null,denominatorUnit:null,strengthText:null,
      mappingStatus:'VERIFIED',reviewedById:reviewer,reviewedAt
    }]
  }));
  const alertRows:Array<Record<string,unknown>>=[];
  const tx={
    prescription:{
      findFirst:async()=>({id:'rx-new',profileId:'profile-1',revision:2,confirmedRevision:2,status:'CONFIRMED'}),
      findMany:async(args:any)=>{
        if(args.where?.id?.in) return prescriptions.filter(p=>args.where.id.in.includes(p.id));
        return [oldPrescription];
      },
      updateMany:async()=>({count:1})
    },
    prescriptionItem:{findMany:async()=>[]},
    drug:{findMany:async()=>drugs},
    ingredientMapping:{findMany:async()=>mappings},
    drugInteraction:{findMany:async()=>options.interactions??[]},
    dosageRule:{findMany:async()=>[]},
    prescriptionContext:{
      deleteMany:async()=>({count:0}),
      create:async()=>({id:'context-old'})
    },
    prescriptionContextItem:{createMany:async({data}:any)=>({count:data.length})},
    analysisResult:{create:async({data}:any)=>{
      alertRows.splice(0,alertRows.length,...data.alerts.create.map((alert:any,index:number)=>({
        id:`alert-${index+1}`,createdAt:new Date(),...alert
      })));
      return {
        id:'analysis-1',prescriptionId:'rx-new',dataVersionId:versionId,prescriptionRevision:2,
        highestLevel:data.highestLevel,totalIngredients:data.totalIngredients,totalPairs:data.totalPairs,
        evaluatedPairs:data.evaluatedPairs,unknownPairs:data.unknownPairs,summary:data.summary,
        inputSnapshot:data.inputSnapshot,resultSnapshot:data.resultSnapshot,engineVersion:data.engineVersion,
        processingMs:data.processingMs,createdAt:new Date(),alerts:alertRows,
        dataVersion:{id:versionId,version:'pipeline-v1',status:'PUBLISHED'}
      };
    }}
  };
  const client={
    dataVersion:{findFirst:async()=>({id:versionId,version:'pipeline-v1',status:'PUBLISHED'})},
    consent:{findMany:async()=>[{consentType:'TERMS'}]},
    $transaction:async(callback:(transaction:any)=>Promise<unknown>)=>callback(tx)
  };
  return client;
}

async function runPipeline(options:Parameters<typeof pipelineDatabase>[0]) {
  const holder=globalThis as typeof globalThis&{smartPrescriptionBackendPrisma?:unknown};
  const previous=holder.smartPrescriptionBackendPrisma;
  holder.smartPrescriptionBackendPrisma=pipelineDatabase(options);
  try {
    return await analyze('user-1','rx-new',{
      revision:2,contextIds:[],contextItemIds:[],acknowledgeDemo:true
    });
  } finally {
    if(previous===undefined) delete holder.smartPrescriptionBackendPrisma;
    else holder.smartPrescriptionBackendPrisma=previous;
  }
}

test('IT-VA-01 | Imported mapping and sourceSeverity produce verified RED new vs existing alert',async()=>{
  const result=await runPipeline({
    newIngredients:[{id:'dav-new',name:'New ingredient',targetId:'DD-A'}],
    oldIngredients:[{id:'dav-old',name:'Existing medicine',targetId:'DD-B',usageStatus:'ACTIVE'}],
    interactions:[{
      id:'dd-interaction-ab',ingredientAId:'DD-A',ingredientBId:'DD-B',dataVersionId:'pipeline-published-v1',
      level:'RED',evidence:'INTERACTION_FOUND',sourceSeverity:'Major',reviewStatus:'VERIFIED',
      reviewedById:'reviewer-1',reviewedAt:new Date('2026-01-01T00:00:00.000Z'),sourceLocator:'DDInter:A:B',
      mechanism:'Test mechanism',clinicalEffect:'Test effect',recommendation:'Review treatment',
      source:{name:'DDInter',citation:'Test source',url:null}
    }]
  });
  assert.equal(result.highestLevel,'RED');
  assert.equal(result.highestVerifiedLevel,'RED');
  assert.equal(result.verifiedAssessment.highestLevel,'RED');
  const alert=result.alerts.find((row:any)=>row.type==='INTERACTION') as any;
  assert.equal(alert?.level,'RED');
  assert.equal(alert?.comparisonType,'NEW_VS_EXISTING');
  assert.deepEqual(alert?.sources.map((source:any)=>source.source),['NEW','EXISTING']);
  assert.equal(result.scopeSummary.newMedicationCount,1);
  assert.equal(result.scopeSummary.existingMedicationCount,1);
  assert.equal(result.checkedPairs[0]?.comparisonType,'NEW_VS_EXISTING');
});

test('IT-VA-02 | DAV Paracetamol and Acetaminophen mappings find a duplicate across medication sources',async()=>{
  const result=await runPipeline({
    newIngredients:[{id:'dav-paracetamol',name:'Paracetamol',targetId:'DD14'}],
    oldIngredients:[{id:'dav-acetaminophen',name:'Acetaminophen',targetId:'DD14',usageStatus:'ACTIVE'}]
  });
  const alert=result.alerts.find((row:any)=>row.type==='DUPLICATE_INGREDIENT') as any;
  assert.ok(alert);
  assert.equal(alert.level,'YELLOW');
  assert.equal(alert.comparisonType,'NEW_VS_EXISTING');
  assert.equal(result.checkedPairs.length,0);
  assert.equal(result.highestLevel,'YELLOW');
});

test('IT-VA-03 | Active existing medicine participates while stopped medicine is excluded and missing pair stays UNKNOWN',async()=>{
  const result=await runPipeline({
    newIngredients:[{id:'dav-new',name:'New ingredient',targetId:'DD-A'}],
    oldIngredients:[
      {id:'dav-active',name:'Active medicine',targetId:'DD-B',usageStatus:'ACTIVE'},
      {id:'dav-stopped',name:'Stopped medicine',targetId:'DD-C',usageStatus:'STOPPED'}
    ]
  });
  assert.equal(result.scopeSummary.existingMedicationCount,1);
  assert.equal(result.scopeSummary.existingMedications[0]?.name,'Active medicine');
  assert.equal(result.totalPairs,1);
  assert.equal(result.unknownPairs,1);
  assert.equal(result.checkedPairs[0]?.comparisonType,'NEW_VS_EXISTING');
  const alert=result.alerts.find((row:any)=>row.type==='INSUFFICIENT_DATA') as any;
  assert.equal(alert?.level,'UNKNOWN');
  assert.equal(alert?.comparisonType,'NEW_VS_EXISTING');
});

test('IT-VA-04 | analyze compares every new and active existing medication pair',async()=>{
  const result=await runPipeline({
    newIngredients:[
      {id:'dav-new-a',name:'New medicine A',targetId:'DD-A'},
      {id:'dav-new-b',name:'New medicine B',targetId:'DD-B'}
    ],
    oldIngredients:[
      {id:'dav-old-c',name:'Old medicine C',targetId:'DD-C',usageStatus:'ACTIVE'},
      {id:'dav-old-d',name:'Old medicine D',targetId:'DD-D',usageStatus:'ACTIVE'}
    ]
  });
  assert.equal(result.scopeSummary.newMedicationCount,2);
  assert.equal(result.scopeSummary.existingMedicationCount,2);
  assert.equal(result.totalPairs,6);
  assert.equal(result.checkedPairs.filter((pair:any)=>pair.comparisonType==='WITHIN_NEW').length,1);
  assert.equal(result.checkedPairs.filter((pair:any)=>pair.comparisonType==='NEW_VS_EXISTING').length,4);
  assert.equal(result.checkedPairs.filter((pair:any)=>pair.comparisonType==='EXISTING_VS_EXISTING').length,1);
  assert.equal(result.unknownPairs,6);
});

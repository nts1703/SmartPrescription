import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const artifacts={

  'prisma/migrations/0001_initial/migration.sql':
  '4f7f94a80ef616e7282fadfc473bde2f70f65d92f117310d2085f0dbaafc0373',

  'prisma/migrations/0002_extend_drug_catalog/migration.sql':
  'cf1c0f07be30805bd6aa2939d61ba0c41d3673788868fda7993802538ae8bd77',

  'prisma/migrations/0003_interaction_safety/migration.sql':
  '44b8cea8c86b86f3bf21b4376bc789cb08f3d18b62d2a7b48edb01d7f9839c6c',

  'prisma/migrations/0004_ingredient_mapping_governance/migration.sql':
  '841895bd1a209bdceb206043a33e829e6b6c756fc76e15d26aeeaaab8834e5fa',

  'prisma/migrations/0005_guest_and_medication_context/migration.sql':
  'ed713dca0c8e9b31f850a1f083fe7321e01002132c1095ecebce5c2936b78407',

  'prisma/migrations/0006_catalog_governance/migration.sql':
  '69c96f5e834a814e7b17b6ae9e583800a081efce70a366f6cbfe9c7226484d18',

  'data/import_catalog_v1/manifest.json':
  'd0946ef455b1786a86fdf2ec3baab7eba315f1e58b4791e6ca0935a0352c9e2d',

  'data/import_catalog_v1/alias.jsonl':
  '43c26ff33428da334d1a97f06734e130da90c172c7783d375f6a185c43ff2434',

  'data/import_catalog_v1/dav_ing.jsonl':
  'b37ec5b1a533a1b0f3d644ac0bf11ac9ed5266a05ca4c38f981a5eabb485eec9',

  'data/import_catalog_v1/dd_ing.jsonl':
  '9933e3e88b0d80b07a4895ffaa82d6b4da2cdbe11f15638f4baebd00f1a001ea',

  'data/import_catalog_v1/document.jsonl':
  '8fab7751dd53c2f3203ad18be5ec27d9c5492877d9f440baa4d2b22c9f3b8474',

  'data/import_catalog_v1/drug.jsonl':
  'c43f32262088d5b0287af858a4b435b2b4e3c1295103a6b0e523f01d9a053671',

  'data/import_catalog_v1/interaction.jsonl':
  'f6a2836bd934e6d359b4a3e6762bcc653eea4b711592a64ba2637596730ebef4',

  'data/import_catalog_v1/link.jsonl':
  '99ba3cb0d05131d14d807166d425828953370dae24246cf37d2b30216b928f39',

  'data/reports/database_v2_6/normalized_strength_v26.jsonl':
  '1f7dd13f6238c8eefdcb05339c61d2a7969abf87f6c798dec56c9c6976964979',

  'data/reports/database_v2_6/document_metadata_v26.jsonl':
  '87aae8c9f270b1d68d2af9ed915d9323b8aafb350c2fba348441c7b0f902bfcb'
};

export async function verifyArtifacts(){

  for(const [file,expected] of Object.entries(artifacts)){

    assert.ok(
      fs.existsSync(file),
      'Missing artifact: '+file
    );

    const hash=crypto.createHash('sha256');

    for await(
      const chunk of fs.createReadStream(file)
    ){

      hash.update(chunk);
    }

    assert.equal(
      hash.digest('hex'),
      expected,
      'Artifact checksum mismatch: '+file
    );

    console.log('PASS: Artifact',file);
  }

  const manifest=JSON.parse(

    fs.readFileSync(
      'data/import_catalog_v1/manifest.json',
      'utf8'
    )
  );

  assert.equal(
    manifest.versionId,
    'sp26v1_version'
  );

  assert.equal(
    manifest.clinicalVerified,
    false
  );

  assert.equal(
    manifest.stages.length,
    7
  );

  for(const stage of manifest.stages){

    assert.equal(

      stage.sha256,

      artifacts[
        'data/import_catalog_v1/'+stage.file
      ]
    );
  }

  console.log('PASS: All 16 artifact checksums');
}

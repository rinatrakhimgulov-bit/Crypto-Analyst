'use strict';
const assert=require('node:assert/strict');
function compareEngine(modulePath,legacyPath,name){
  assert.equal(Object.hasOwn(globalThis,name),false,'unexpected pre-existing global: '+name);
  const actual=require(modulePath).default;
  assert.equal(Object.hasOwn(globalThis,name),false,'ESM must not publish global: '+name);
  const legacy=require(legacyPath);
  assert.deepEqual(Object.keys(actual),Object.keys(legacy),'API surface: '+name);
  assert.equal(Object.isFrozen(actual),true,'immutable API: '+name);
  return Object.freeze({...actual,analyze(...args){
    const baselineArgs=structuredClone(args);
    const result=actual.analyze(...args);
    assert.deepEqual(result,legacy.analyze(...baselineArgs),'legacy/new result parity: '+name);
    return result;
  }});
}
module.exports={compareEngine};

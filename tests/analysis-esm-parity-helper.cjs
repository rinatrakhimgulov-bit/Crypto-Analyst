'use strict';
const assert=require('node:assert/strict');
function compareEngine(modulePath,legacyPath,name,methods=['analyze']){
  assert.equal(Object.hasOwn(globalThis,name),false,'unexpected pre-existing global: '+name);
  const actual=require(modulePath).default;
  assert.equal(Object.hasOwn(globalThis,name),false,'ESM must not publish global: '+name);
  const legacy=require(legacyPath);
  assert.deepEqual(Object.keys(actual),Object.keys(legacy),'API surface: '+name);
  assert.equal(Object.isFrozen(actual),true,'immutable API: '+name);
  const wrapped={...actual};
  for(const method of methods){
    assert.equal(typeof actual[method],'function');
    wrapped[method]=(...args)=>{
      const baselineArgs=structuredClone(args);
      const result=actual[method](...args);
      assert.deepEqual(result,legacy[method](...baselineArgs),'legacy/new result parity: '+name+'.'+method);
      return result;
    };
  }
  return Object.freeze(wrapped);
}
module.exports={compareEngine};

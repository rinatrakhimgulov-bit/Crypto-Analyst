'use strict';
const LAYER_DEPENDENCIES = Object.freeze({
  core: ['core'], data: ['core', 'data'], analysis: ['core', 'analysis'],
  journal: ['core', 'data', 'journal'], research: ['core', 'data', 'analysis', 'journal', 'research'],
  chart: ['core', 'analysis', 'chart'], scanner: ['core', 'data', 'analysis', 'application', 'scanner'],
  application: ['core', 'data', 'analysis', 'journal', 'chart', 'scanner', 'application', 'legacy'],
  ui: ['core', 'data', 'analysis', 'journal', 'chart', 'scanner', 'application', 'ui', 'legacy'],
  legacy: [], build: ['core', 'data', 'analysis', 'journal', 'research', 'chart', 'scanner', 'application', 'ui', 'legacy', 'build']
});
const FORMATS = new Set(['commonjs', 'esm', 'umd-global', 'browser-script', 'legacy-fragments', 'css', 'json', 'html-template']);
const MIGRATION_STATES = new Set(['isolated-factory', 'esm-module', 'commonjs-module', 'global-compat', 'legacy', 'asset', 'build-only']);
function validateModuleRegistry(registry) {
  const errors = [], add = (code, detail) => errors.push({ code, detail });
  if (!registry || typeof registry !== 'object' || registry.schemaVersion !== 1 || registry.architecture !== 'modular-monolith' || !Array.isArray(registry.modules))
    return { valid:false, errors:[{code:'REGISTRY_SCHEMA_INVALID',detail:'Expected schemaVersion 1 modular-monolith registry.'}], topologicalOrder:[], summary:null };
  const modules=registry.modules, byId=new Map(), fileOwner=new Map();
  for (const module of modules) {
    if (!module || typeof module!=='object' || typeof module.id!=='string' || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(module.id)) { add('MODULE_ID_INVALID',String(module&&module.id)); continue; }
    if (byId.has(module.id)) add('MODULE_ID_DUPLICATE',module.id); else byId.set(module.id,module);
    if (!Object.hasOwn(LAYER_DEPENDENCIES,module.layer)) add('MODULE_LAYER_INVALID',module.id+':'+module.layer);
    if (!FORMATS.has(module.format)) add('MODULE_FORMAT_INVALID',module.id+':'+module.format);
    if (!MIGRATION_STATES.has(module.migrationState)) add('MIGRATION_STATE_INVALID',module.id+':'+module.migrationState);
    if (!Array.isArray(module.files)||!module.files.length) add('MODULE_FILES_INVALID',module.id);
    else for(const file of module.files){
      if(typeof file!=='string'||!file.startsWith('src/')||file.startsWith('/')||file.split(/[\\/]/).includes('..')){add('MODULE_PATH_INVALID',module.id+':'+String(file));continue;}
      if(fileOwner.has(file))add('MODULE_PATH_DUPLICATE',file+' owned by '+fileOwner.get(file)+' and '+module.id);else fileOwner.set(file,module.id);
    }
    if(!Array.isArray(module.dependsOn)||module.dependsOn.some(x=>typeof x!=='string')||new Set(module.dependsOn).size!==module.dependsOn.length)add('MODULE_DEPENDENCIES_INVALID',module.id);
  }
  for(const module of modules){
    if(!module||!byId.has(module.id)||!Array.isArray(module.dependsOn))continue;
    for(const dependencyId of module.dependsOn){
      const dependency=byId.get(dependencyId);
      if(!dependency){add('DEPENDENCY_NOT_FOUND',module.id+' -> '+dependencyId);continue;}
      if(!(LAYER_DEPENDENCIES[module.layer]||[]).includes(dependency.layer))add('LAYER_DEPENDENCY_FORBIDDEN',module.id+'('+module.layer+') -> '+dependency.id+'('+dependency.layer+')');
      if(dependencyId===module.id)add('DEPENDENCY_SELF_REFERENCE',module.id);
    }
  }
  const indegree=new Map([...byId.keys()].map(id=>[id,0])),consumers=new Map([...byId.keys()].map(id=>[id,[]]));
  for(const module of modules){if(!module||!byId.has(module.id)||!Array.isArray(module.dependsOn))continue;for(const dep of module.dependsOn){if(!byId.has(dep))continue;indegree.set(module.id,indegree.get(module.id)+1);consumers.get(dep).push(module.id);}}
  const ready=[...indegree].filter(([,n])=>n===0).map(([id])=>id).sort(),topologicalOrder=[];
  while(ready.length){const id=ready.shift();topologicalOrder.push(id);for(const consumer of consumers.get(id)){indegree.set(consumer,indegree.get(consumer)-1);if(indegree.get(consumer)===0){ready.push(consumer);ready.sort();}}}
  if(topologicalOrder.length!==byId.size)add('DEPENDENCY_CYCLE','Module dependency graph contains a cycle.');
  const summary={modules:modules.length,sourceFiles:fileOwner.size,byLayer:{},byMigrationState:{}};
  for(const module of modules){if(!module||typeof module!=='object')continue;summary.byLayer[module.layer]=(summary.byLayer[module.layer]||0)+1;summary.byMigrationState[module.migrationState]=(summary.byMigrationState[module.migrationState]||0)+1;}
  return {valid:errors.length===0,errors,topologicalOrder,summary};
}
module.exports={LAYER_DEPENDENCIES,validateModuleRegistry};

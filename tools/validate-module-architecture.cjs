'use strict';
const fs=require('node:fs'),path=require('node:path');
const {validateModuleRegistry}=require('../src/core/module-contract.cjs');
const ROOT=path.resolve(__dirname,'..');
function walk(directory,root){const out=[];for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const full=path.join(directory,entry.name);if(entry.isDirectory())out.push(...walk(full,root));else if(entry.isFile())out.push(path.relative(root,full).split(path.sep).join('/'));}return out;}
function validateRepository(root=ROOT){
 root=path.resolve(root);
 const registry=JSON.parse(fs.readFileSync(path.join(root,'src/app/module-registry.json'),'utf8'));
 const result=validateModuleRegistry(registry),errors=[...result.errors],owned=new Set();
 for(const module of registry.modules)for(const relative of module.files||[]){const full=path.resolve(root,relative);if(!full.startsWith(root+path.sep)||!fs.existsSync(full)||!fs.statSync(full).isFile())errors.push({code:'SOURCE_FILE_MISSING',detail:module.id+':'+relative});owned.add(relative);}
 const actual=walk(path.join(root,'src'),root).sort();
 for(const file of actual)if(!owned.has(file))errors.push({code:'SOURCE_FILE_UNREGISTERED',detail:file});
 for(const file of owned)if(!actual.includes(file))errors.push({code:'SOURCE_REGISTRY_STALE',detail:file});
 const buildManifest=JSON.parse(fs.readFileSync(path.join(root,'src/app/build-manifest.json'),'utf8')),referenced=[];
 for(const slot of Object.values(buildManifest.slots||{}))for(const part of slot||[])if(part&&typeof part.path==='string')referenced.push(part.path);
 for(const file of new Set(referenced))if(!owned.has(file))errors.push({code:'BUILD_SOURCE_UNREGISTERED',detail:file});
 if(errors.length){const error=new Error('MODULAR_ARCHITECTURE_INVALID: '+errors.map(x=>x.code+':'+x.detail).join('; '));error.validation={...result,valid:false,errors};throw error;}
 return {...result,valid:true,errors:[],summary:{...result.summary,buildManifestSources:new Set(referenced).size}};
}
if(require.main===module){const r=validateRepository();console.log(JSON.stringify({valid:r.valid,...r.summary,topologicalOrder:r.topologicalOrder},null,2));}
module.exports={validateRepository};

'use strict';

// Independent analysis-to-presentation boundary; the renderer never runs an engine.
// The current UI adapter receives the same raw results as the frozen implementation.
function createMarketPresentationCoordinator({runB2Analysis,present}={}){
  if(typeof runB2Analysis!=='function'||typeof present!=='function')throw new TypeError('Presentation dependencies required');
  return function presentMarket(dataset,analysis){
    let b2Result;
    try {
      b2Result = runB2Analysis(dataset);
    } catch (error) {
      b2Result = { status: 'BLOCKED', stage: 'B2-runtime', reasons: [error && error.message ? error.message : 'B2_RUNTIME_ERROR'] };
    }
    return present({dataset,analysis,b2Result});
  };
}
module.exports={createMarketPresentationCoordinator};

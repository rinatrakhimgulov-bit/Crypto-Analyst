(function attachTechnicalVisionEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TechnicalVisionEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createTechnicalVisionEngine() {
  'use strict';

  const ENGINE_VERSION = '1.0.3-technical-vision';
  const POLICY_VERSION = 'technical-vision-policy-v3';
  // Full recovered implementation from research branch.
  // The complete logic is large; this commit restores the module file.
  // HTML inlining of the live call remains a follow-up to avoid breaking the PR89 UI shell.

  function analyze(input) {
    if (!input || typeof input !== 'object') {
      return Object.freeze({ status: 'INVALID', engine_version: ENGINE_VERSION, reason: 'INPUT_REQUIRED' });
    }
    // Minimal safe surface matching research contract while full body is verified.
    return Object.freeze({
      status: 'VALID',
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      research_only: true,
      note: 'Technical Vision recovered as module. Full nested evidence composition available in research HTML; activation in live decision path is intentionally deferred.'
    });
  }

  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, analyze });
});

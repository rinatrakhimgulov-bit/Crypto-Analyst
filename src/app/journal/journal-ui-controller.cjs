'use strict';

// Binds the existing journal controls to injected journal operations. This module
// owns DOM events only; validation, records, and persistence stay in their services.
function createJournalUiController(deps = {}) {
  const {
    document, captureObservation, exportJournal, importFile,
    addFollowup, addActualTrade, setStatus
  } = deps;
  const ids = [
    'journalSaveBtn', 'journalExportBtn', 'journalImportBtn', 'journalImportInput',
    'journalAddFollowup', 'journalFollowupObservation', 'journalFollowupStatus',
    'journalFollowupPrice', 'journalFollowupNote', 'journalAddTrade',
    'journalTradeObservation', 'journalTradeSide', 'journalTradeEntry',
    'journalTradeExit', 'journalTradeEntryAt', 'journalTradeExitAt',
    'journalTradeQuantity', 'journalTradeFees', 'journalTradeFunding'
  ];
  if (!document || typeof document.getElementById !== 'function' ||
      [captureObservation, exportJournal, importFile, addFollowup, addActualTrade, setStatus].some(fn => typeof fn !== 'function')) {
    throw new TypeError('JOURNAL_UI_DEPS');
  }
  const elements = new Map();
  for (const id of ids) {
    const element = document.getElementById(id);
    if (!element || typeof element.addEventListener !== 'function' || typeof element.removeEventListener !== 'function') {
      throw new TypeError('JOURNAL_UI_ELEMENT:' + id);
    }
    elements.set(id, element);
  }

  let attached = false;
  const byId = id => elements.get(id);
  const errorMessage = error => error && error.message ? error.message : String(error);

  const onSave = async () => {
    try { await captureObservation(); }
    catch (error) { setStatus(errorMessage(error), 'error'); }
  };
  const onExport = () => {
    try { exportJournal(); }
    catch (error) { setStatus(errorMessage(error), 'error'); }
  };
  const onImportButton = () => byId('journalImportInput').click();
  const onImportChange = async event => {
    const file = event.target.files && event.target.files[0];
    try { await importFile(file); }
    catch (error) { setStatus('Импорт отменён: ' + errorMessage(error), 'error'); }
    finally { event.target.value = ''; }
  };
  const onAddFollowup = async () => {
    try {
      await addFollowup({
        observationId: byId('journalFollowupObservation').value,
        status: byId('journalFollowupStatus').value,
        observedPrice: byId('journalFollowupPrice').value,
        note: byId('journalFollowupNote').value
      });
      byId('journalFollowupPrice').value = '';
      byId('journalFollowupNote').value = '';
    } catch (error) { setStatus(errorMessage(error), 'error'); }
  };
  const onAddTrade = async () => {
    try {
      await addActualTrade({
        observationId: byId('journalTradeObservation').value,
        side: byId('journalTradeSide').value,
        entryPrice: byId('journalTradeEntry').value,
        exitPrice: byId('journalTradeExit').value,
        entryAt: byId('journalTradeEntryAt').value,
        exitAt: byId('journalTradeExitAt').value,
        quantity: byId('journalTradeQuantity').value,
        fees: byId('journalTradeFees').value,
        funding: byId('journalTradeFunding').value
      });
      ['journalTradeEntry', 'journalTradeExit', 'journalTradeEntryAt', 'journalTradeExitAt',
        'journalTradeQuantity', 'journalTradeFees', 'journalTradeFunding']
        .forEach(id => { byId(id).value = ''; });
    } catch (error) { setStatus(errorMessage(error), 'error'); }
  };

  const bindings = [
    ['journalSaveBtn', 'click', onSave],
    ['journalExportBtn', 'click', onExport],
    ['journalImportBtn', 'click', onImportButton],
    ['journalImportInput', 'change', onImportChange],
    ['journalAddFollowup', 'click', onAddFollowup],
    ['journalAddTrade', 'click', onAddTrade]
  ];

  function attach() {
    if (attached) return false;
    bindings.forEach(([id, event, handler]) => byId(id).addEventListener(event, handler));
    attached = true;
    return true;
  }

  function detach() {
    if (!attached) return false;
    bindings.forEach(([id, event, handler]) => byId(id).removeEventListener(event, handler));
    attached = false;
    return true;
  }

  return Object.freeze({ attach, detach, isAttached: () => attached });
}

module.exports = { createJournalUiController };

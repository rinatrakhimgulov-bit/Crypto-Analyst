export function initAppTabs({document,window,Event}){
        const chartPanel = document.getElementById('analysisTabContent');
        const journalPanel = document.getElementById('journalCard');
        const structurePanel = document.getElementById('structureTabContent');
        const scenariosPanel = document.getElementById('scenarioTabContent');

        const dataPanel = document.getElementById('dataTabContent');
        const decisionPanel = document.getElementById('decisionTabContent');
        const moveTo = (selector, target) => {
          const node = document.querySelector(selector);
          if (node) target.appendChild(node);
          return node;
        };
        // Each analytical module has one live DOM node. Cards are moved, never cloned.
        const dataCard = document.getElementById('connStatus')?.closest('.card');
        const b2Card = document.getElementById('b2StructureCard');
        const technicalVisionCard = document.getElementById('technicalVisionCard');
        const advancedCard = document.getElementById('advancedAnalyticsCard');
        const decisionCard = document.getElementById('decisionBadge')?.closest('.card');
        const b7Card = document.getElementById('b7SetupCard');
        const buttons = {
          analysis: document.getElementById('analysisTabBtn'),
          structure: document.getElementById('structureTabBtn'),
          scenarios: document.getElementById('scenariosTabBtn'),
          data: document.getElementById('dataTabBtn'),
          decision: document.getElementById('decisionTabBtn'),
          journal: document.getElementById('journalTabBtn')
        };
        const panels = {
          analysis: [chartPanel],
          structure: [structurePanel],
          scenarios: [scenariosPanel],
          data: [dataPanel],
          decision: [decisionPanel],
          journal: [journalPanel]
        };
        function activateTab(name) {
          const active = Object.prototype.hasOwnProperty.call(panels, name) ? name : 'analysis';
          if (active === 'structure') {
            [b2Card, technicalVisionCard].filter(Boolean).forEach(card => structurePanel.appendChild(card));
            moveTo('#avwapCard', structurePanel);
          } else if (active === 'scenarios') {
            [b7Card].filter(Boolean).forEach(card => scenariosPanel.appendChild(card));
          } else if (active === 'data') {
            [dataCard, advancedCard].filter(Boolean).forEach(card => dataPanel.appendChild(card));
          } else if (active === 'decision') {
            [decisionCard].filter(Boolean).forEach(card => decisionPanel.appendChild(card));
          }
          Object.keys(panels).forEach((key) => {
            panels[key].forEach((panel) => { if (panel) panel.hidden = key !== active; });
            if (buttons[key]) {
              buttons[key].setAttribute('aria-selected', String(key === active));
              buttons[key].classList.toggle('active', key === active);
            }
          });
          if (active === 'analysis') {
            window.dispatchEvent(new Event('resize'));
            window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
          }
        }
        Object.keys(buttons).forEach(key => buttons[key]?.addEventListener('click', () => activateTab(key)));
        activateTab('analysis');
      }

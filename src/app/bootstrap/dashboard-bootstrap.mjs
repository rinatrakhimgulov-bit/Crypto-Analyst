export function rebuildDashboardShell({document,window,Event,setTimeout}){
  const app = document.querySelector('.app');
  if (!app || app.querySelector('.ca-shell')) return;
  const topbar = app.querySelector('.topbar');
  const tabs = app.querySelector('.app-tabs');
  if (!topbar || !tabs) return;
  const brand = topbar.querySelector('.brand');
  const shell = document.createElement('div');
  shell.className = 'ca-shell';
  const sidebar = document.createElement('aside');
  sidebar.className = 'ca-sidebar';
  sidebar.setAttribute('aria-label','Главная навигация');
  const caption = document.createElement('div');
  caption.className = 'ca-nav-caption';
  caption.textContent = 'РАБОЧЕЕ ПРОСТРАНСТВО';
  const foot = document.createElement('div');
  foot.className = 'ca-sidebar-foot';
  foot.textContent = 'Рыночная аналитика · Данные и сигналы требуют проверки';
  const main = document.createElement('main');
  main.className = 'ca-main';
  if (brand) sidebar.appendChild(brand);
  sidebar.append(caption, tabs, foot);
  const existing = Array.from(app.childNodes);
  app.appendChild(shell);
  shell.append(sidebar, main);
  existing.forEach(node => {
    if (node !== shell && node.parentNode === app) main.appendChild(node);
  });
  const tabLabels = [
    ['analysisTabBtn','График'],
    ['structureTabBtn','Структура'],
    ['scenariosTabBtn','Сценарии'],
    ['journalTabBtn','Журнал']
  ];
  tabLabels.forEach(([id,label]) => {
    const button = document.getElementById(id);
    if (button) button.textContent = label;
  });
  const chartTitle = document.getElementById('chartTitle');
  if (chartTitle) chartTitle.textContent = 'Технический график';
  const chartHint = document.getElementById('chartHint');
  if (chartHint) chartHint.textContent = 'Свечи, структура и уровни рынка · Перетаскивание для прокрутки · Масштабирование жестом';

  // Retain the existing right-hand card rail as the second grid column.
  // All analytics cards already live inside it; reusing it avoids an empty
  // grid column and preserves the original nodes and their event handlers.
  const chartPanel = document.getElementById('analysisTabContent');
  const insightRail = chartPanel?.querySelector(':scope > .side-stack');
  if (insightRail) {
    insightRail.classList.add('ca-insight-rail');
    insightRail.setAttribute('aria-label','Панель рыночной аналитики');
  }

  const title = document.createElement('div');
  title.className = 'ca-section-kicker';
  title.textContent = 'MARKET WORKSPACE';
  title.style.cssText = 'display:none';
  main.insertBefore(title, topbar);
  window.dispatchEvent(new Event('resize'));
  setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
}

"use strict";
(() => {
  const root = document.documentElement;
  const shell = document.querySelector(".signals-shell");
  const terminal = document.getElementById("terminalPanel");
  const scanner = document.getElementById("scanner");
  const feed = document.getElementById("marketFeedPanel");
  const summary = document.querySelector(".signal-summary");
  if (!shell || !terminal || !scanner || !feed) return;

  const navItems = [
    { id: "terminal", label: "Терминал", icon: "⌂" },
    { id: "markets", label: "Активы", icon: "◈" },
    { id: "signals", label: "Сигналы", icon: "↗" },
    { id: "history", label: "История", icon: "▤" },
    { id: "settings", label: "Профиль", icon: "◎" }
  ];

  const nav = document.createElement("nav");
  nav.className = "trade-bottom-nav";
  nav.setAttribute("aria-label", "Основная навигация");
  nav.innerHTML = navItems.map(item =>
    '<button type="button" data-view="' + item.id + '" aria-pressed="' + (item.id === "terminal") + '">' +
      '<span class="trade-nav-icon" aria-hidden="true">' + item.icon + '</span><span>' + item.label + '</span></button>'
  ).join("");
  shell.appendChild(nav);

  const profile = document.createElement("section");
  profile.className = "trade-profile-view";
  profile.hidden = true;
  profile.innerHTML = '<div class="panel"><div class="panel-head"><div><div class="eyebrow">ACCOUNT · SETTINGS</div><h2>Профиль и настройки</h2></div><span class="tag">TELEGRAM</span></div>' +
    '<div class="trade-profile-row"><span>Режим работы</span><b>Только анализ · READ ONLY</b></div>' +
    '<div class="trade-profile-row"><span>Экспирация сигнала</span><b id="profileExpiryValue">1 минута</b></div>' +
    '<div class="trade-profile-row"><span>Источник данных</span><b>Рыночный WebSocket</b></div>' +
    '<p class="terminal-footnote">Терминал не отправляет брокерские ордера. Сигналы не гарантируют прибыль или точность. Историческая статистика рассчитывается только по проверенным завершённым сигналам.</p></div>';
  shell.insertBefore(profile, nav);

  const intro = shell.querySelector(".signals-intro");
  const footer = shell.querySelector(".signals-footer");
  const originalTitle = terminal.querySelector(".panel-head h2");
  const setInnerTab = name => {
    const button = terminal.querySelector('.terminal-tab[data-tab="' + name + '"]');
    if (button) button.click();
  };
  const views = {
    terminal: [terminal],
    markets: [scanner, feed],
    signals: [terminal],
    history: [terminal],
    settings: [profile]
  };

  function show(view) {
    const allowed = views[view] || views.terminal;
    [terminal, scanner, feed, profile].forEach(node => {
      node.hidden = !allowed.includes(node);
    });
    if (summary) summary.hidden = view !== "terminal";
    if (intro) intro.hidden = true;
    if (footer) footer.hidden = true;
    nav.querySelectorAll("button").forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (view === "signals") setInnerTab("signal");
    if (view === "history") setInnerTab("journal");
    if (view === "terminal") setInnerTab("chart");
    if (view === "settings") {
      const expiry = document.getElementById("terminalExpiry");
      const value = profile.querySelector("#profileExpiryValue");
      if (expiry && value) value.textContent = expiry.options[expiry.selectedIndex]?.text || "—";
    }
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (view === "terminal") requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }

  scanner.addEventListener("click", event => {
    if (event.target.closest("[data-symbol]")) {
      show("terminal");
      setInnerTab("chart");
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    }
  });

  nav.addEventListener("click", event => {
    const button = event.target.closest("button[data-view]");
    if (button) show(button.dataset.view);
  });
  const expiry = document.getElementById("terminalExpiry");
  if (expiry) expiry.addEventListener("change", () => {
    const value = profile.querySelector("#profileExpiryValue");
    if (value) value.textContent = expiry.options[expiry.selectedIndex]?.text || "—";
  });

  window.addEventListener("binodex:telegram-auth", () => {
    if (root.classList.contains("telegram-miniapp")) {
      root.classList.add("trade-terminal-app");
      show("terminal");
    }
  });
  if (root.classList.contains("telegram-miniapp")) {
    root.classList.add("trade-terminal-app");
    show("terminal");
  }
})();

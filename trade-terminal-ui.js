"use strict";
(() => {
  const root = document.documentElement;
  const terminal = document.getElementById("terminalPanel");
  if (!terminal) return;
  const tabs = [
    { id: "signal", label: "Сигналы" },
    { id: "indicators", label: "Анализ" },
    { id: "forecast", label: "Стратегия" },
    { id: "calendar", label: "Календарь" },
    { id: "journal", label: "Статистика" },
    { id: "notifications", label: "Оповещения" }
  ];
  const oldTabs = terminal.querySelector(".terminal-tabs");
  if (oldTabs) oldTabs.hidden = true;
  const nav = document.createElement("nav");
  nav.className = "trade-bottom-nav";
  nav.setAttribute("aria-label", "Разделы Binarium AI");
  nav.innerHTML = tabs.map((tab,i) =>
    '<button type="button" data-pane-target="'+tab.id+'" class="'+(i===0?"active":"")+'" aria-pressed="'+(i===0)+'"><span>'+["↗","▦","◇","▣","▤","♧"][i]+'</span><small>'+tab.label+'</small></button>'
  ).join("");
  terminal.appendChild(nav);
  function show(id) {
    terminal.querySelectorAll(".terminal-tab-content").forEach(p => p.classList.toggle("active",p.dataset.pane===id));
    nav.querySelectorAll("button").forEach(b => {
      const active=b.dataset.paneTarget===id;
      b.classList.toggle("active",active);
      b.setAttribute("aria-pressed",String(active));
    });
    const source=terminal.querySelector('.terminal-tab[data-tab="'+id+'"]');
    if(source) source.click();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  nav.addEventListener("click",event=>{
    const button=event.target.closest("button[data-pane-target]");
    if(button) show(button.dataset.paneTarget);
  });
  const result=terminal.querySelector("#terminalResult");
  if(result) result.setAttribute("aria-live","polite");
  const heading=terminal.querySelector(".panel-head h2");
  if(heading) heading.textContent="Торговый терминал";
  root.classList.add("binarium-terminal-app");
  show("signal");
  window.addEventListener("binarium:telegram-auth",()=>root.classList.add("binarium-terminal-app"));
})();
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const STORE = "binodex-live-terminal-v4";
  const symbols = [
    {symbol:"USD/JPY",type:"FOREX",otc:false},{symbol:"USD/CAD",type:"FOREX",otc:false},
    {symbol:"EUR/USD",type:"FOREX",otc:false},{symbol:"GBP/USD",type:"FOREX",otc:false},
    {symbol:"EUR/JPY",type:"FOREX",otc:false},{symbol:"AUD/USD",type:"FOREX",otc:false},
    {symbol:"GBP/JPY",type:"FOREX",otc:false},{symbol:"EUR/GBP",type:"FOREX",otc:false},
    {symbol:"USD/CHF",type:"FOREX",otc:false},{symbol:"NZD/USD",type:"FOREX",otc:false},
    {symbol:"USD/JPY",type:"OTC",otc:true},{symbol:"USD/CAD",type:"OTC",otc:true},
    {symbol:"EUR/USD",type:"OTC",otc:true},{symbol:"GBP/USD",type:"OTC",otc:true}
  ];
  const feeds = new Map();
  let selected = {symbol:"USD/JPY",otc:true};
  let signals = [];
  let trades = [];
  let balance = 0;
  let sessionStart = 0;
  let running = false;
  let scanTimer = null;
  let pendingTrade = null;
  try { const unresolved=JSON.parse(localStorage.getItem("binodex_pending_order")||"null"); if(unresolved&&unresolved.reqId) pendingTrade=unresolved; } catch {}
  let brokerBalanceSeen = false;
  let brokerAvailable = 0;
  let brokerTradeIds = new Set();
  let lastTickAt = 0;
  const money = n => "$" + Number(n).toFixed(2);
  const keyOf = (s, otc) => s + (otc ? "|OTC" : "|FOREX");
  const currentKey = () => keyOf(selected.symbol, selected.otc);
  const intervalMs = () => ({ "5s":5000,"10s":10000,"15s":15000,"30s":30000,"45s":45000,"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000 }[$("timeframe")?.value || "1m"] || 60000);
  const expiryMs = () => Math.max(5000, Number($("expiry")?.value || 60) * 1000);
  const currentFeed = () => feeds.get(currentKey()) || [];
  const priceFormat = n => n < 10 ? n.toFixed(5) : n < 100 ? n.toFixed(3) : n.toFixed(2);
  const safe = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function parseTick(detail) {
    let v = detail && (detail.event || detail.data || detail);
    if (Array.isArray(v)) v = v.length > 1 ? v[1] : v[0];
    if (Array.isArray(v) && v.length > 1 && typeof v[1] === "object") v = v[1];
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
    if (!v || typeof v !== "object") return null;
    const candidate = v.data && typeof v.data === "object" ? v.data : v;
    const price = Number(candidate.price ?? candidate.close ?? candidate.last ?? candidate.rate ?? candidate.value);
    const rawTime = Number(candidate.timestamp ?? candidate.time ?? candidate.ts ?? detail.receivedAt ?? Date.now());
    if (!Number.isFinite(price) || price <= 0) return null;
    const time = rawTime < 1e12 ? rawTime * 1000 : rawTime;
    const rawSymbol = String(candidate.symbol || $("feedSymbol")?.value || selected.symbol).toUpperCase();
    const otc = /-OTC$/.test(rawSymbol);
    const symbol = rawSymbol.replace(/-OTC$/,"");
    return {price,time,symbol,otc};
  }
  function storeTick(tick) {
    const k = keyOf(tick.symbol, tick.otc);
    const list = feeds.get(k) || [];
    if (!list.length || tick.time >= list[list.length - 1].time) {
      list.push(tick);
      if (list.length > 2500) list.splice(0, list.length - 2500);
      feeds.set(k, list);
    }
    lastTickAt = Date.now();
    scan();
    if (k === currentKey()) {
      updateLiveStatus();
      renderChart();
    }
  }
  window.addEventListener("binodex:tick", e => {
    const tick = parseTick(e.detail);
    if (tick) storeTick(tick);
  });
  window.addEventListener("binodex:feedstatus", e => {
    const d = e.detail || {};
    const el = $("connectionText");
    if (el) el.textContent = String(d.state || "WS").toUpperCase();
    updateLiveStatus();
  });
  window.addEventListener("binodex:brokerstatus", e => {
    const d=e.detail||{}, el=$("brokerState");
    if(el)el.textContent=String(d.state||"unknown").toUpperCase();
    if($("brokerConnect"))$("brokerConnect").disabled=d.state==="connected"||d.state==="connecting"||d.state==="authenticating";
    if($("brokerDisconnect"))$("brokerDisconnect").disabled=d.state!=="connected";
    if(d.state!=="connected" && running) stopAgent("Торговый канал потерян. Автотрейдер остановлен; новые ордера не отправляются.");
    if($("agentStatus") && d.message)$("agentStatus").textContent=d.message;
  });
  window.addEventListener("binodex:brokerbalance", e => {
    const d=e.detail||{}, demo=d.demo||{};
    const total=Number(demo.total), available=Number(demo.available), locked=Number(demo.locked);
    if(Number.isFinite(total)){
      if(!brokerBalanceSeen){sessionStart=total;brokerBalanceSeen=true;}
      balance=total;brokerAvailable=Number.isFinite(available)?available:brokerAvailable;renderStats();save();
    }
    if($("brokerBalance"))$("brokerBalance").textContent="DEMO: "+money(Number.isFinite(total)?total:0)+" · доступно "+money(Number.isFinite(available)?available:0)+" · заблокировано "+money(Number.isFinite(locked)?locked:0);
  });
  window.addEventListener("binodex:brokertradeopened", e => {
    const d=e.detail||{}, t=d.trade||{};
    if(pendingTrade && d.reqId===pendingTrade.reqId){pendingTrade.id=t.id;pendingTrade.opened=true;try{localStorage.setItem("binodex_pending_order",JSON.stringify(pendingTrade));}catch{}}
    if($("agentStatus"))$("agentStatus").textContent="Брокер подтвердил открытие DEMO-сделки "+safe(t.pair?.coinName||t.pair?.symbolCoin||"")+" · "+safe(t.tradeType||"")+" · "+money(Number(t.amount)||0)+". Ожидание TRADE_CLOSED.";
  });
  window.addEventListener("binodex:brokertradeclosed", e => {
    const t=e.detail?.trade||{};
    if(!t.id||t.isDemo!==true||brokerTradeIds.has(t.id))return;
    brokerTradeIds.add(t.id);
    const result=Number(t.pnl);
    const amount=Number(t.amount);
    const asset=t.pair?.coinName||t.pair?.symbolCoin||"";
    if(!Number.isFinite(result))return;
    const demoBalance=Number(e.detail?.balance?.demo?.total);
    if(Number.isFinite(demoBalance))balance=demoBalance;
    trades.push({time:new Date(t.closingTime||Date.now()).toLocaleTimeString("ru-RU"),asset,side:t.tradeType,stake:Number.isFinite(amount)?amount:0,result,balance,entry:Number(t.openPrice),exit:Number(t.closingPrice),brokerId:t.id});
    if(trades.length>300)trades=trades.slice(-300);
    if(pendingTrade && pendingTrade.id===t.id){pendingTrade=null;try{localStorage.removeItem("binodex_pending_order");}catch{}if($("brokerReconcile"))$("brokerReconcile").hidden=true;}
    renderStats();renderHistory();save();
    if($("agentStatus"))$("agentStatus").textContent="Сделка закрыта брокером. PnL "+(result>=0?"+":"")+money(result)+" · цена закрытия "+(Number.isFinite(Number(t.closingPrice))?priceFormat(Number(t.closingPrice)):"—")+".";
    const target=Number($("target").value)||20,stop=Number($("stop").value)||15;
    if(balance-sessionStart>=target)stopAgent("Достигнута цель прибыли по балансу брокера. Автотрейдер остановлен.");
    else if(balance-sessionStart<=-stop)stopAgent("Достигнут лимит убытка по балансу брокера. Автотрейдер остановлен.");
  });
  window.addEventListener("binodex:brokererror", e => { if($("agentStatus"))$("agentStatus").textContent="Ошибка брокера: "+String(e.detail?.message||"неизвестная ошибка"); });
  $("brokerConnect")?.addEventListener("click", async () => {
    try { await window.BinodexBroker.connect(); }
    catch(error) { if($("agentStatus"))$("agentStatus").textContent="Не удалось подключить брокер: "+error.message; }
  });
  $("brokerDisconnect")?.addEventListener("click", () => window.BinodexBroker.disconnect());
  if(pendingTrade && $("brokerReconcile"))$("brokerReconcile").hidden=false;
  $("brokerReconcile")?.addEventListener("click", () => {
    if(!confirm("Снимайте блокировку только после проверки истории и открытых сделок в DEMO-кабинете Binodex. Подтверждаете, что неопределённого активного ордера нет?"))return;
    pendingTrade=null;try{localStorage.removeItem("binodex_pending_order");}catch{}
    $("brokerReconcile").hidden=true;
    if($("agentStatus"))$("agentStatus").textContent="Блокировка снята после ручной сверки. Автотрейдер можно запускать после проверки баланса.";
  });

  function updateLiveStatus() {
    const list = currentFeed();
    const age = list.length ? Math.max(0, Date.now() - list[list.length - 1].time) : Infinity;
    const fresh = age < Math.max(15000, intervalMs() * 2);
    const source = $("chartSourceTag");
    if (source) source.textContent = fresh ? "LIVE WS" : (list.length ? "STALE DATA" : (!selected.otc && forexMarketClosed() ? "FOREX MARKET CLOSED" : "WAITING FOR WS"));
    const p = $("chartPrice");
    if (p && list.length) p.textContent = priceFormat(list[list.length - 1].price);
    if ($("connectionText")) $("connectionText").textContent = fresh ? "LIVE MARKET DATA" : (!selected.otc && forexMarketClosed() ? "FOREX CLOSED · OTC AVAILABLE" : "WS · READ ONLY");
  }
  function ema(a, n) {
    if (a.length < n) return null;
    const k = 2 / (n + 1);
    let v = a[0];
    for (let i=1;i<a.length;i++) v = a[i] * k + v * (1-k);
    return v;
  }
  function rsi(a, n=14) {
    if (a.length < n + 1) return null;
    let up=0, down=0;
    for (let i=a.length-n;i<a.length;i++) {
      const d=a[i]-a[i-1]; if (d>0) up+=d; else down-=d;
    }
    if (down===0) return 100;
    return 100 - 100/(1+up/down);
  }
  function candles(list, tfMs=intervalMs()) {
    const out=[];
    for (const tick of list) {
      const bucket=Math.floor(tick.time/tfMs)*tfMs;
      let c=out[out.length-1];
      if (!c || c.time!==bucket) {
        c={time:bucket,open:tick.price,high:tick.price,low:tick.price,close:tick.price,volume:1};
        out.push(c);
      } else {
        c.high=Math.max(c.high,tick.price); c.low=Math.min(c.low,tick.price); c.close=tick.price; c.volume++;
      }
    }
    return out;
  }
  function analyze(list) {
    if (!list || list.length < 55) return {direction:"WAIT",votes:0,buy:0,sell:0,voteStrength:0,reason:"Нужно минимум 55 ценовых обновлений",rsi:null,atr:null,prices:[]};
    const prices=list.map(x=>x.price);
    const last=prices[prices.length-1];
    const e9=ema(prices.slice(-90),9), e21=ema(prices.slice(-120),21), e50=ema(prices.slice(-180),50);
    const r=rsi(prices);
    const fast=ema(prices.slice(-80),12), slow=ema(prices.slice(-100),26);
    const mean=prices.slice(-20).reduce((a,b)=>a+b,0)/20;
    const variance=prices.slice(-20).reduce((a,b)=>a+(b-mean)*(b-mean),0)/20;
    const sd=Math.sqrt(variance);
    const roc=(last/prices[prices.length-6]-1)*10000;
    const recent=prices.slice(-15);
    const prior=prices.slice(-30,-15);
    const recentMove=recent[recent.length-1]-recent[0];
    const priorMove=prior[prior.length-1]-prior[0];
    const strategy=$("strategySelect")?.value || "consensus";
    const sign=v=>v>0?1:v<0?-1:0;
    const z=(last-mean)/(sd||1e-12);
    const localHigh=Math.max(...prices.slice(-21,-1)),localLow=Math.min(...prices.slice(-21,-1));
    const momentum5=prices[prices.length-1]-prices[prices.length-6];
    const momentum10=prices[prices.length-1]-prices[prices.length-11];
    let votes=[];
    if(strategy==="trend") votes=[sign(e9-e21),sign(last-e50),sign(fast-slow),sign(recentMove),sign(priorMove),sign(recentMove-priorMove),sign(last-mean),sign(ema(prices.slice(-100),34)-e50)];
    else if(strategy==="momentum") votes=[sign(roc),sign(momentum5),sign(momentum10),r>55?1:r<45?-1:0,sign(recentMove),sign(recentMove-priorMove),sign(fast-slow),sign(last-e9)];
    else if(strategy==="reversion") votes=[z<-.7?1:z>.7?-1:0,r<35?1:r>65?-1:0,last<mean?1:last>mean?-1:0,last<mean-sd?1:last>mean+sd?-1:0,sign(mean-last),sign(e9-last),sign(fast-slow)*-1,sign(momentum5)*-1];
    else if(strategy==="breakout") votes=[last>localHigh?1:last<localLow?-1:0,sign(momentum5),sign(momentum10),sign(recentMove),sign(recentMove-priorMove),sign(e9-e21),sign(last-e50),sign(fast-slow)];
    else if(strategy==="priceaction") votes=[sign(momentum5),sign(momentum10),sign(recentMove),sign(recentMove-priorMove),last>localHigh?1:last<localLow?-1:0,sign(last-prices[prices.length-2]),sign(prices[prices.length-2]-prices[prices.length-3]),sign(prices[prices.length-3]-prices[prices.length-4])];
    else votes=[sign(e9-e21),sign(last-e50),sign(fast-slow),r>55?1:r<45?-1:0,sign(roc),z>.15?1:z<-.15?-1:0,sign(recentMove),sign(recentMove-priorMove)];
    const buy=votes.filter(x=>x===1).length;
    const sell=votes.filter(x=>x===-1).length;
    const threshold=Math.max(3,Math.min(8,Number($("strategyThreshold")?.value || 6)));
    const direction=buy>=threshold && buy>sell?"UP":sell>=threshold && sell>buy?"DOWN":"WAIT";
    const atrWindow=prices.slice(-15);
    const atr=atrWindow.slice(1).reduce((sum,p,i)=>sum+Math.abs(p-atrWindow[i]),0)/(atrWindow.length-1);
    return {direction,buy,sell,votes:Math.max(buy,sell),voteStrength:Math.max(buy,sell),rsi:r,atr,mean,sd,roc,e9,e21,prices};
  }
  function scan() {
    const market=$("market")?.value || "all";
    signals=symbols.filter(s=>market==="all"||(market==="forex"&&!s.otc)||(market==="otc"&&s.otc)).map(s=>{
      const list=feeds.get(keyOf(s.symbol,s.otc)) || [];
      const a=analyze(list);
      const last=list[list.length-1];
      const fresh=!!last && Date.now()-last.time<=Math.max(15000,intervalMs()*2);
      const result={...s,...a,price:last?.price || null,count:list.length,fresh};
      // Never leave an actionable UP/DOWN signal on screen after its quote stream goes stale.
      if(!fresh){result.direction="WAIT";result.voteStrength=0;result.reason="Ожидание свежих котировок";}
      return result;
    });
    signals.sort((a,b)=>Number(b.fresh)-Number(a.fresh)||b.voteStrength-a.voteStrength);
    renderMarkets();
    renderSentiment();
    renderVolatility();
  }
  function forexMarketClosed(date = new Date()) {
    const day = date.getUTCDay();
    const hour = date.getUTCHours();
    // FX generally trades from Sunday 22:00 UTC through Friday 22:00 UTC.
    return day === 6 || (day === 0 && hour < 22) || (day === 5 && hour >= 22);
  }
  function renderMarkets() {
    const el=$("marketList"); if(!el)return;
    el.innerHTML=signals.map(s=>{
      const active=s.symbol===selected.symbol && s.otc===selected.otc;
      const direction=s.direction==="UP"?"up":s.direction==="DOWN"?"down":"wait";
      const feedNote = !s.fresh ? (!s.otc && forexMarketClosed() && !s.count ? "FOREX · рынок закрыт" : (s.count ? "STALE · нет свежих тиков" : "NO LIVE DATA")) : s.type+" · "+s.count+" ticks";
      return '<button class="market-row '+(active?"selected":"")+'" data-symbol="'+safe(s.symbol)+'" data-otc="'+s.otc+'"><span class="asset">'+safe(s.symbol)+(s.otc?" · OTC":"")+'<small>'+feedNote+' · '+(s.rsi==null?"RSI —":"RSI "+s.rsi.toFixed(1))+'</small></span><span class="price">'+(s.price==null?"—":priceFormat(s.price))+'</span><span class="signal '+direction+'">'+s.direction+' '+(s.fresh?s.voteStrength+"/8":"—")+'</span></button>';
    }).join("");
  }
  function renderChart() {
    const canvas=$("candleChart"); if(!canvas)return;
    const list=currentFeed();
    const bars=candles(list).slice(-90);
    const ctx=canvas.getContext("2d");
    const rect=canvas.getBoundingClientRect();
    const w=Math.max(320,Math.floor(rect.width)), h=320, dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=w*dpr; canvas.height=h*dpr; ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
    const title=$("chartTitle"); if(title)title.textContent="График · "+selected.symbol+(selected.otc?" OTC":"");
    if($("chartInstrument"))$("chartInstrument").textContent=selected.symbol+" · "+(selected.otc?"OTC":"FOREX");
    if($("chartTimeframe"))$("chartTimeframe").textContent=$("timeframe").value+" · "+bars.length+" свечей";
    const source=$("chartSourceTag");
    if(source) {
      const last=list[list.length-1];
      const age=last?Math.max(0,Date.now()-last.time):Infinity;
      const fresh=age<Math.max(15000,intervalMs()*2);
      source.textContent=fresh?"LIVE WS":(list.length?"STALE DATA":(!selected.otc&&forexMarketClosed()?"FOREX MARKET CLOSED":"WAITING FOR WS"));
    }
    if(bars.length<2) {
      ctx.fillStyle="#778797";ctx.font="13px Manrope";ctx.textAlign="center";
      ctx.fillText(list.length?"Накопление данных — необходимо ещё несколько обновлений":(!selected.otc && forexMarketClosed()?"Forex закрыт на выходные. Переключитесь на OTC для живых котировок.":"Нет рыночных данных. Подключите WS в торговом терминале."),w/2,h/2);
      return;
    }
    let min=Math.min(...bars.map(x=>x.low)),max=Math.max(...bars.map(x=>x.high));
    const pad=(max-min)*.12 || Math.abs(max)*.0001; min-=pad;max+=pad;
    const left=12,right=78,top=18,bottom=28,plotW=w-left-right,plotH=h-top-bottom;
    const y=v=>top+(max-v)/(max-min)*plotH;
    ctx.strokeStyle="#e4eaf0";ctx.lineWidth=1;ctx.fillStyle="#8492a1";ctx.font="10px DM Mono";
    for(let i=0;i<=4;i++){const yy=top+plotH*i/4;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillText(priceFormat(max-(max-min)*i/4),w-right+5,yy+3);}
    const step=plotW/bars.length,cw=Math.max(2,Math.min(10,step*.62));
    bars.forEach((b,i)=>{
      const x=left+step*i+step/2,up=b.close>=b.open,color=up?"#279b78":"#d56b73";
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y(b.high));ctx.lineTo(x,y(b.low));ctx.stroke();
      ctx.fillRect(x-cw/2,y(Math.max(b.open,b.close)),cw,Math.max(1.5,Math.abs(y(b.open)-y(b.close))));
    });
    if($("chartPrice"))$("chartPrice").textContent=priceFormat(bars[bars.length-1].close);
  }
  function renderSentiment() {
    const el=$("sentimentOverview"); if(!el)return;
    const ready=signals.filter(x=>x.count>=55&&x.fresh);
    const up=ready.filter(x=>x.direction==="UP").length,down=ready.filter(x=>x.direction==="DOWN").length,wait=signals.length-ready.length;
    const mood=ready.length?(up>down?"BULLISH":down>up?"BEARISH":"NEUTRAL"):"WAITING FOR DATA";
    el.innerHTML='<div class="sentiment-tile"><b>'+mood+'</b><small>Только инструменты с достаточной историей</small></div><div class="sentiment-tile"><b>'+up+' / '+down+'</b><small>UP / DOWN сигналов</small></div><div class="sentiment-tile"><b>'+wait+'</b><small>Инструментов без достаточной истории</small></div>';
    const rows=$("sentimentList"); if(rows)rows.innerHTML=ready.map(x=>'<div class="market-row"><span class="asset">'+safe(x.symbol)+(x.otc?" OTC":"")+'<small>RSI '+x.rsi.toFixed(1)+' · '+x.count+' ticks</small></span><span class="price">'+priceFormat(x.price)+'</span><span class="signal '+(x.direction==="UP"?"up":x.direction==="DOWN"?"down":"wait")+'">'+x.direction+'</span></div>').join("") || '<div class="empty">Ожидание достаточной истории котировок.</div>';
  }
  function renderVolatility() {
    const grid=$("volatilityGrid"),state=$("volatilityState"); if(!grid)return;
    const a=analyze(currentFeed());
    if(!a.prices.length || a.atr==null) {
      grid.innerHTML='<div class="volatility-metric"><small>ATR</small><b>—</b></div><div class="volatility-metric"><small>BB WIDTH</small><b>—</b></div><div class="volatility-metric"><small>STD DEV</small><b>—</b></div><div class="volatility-metric"><small>РЕЖИМ</small><b>Ожидание данных</b></div>';
      if(state)state.textContent="NO DATA";return;
    }
    const last=a.prices[a.prices.length-1],bb=(a.sd*4/last)*100,atrPct=a.atr/last*100;
    const mode=bb>0.12?"HIGH":bb<0.025?"LOW":"NORMAL";
    grid.innerHTML='<div class="volatility-metric"><small>ATR / PRICE</small><b>'+atrPct.toFixed(4)+'%</b></div><div class="volatility-metric"><small>BB WIDTH</small><b>'+bb.toFixed(4)+'%</b></div><div class="volatility-metric"><small>STD DEV</small><b>'+((a.sd/last)*100).toFixed(4)+'%</b></div><div class="volatility-metric"><small>РЕЖИМ</small><b>'+mode+'</b></div>';
    if(state)state.textContent=mode;
  }

  let newsItems=[];
  function renderNews() {
    const box=$("newsFeed"); if(!box)return;
    const currency=$("newsCurrency")?.value || "all";
    const category=$("newsType")?.value || "all";
    const items=newsItems.filter(n=>(currency==="all"||n.currency===currency)&&(category==="all"||n.category===category));
    if(!items.length){box.innerHTML='<div class="empty-state"><b>Нет публикаций по выбранным фильтрам</b><p>Попробуйте изменить валюту или тип новости.</p></div>';return;}
    box.innerHTML=items.map(n=>{
      const date=n.date?new Date(n.date).toLocaleString("ru-RU"):"Дата не указана";
      return '<article class="news-item"><div class="news-meta"><span>'+safe(n.source)+'</span><span>'+safe(n.currency)+'</span><span>'+safe(n.category)+'</span><time>'+safe(date)+'</time></div><a href="'+safe(n.link)+'" target="_blank" rel="noopener noreferrer">'+safe(n.title)+'</a><p>'+safe(n.description||"Официальная публикация источника.")+'</p></article>';
    }).join("");
  }
  async function loadNews() {
    const status=$("newsStatus"),box=$("newsFeed");
    if(status)status.textContent="ОБНОВЛЕНИЕ…";
    try {
      const response=await fetch("https://binodex-ai-trading-server.onrender.com/api/news",{cache:"no-store"});
      if(!response.ok)throw new Error("HTTP "+response.status);
      const data=await response.json();
      if(!data.ok&&!data.items?.length)throw new Error("Источники временно недоступны");
      newsItems=data.items||[];
      if(status)status.textContent="ОБНОВЛЕНО · "+newsItems.length+" ПУБЛИКАЦИЙ";
      renderNews();
    } catch(error) {
      if(status)status.textContent="NEWS OFFLINE";
      if(box&&!newsItems.length)box.innerHTML='<div class="empty-state"><b>Не удалось загрузить RSS-ленту</b><p>'+safe(error.message)+'. Повторите попытку позже.</p></div>';
    }
  }
  $("newsRefresh")?.addEventListener("click",loadNews);
  $("newsCurrency")?.addEventListener("change",renderNews);
  $("newsType")?.addEventListener("change",renderNews);


  let calendarEvents=[];
  function renderCalendar() {
    const box=$("calendarFeed");if(!box)return;
    const currency=$("calendarCurrency")?.value||"all";
    const impact=$("calendarImportance")?.value||"all";
    const impactMap={High:"Высокая",Medium:"Средняя",Low:"Низкая",Holiday:"Праздник"};
    const items=calendarEvents.filter(e=>(currency==="all"||e.currency===currency)&&(impact==="all"||(impactMap[e.impact]||"Низкая")===impact));
    if(!items.length){box.innerHTML='<div class="empty-state"><b>Событий по выбранным фильтрам нет</b><p>Проверьте фильтр валюты или важности.</p></div>';return;}
    box.innerHTML=items.map(e=>{
      const date=new Date(e.date);
      const time=Number.isNaN(date.getTime())?"Время не указано":date.toLocaleString("ru-RU",{weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
      const impactLabel=impactMap[e.impact]||e.impact;
      const cls=e.impact==="High"?"high":e.impact==="Medium"?"medium":e.impact==="Holiday"?"holiday":"low";
      return '<article class="calendar-item"><div class="calendar-event-time">'+safe(time)+'</div><div class="calendar-event-main"><b>'+safe(e.title)+'</b><small>'+safe(e.currency)+' · Прогноз: '+safe(e.forecast||"—")+' · Предыдущее: '+safe(e.previous||"—")+(e.actual?" · Факт: "+safe(e.actual):"")+'</small></div><span class="impact '+cls+'">'+safe(impactLabel)+'</span></article>';
    }).join("");
  }
  async function loadCalendar() {
    const status=$("calendarStatus"),box=$("calendarFeed");
    if(status)status.textContent="ОБНОВЛЕНИЕ…";
    try {
      const response=await fetch("https://binodex-ai-trading-server.onrender.com/api/calendar",{cache:"no-store"});
      if(!response.ok)throw new Error("HTTP "+response.status);
      const data=await response.json();
      if(!data.ok)throw new Error(data.message||"Источник временно недоступен");
      calendarEvents=data.events||[];
      if(status)status.textContent="ОБНОВЛЕНО · "+calendarEvents.length+" СОБЫТИЙ"+(data.stale?" · КЕШ":"");
      renderCalendar();
    } catch(error) {
      if(status)status.textContent="CALENDAR OFFLINE";
      if(box&&!calendarEvents.length)box.innerHTML='<div class="empty-state"><b>Не удалось загрузить календарь</b><p>'+safe(error.message)+'. Повторите попытку позже.</p></div>';
    }
  }
  $("calendarRefresh")?.addEventListener("click",loadCalendar);
  $("calendarCurrency")?.addEventListener("change",renderCalendar);
  $("calendarImportance")?.addEventListener("change",renderCalendar);

  function renderStats() {
    const wins=trades.filter(t=>t.result>0).length,losses=trades.filter(t=>t.result<0).length;
    if($("balance"))$("balance").textContent=brokerBalanceSeen?money(balance):"—";
    if($("tradeCount"))$("tradeCount").textContent=String(trades.length);
    if($("winLoss"))$("winLoss").textContent=wins+" / "+losses;
    if($("pnl")){
      $("pnl").textContent=brokerBalanceSeen?((balance-sessionStart>=0?"+":"")+money(balance-sessionStart)):"—";
      $("pnl").style.color=!brokerBalanceSeen?"var(--muted)":(balance>=sessionStart?"var(--green)":"var(--red)");
    }
    if($("winRate"))$("winRate").textContent=trades.length?(wins/trades.length*100).toFixed(1)+"% · демо-результат":"Нет завершённых сделок";
  }
  function renderHistory() {
    const body=$("historyBody");if(!body)return;
    if(!trades.length){body.innerHTML='<tr><td colspan="6" class="empty">Закрытых демо-сделок пока нет.</td></tr>';return;}
    body.innerHTML=trades.slice().reverse().map(t=>'<tr><td>'+safe(t.time)+'</td><td>'+safe(t.asset)+'</td><td>'+t.side+'</td><td>'+money(t.stake)+'</td><td style="color:'+(t.result>=0?"var(--green)":"var(--red)")+'">'+(t.result>=0?"+":"")+money(t.result)+'</td><td>'+money(t.balance)+'</td></tr>').join("");
  }
  function save() {
    try{localStorage.setItem(STORE,JSON.stringify({balance,sessionStart,trades,stake:$("stake")?.value,target:$("target")?.value,stop:$("stop")?.value,maxTrades:$("maxTrades")?.value,expiry:$("expiry")?.value}));}catch(e){}
  }
  function stopAgent(message) {
    running=false;clearInterval(scanTimer);scanTimer=null;
    if($("startBtn"))$("startBtn").disabled=false;
    if($("stopBtn"))$("stopBtn").disabled=true;
    if($("agentStatus"))$("agentStatus").textContent=message;
  }
  async function openDemoTrade() {
    if(!running||pendingTrade)return;
    if(!window.BinodexBroker?.isConnected()){
      stopAgent("Торговый канал Binodex не подключён. Автотрейдер остановлен.");
      return;
    }
    const stake=Math.max(1,Math.min(100,Number($("stake").value)||5));
    const max=Math.max(1,Number($("maxTrades").value)||5);
    if(trades.length+(pendingTrade?1:0)>=max){stopAgent("Достигнут лимит DEMO-сделок.");return;}
    if(brokerAvailable<stake){stopAgent("Недостаточно доступного демо-баланса брокера. Доступно "+money(brokerAvailable)+".");return;}
    const fresh=s=>{const list=feeds.get(keyOf(s.symbol,s.otc))||[];const last=list[list.length-1];return last&&Date.now()-last.time<=Math.max(15000,intervalMs()*2);};
    const candidates=signals.filter(s=>s.direction!=="WAIT"&&s.count>=55&&fresh(s));
    const best=$("autoMarket").checked?candidates[0]:candidates.find(s=>s.symbol===selected.symbol&&s.otc===selected.otc);
    if(!best){if($("agentStatus"))$("agentStatus").textContent="Вход пропущен: нет свежего инструмента с подтверждённым сигналом.";return;}
    const list=feeds.get(keyOf(best.symbol,best.otc))||[],latest=list[list.length-1];
    const reqId=crypto.randomUUID?crypto.randomUUID():"bd-"+Date.now()+"-"+Math.random().toString(16).slice(2);
    pendingTrade={reqId,id:null,key:keyOf(best.symbol,best.otc),asset:best.symbol+(best.otc?"-OTC":""),side:best.direction,entry:latest.price,stake};
    try{localStorage.setItem("binodex_pending_order",JSON.stringify(pendingTrade));}catch{}
    if($("agentStatus"))$("agentStatus").textContent="Отправляю DEMO-ордер брокеру: "+best.symbol+" "+best.direction+" · "+money(stake)+".";
    try{
      const response=await window.BinodexBroker.openTrade({reqId,pair:best.symbol+(best.otc?"-OTC":""),side:best.direction,amount:stake,openPrice:latest.price,expiryMs:expiryMs()});
      if(pendingTrade&&pendingTrade.reqId===reqId){pendingTrade.id=response.trade.id;pendingTrade.opened=true;try{localStorage.setItem("binodex_pending_order",JSON.stringify(pendingTrade));}catch{}}
    }catch(error){
      if(pendingTrade&&pendingTrade.reqId===reqId){
        if(error.uncertain){pendingTrade.uncertain=true;try{localStorage.setItem("binodex_pending_order",JSON.stringify(pendingTrade));}catch{}if($("brokerReconcile"))$("brokerReconcile").hidden=false;}
        else{pendingTrade=null;try{localStorage.removeItem("binodex_pending_order");}catch{}}
      }
      if($("agentStatus"))$("agentStatus").textContent="Брокер не подтвердил сделку: "+error.message+" Новая попытка не выполняется автоматически.";
      stopAgent("Ордер не подтверждён. Автотрейдер остановлен во избежание дублирования.");
    }
  }
  function startAgent() {
    if(running)return;
    const ready=signals.some(s=>{const list=feeds.get(keyOf(s.symbol,s.otc))||[];const last=list[list.length-1];return s.count>=55&&s.direction!=="WAIT"&&!!last&&Date.now()-last.time<=Math.max(15000,intervalMs()*2);});
    if(pendingTrade){$("agentStatus").textContent="Есть ордер с неизвестным или незавершённым статусом. Сначала сверьте историю DEMO-счёта брокера и снимите блокировку.";if($("brokerReconcile"))$("brokerReconcile").hidden=false;return;}
    if(!window.BinodexBroker?.isConnected()){$("agentStatus").textContent="Сначала подключите авторизованный торговый WebSocket Binodex.";return;}
    if(!ready){$("agentStatus").textContent="Нельзя запускать: подключите рыночный WS и накопите минимум 55 ценовых обновлений с подтверждённым сигналом.";return;}
    const target=Number($("target").value),stop=Number($("stop").value);
    if(!Number.isFinite(target)||target<=0||!Number.isFinite(stop)||stop<=0){$("agentStatus").textContent="Проверьте лимиты прибыли и убытка.";return;}
    running=true;$("startBtn").disabled=true;$("stopBtn").disabled=false;
    $("agentStatus").textContent="DEMO-автотрейдер активен. Ордера отправляются брокеру; итог берётся только из TRADE_CLOSED.";
    openDemoTrade();
    scanTimer=setInterval(()=>{if(!pendingTrade)openDemoTrade();},2000);
  }
  function runBacktest() {
    const list=currentFeed();
    if(list.length<100){$("backtestResult").innerHTML="<p>Недостаточно данных. Нужно не менее 100 ценовых обновлений именно по выбранному инструменту.</p>";return;}
    const threshold=Math.max(3,Math.min(8,Number($("strategyThreshold").value)||6));
    const horizon=expiryMs();
    let wins=0,losses=0,skips=0;
    // Walk-forward: build each signal only from prices available at entry, then score at expiry.
    // Test windows do not overlap, preventing hundreds of near-identical ticks from inflating the sample.
    let i=55;
    while(i<list.length-1){
      let j=i+1;
      while(j<list.length && list[j].time-list[i].time<horizon)j++;
      if(j>=list.length)break;
      const a=analyze(list.slice(0,i+1));
      if(a.votes<threshold||a.direction==="WAIT"){skips++;i=j;continue;}
      const delta=list[j].price-list[i].price;
      if(Math.abs(delta)<=Number.EPSILON){skips++;i=j;continue;}
      if((a.direction==="UP"&&delta>0)||(a.direction==="DOWN"&&delta<0))wins++;else losses++;
      i=j;
    }
    const total=wins+losses,rate=total?wins/total*100:0;
    const minutes=Math.max(0,(list[list.length-1].time-list[55].time)/60000);
    $("backtestResult").innerHTML='<div class="backtest-grid"><div><small>НЕПЕРЕСЕКАЮЩИЕСЯ ТЕСТЫ</small><b>'+total+'</b></div><div><small>ВЕРНО / НЕВЕРНО</small><b>'+wins+' / '+losses+'</b></div><div><small>HIT RATE</small><b>'+rate.toFixed(1)+'%</b></div><div><small>ПРОПУСКИ</small><b>'+skips+'</b></div></div><p>Walk-forward на '+Math.round(horizon/1000)+' сек. экспирации · окно истории около '+minutes.toFixed(1)+' мин. Сигнал считается только по прошлым тикам, результат — по цене на экспирации. Это исследовательская оценка на текущей выборке, не прогноз; спред, payout и задержка исполнения не моделируются.</p>';
  }
  function selectInstrument(symbol,otc) {
    selected={symbol,otc};
    if($("feedSymbol"))$("feedSymbol").value=symbol;
    if($("feedOtc"))$("feedOtc").checked=otc;
    if($("feedConnect") && $("feedConnect").disabled) {
      $("feedSymbol").dispatchEvent(new Event("change"));
    }
    scan();renderChart();
  }
  $("marketList")?.addEventListener("click",e=>{
    const row=e.target.closest("[data-symbol]");if(!row)return;
    selectInstrument(row.dataset.symbol,row.dataset.otc==="true");
    if($("agentStatus"))$("agentStatus").textContent="Выбран "+selected.symbol+(selected.otc?" OTC":" Forex")+". Подключите или обновите WS-подписку.";
  });
  $("market")?.addEventListener("change",scan);
  $("timeframe")?.addEventListener("change",()=>{if($("feedInterval")){$("feedInterval").value=$("timeframe").value;$("feedInterval").dispatchEvent(new Event("change"));}renderChart();scan();});
  $("chartRefreshBtn")?.addEventListener("click",renderChart);
  $("scanBtn")?.addEventListener("click",scan);
  $("backtestBtn")?.addEventListener("click",runBacktest);
  $("strategySelect")?.addEventListener("change",scan);
  $("strategyThreshold")?.addEventListener("change",scan);
  $("startBtn")?.addEventListener("click",startAgent);
  $("stopBtn")?.addEventListener("click",()=>stopAgent("Автотрейдер остановлен пользователем."));
  $("resetBtn")?.addEventListener("click",()=>{
    if(pendingTrade){
      if($("agentStatus"))$("agentStatus").textContent="Сброс заблокирован: сначала дождитесь закрытия ордера или сверьте его статус в DEMO-истории брокера.";
      if($("brokerReconcile"))$("brokerReconcile").hidden=false;
      return;
    }
    if(running)stopAgent("Автотрейдер остановлен перед сбросом локальной статистики.");
    if(!confirm("Сбросить локальную историю сделок и начать новый отсчёт PnL от текущего подтверждённого DEMO-баланса? Баланс брокера не изменяется."))return;
    trades=[];
    if(brokerBalanceSeen)sessionStart=balance;
    renderStats();renderHistory();save();
  });
  $("feedSymbol")?.addEventListener("change",()=>{selected.symbol=$("feedSymbol").value;selected.otc=!!$("feedOtc").checked;scan();renderChart();});
  $("feedOtc")?.addEventListener("change",()=>{selected.symbol=$("feedSymbol").value;selected.otc=$("feedOtc").checked;scan();renderChart();});
  document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.go==="chart")renderChart();}));
  window.addEventListener("binodex:viewchange",e=>{if(e.detail?.view==="chart")renderChart();if(e.detail?.view==="sentiment"){renderSentiment();renderVolatility();}if(e.detail?.view==="news")loadNews();if(e.detail?.view==="calendar")loadCalendar();});
  try {
    const saved=JSON.parse(localStorage.getItem(STORE)||"null");
    if(saved){if(Array.isArray(saved.trades))trades=saved.trades;
      for(const [key,id] of [["stake","stake"],["target","target"],["stop","stop"],["maxTrades","maxTrades"],["expiry","expiry"]])if(saved[key]!=null&&$(id))$(id).value=saved[key];}
  } catch(e){}
  if($("feedInterval")&&$("timeframe"))$("feedInterval").value=$("timeframe").value;
  renderStats();renderHistory();scan();renderChart();updateLiveStatus();
  // Re-evaluate freshness even when the upstream feed silently stalls.
  setInterval(()=>{scan();updateLiveStatus();},5000);
  loadNews();loadCalendar();
  window.addEventListener("resize",renderChart);
  ["stake","target","stop","maxTrades","expiry"].forEach(id=>$(id)?.addEventListener("change",save));
})();

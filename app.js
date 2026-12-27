"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  // Candidate catalogue: symbols are displayed immediately, but become usable only after direct Binarium ticks are observed.
  const FOREX_PAIRS = ["EUR/USD","GBP/USD","AUD/USD","NZD/USD","USD/JPY","USD/CHF","USD/CAD","EUR/GBP","EUR/JPY","EUR/CHF","EUR/CAD","EUR/AUD","EUR/NZD","GBP/JPY","GBP/CHF","GBP/CAD","GBP/AUD","GBP/NZD","AUD/JPY","AUD/CHF","AUD/CAD","AUD/NZD","CAD/JPY","CAD/CHF","NZD/JPY","NZD/CHF","NZD/CAD","CHF/JPY","USD/SGD","USD/THB","USD/TRY","USD/ZAR","USD/MXN"];
  const symbols = [{"symbol":"EUR/USD","otc":false,"type":"FOREX"},{"symbol":"GBP/USD","otc":false,"type":"FOREX"},{"symbol":"AUD/USD","otc":false,"type":"FOREX"},{"symbol":"NZD/USD","otc":false,"type":"FOREX"},{"symbol":"USD/JPY","otc":false,"type":"FOREX"},{"symbol":"USD/CHF","otc":false,"type":"FOREX"},{"symbol":"USD/CAD","otc":false,"type":"FOREX"},{"symbol":"EUR/GBP","otc":false,"type":"FOREX"},{"symbol":"EUR/JPY","otc":false,"type":"FOREX"},{"symbol":"EUR/CHF","otc":false,"type":"FOREX"},{"symbol":"EUR/CAD","otc":false,"type":"FOREX"},{"symbol":"EUR/AUD","otc":false,"type":"FOREX"},{"symbol":"EUR/NZD","otc":false,"type":"FOREX"},{"symbol":"GBP/JPY","otc":false,"type":"FOREX"},{"symbol":"GBP/CHF","otc":false,"type":"FOREX"},{"symbol":"GBP/CAD","otc":false,"type":"FOREX"},{"symbol":"GBP/AUD","otc":false,"type":"FOREX"},{"symbol":"GBP/NZD","otc":false,"type":"FOREX"},{"symbol":"AUD/JPY","otc":false,"type":"FOREX"},{"symbol":"AUD/CHF","otc":false,"type":"FOREX"},{"symbol":"AUD/CAD","otc":false,"type":"FOREX"},{"symbol":"AUD/NZD","otc":false,"type":"FOREX"},{"symbol":"CAD/JPY","otc":false,"type":"FOREX"},{"symbol":"CAD/CHF","otc":false,"type":"FOREX"},{"symbol":"NZD/JPY","otc":false,"type":"FOREX"},{"symbol":"NZD/CHF","otc":false,"type":"FOREX"},{"symbol":"NZD/CAD","otc":false,"type":"FOREX"},{"symbol":"CHF/JPY","otc":false,"type":"FOREX"},{"symbol":"USD/SGD","otc":false,"type":"FOREX"},{"symbol":"USD/THB","otc":false,"type":"FOREX"},{"symbol":"USD/TRY","otc":false,"type":"FOREX"},{"symbol":"USD/ZAR","otc":false,"type":"FOREX"},{"symbol":"USD/MXN","otc":false,"type":"FOREX"},{"symbol":"EUR/USD","otc":true,"type":"FOREX OTC"},{"symbol":"GBP/USD","otc":true,"type":"FOREX OTC"},{"symbol":"AUD/USD","otc":true,"type":"FOREX OTC"},{"symbol":"NZD/USD","otc":true,"type":"FOREX OTC"},{"symbol":"USD/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"USD/CHF","otc":true,"type":"FOREX OTC"},{"symbol":"USD/CAD","otc":true,"type":"FOREX OTC"},{"symbol":"EUR/GBP","otc":true,"type":"FOREX OTC"},{"symbol":"EUR/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"EUR/CHF","otc":true,"type":"FOREX OTC"},{"symbol":"EUR/CAD","otc":true,"type":"FOREX OTC"},{"symbol":"EUR/AUD","otc":true,"type":"FOREX OTC"},{"symbol":"EUR/NZD","otc":true,"type":"FOREX OTC"},{"symbol":"GBP/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"GBP/CHF","otc":true,"type":"FOREX OTC"},{"symbol":"GBP/CAD","otc":true,"type":"FOREX OTC"},{"symbol":"GBP/AUD","otc":true,"type":"FOREX OTC"},{"symbol":"GBP/NZD","otc":true,"type":"FOREX OTC"},{"symbol":"AUD/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"AUD/CHF","otc":true,"type":"FOREX OTC"},{"symbol":"AUD/CAD","otc":true,"type":"FOREX OTC"},{"symbol":"AUD/NZD","otc":true,"type":"FOREX OTC"},{"symbol":"CAD/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"CAD/CHF","otc":true,"type":"FOREX OTC"},{"symbol":"NZD/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"NZD/CHF","otc":true,"type":"FOREX OTC"},{"symbol":"NZD/CAD","otc":true,"type":"FOREX OTC"},{"symbol":"CHF/JPY","otc":true,"type":"FOREX OTC"},{"symbol":"USD/SGD","otc":true,"type":"FOREX OTC"},{"symbol":"USD/THB","otc":true,"type":"FOREX OTC"},{"symbol":"USD/TRY","otc":true,"type":"FOREX OTC"},{"symbol":"USD/ZAR","otc":true,"type":"FOREX OTC"},{"symbol":"USD/MXN","otc":true,"type":"FOREX OTC"},{"symbol":"BTC","otc":true,"type":"CRYPTO"},{"symbol":"ETH","otc":true,"type":"CRYPTO"},{"symbol":"SOL","otc":true,"type":"CRYPTO"},{"symbol":"BNB","otc":true,"type":"CRYPTO"},{"symbol":"XRP","otc":true,"type":"CRYPTO"},{"symbol":"ZEC","otc":true,"type":"CRYPTO"},{"symbol":"DOGE","otc":true,"type":"CRYPTO"},{"symbol":"ADA","otc":true,"type":"CRYPTO"},{"symbol":"HYPE","otc":true,"type":"CRYPTO"},{"symbol":"LINK","otc":true,"type":"CRYPTO"},{"symbol":"TON","otc":true,"type":"CRYPTO"},{"symbol":"AVAX","otc":true,"type":"CRYPTO"},{"symbol":"SUI","otc":true,"type":"CRYPTO"},{"symbol":"NEAR","otc":true,"type":"CRYPTO"},{"symbol":"INJ","otc":true,"type":"CRYPTO"},{"symbol":"AIGENSYN","otc":true,"type":"CRYPTO"},{"symbol":"LTC","otc":true,"type":"CRYPTO"},{"symbol":"PIEVERSE","otc":true,"type":"CRYPTO"},{"symbol":"PLAY","otc":true,"type":"CRYPTO"},{"symbol":"SAGA","otc":true,"type":"CRYPTO"},{"symbol":"SKYAI","otc":true,"type":"CRYPTO"},{"symbol":"DOT","otc":true,"type":"CRYPTO"},{"symbol":"KITE","otc":true,"type":"CRYPTO"},{"symbol":"TRUTH","otc":true,"type":"CRYPTO"},{"symbol":"SAHARA","otc":true,"type":"CRYPTO"},{"symbol":"XLM","otc":true,"type":"CRYPTO"},{"symbol":"PUMP","otc":true,"type":"CRYPTO"},{"symbol":"AAVE","otc":true,"type":"CRYPTO"},{"symbol":"ENA","otc":true,"type":"CRYPTO"},{"symbol":"PAXG","otc":true,"type":"CRYPTO"},{"symbol":"TAO","otc":true,"type":"CRYPTO"},{"symbol":"TIA","otc":true,"type":"CRYPTO"},{"symbol":"FIL","otc":true,"type":"CRYPTO"},{"symbol":"TRX","otc":true,"type":"CRYPTO"},{"symbol":"WLD","otc":true,"type":"CRYPTO"},{"symbol":"UNI","otc":true,"type":"CRYPTO"},{"symbol":"ONDO","otc":true,"type":"CRYPTO"},{"symbol":"VVV","otc":true,"type":"CRYPTO"},{"symbol":"B","otc":true,"type":"CRYPTO"},{"symbol":"SIREN","otc":true,"type":"CRYPTO"},{"symbol":"UB","otc":true,"type":"CRYPTO"},{"symbol":"Q","otc":true,"type":"CRYPTO"},{"symbol":"1000PEPE","otc":true,"type":"CRYPTO"},{"symbol":"1000SHIB","otc":true,"type":"CRYPTO"},{"symbol":"NVDA","otc":true,"type":"STOCK"},{"symbol":"AAPL","otc":true,"type":"STOCK"},{"symbol":"GOOGL","otc":true,"type":"STOCK"},{"symbol":"TSLA","otc":true,"type":"STOCK"},{"symbol":"MSFT","otc":true,"type":"STOCK"},{"symbol":"AMZN","otc":true,"type":"STOCK"},{"symbol":"META","otc":true,"type":"STOCK"},{"symbol":"PLTR","otc":true,"type":"STOCK"},{"symbol":"MSTR","otc":true,"type":"STOCK"},{"symbol":"AMD","otc":true,"type":"STOCK"},{"symbol":"AVGO","otc":true,"type":"STOCK"},{"symbol":"TSM","otc":true,"type":"STOCK"},{"symbol":"CRCL","otc":true,"type":"STOCK"},{"symbol":"INTC","otc":true,"type":"STOCK"},{"symbol":"MU","otc":true,"type":"STOCK"},{"symbol":"EWJ","otc":true,"type":"STOCK"},{"symbol":"HOOD","otc":true,"type":"STOCK"},{"symbol":"BABA","otc":true,"type":"STOCK"},{"symbol":"EWY","otc":true,"type":"STOCK"},{"symbol":"QCOM","otc":true,"type":"STOCK"},{"symbol":"COIN","otc":true,"type":"STOCK"},{"symbol":"QQQ","otc":true,"type":"STOCK"},{"symbol":"SPY","otc":true,"type":"STOCK"},{"symbol":"XAU","otc":true,"type":"COMMODITY"},{"symbol":"XAG","otc":true,"type":"COMMODITY"},{"symbol":"COPPER","otc":true,"type":"COMMODITY"},{"symbol":"XPT","otc":true,"type":"COMMODITY"},{"symbol":"CL","otc":true,"type":"COMMODITY"},{"symbol":"NATGAS","otc":true,"type":"COMMODITY"},{"symbol":"BZ","otc":true,"type":"COMMODITY"},{"symbol":"XPD","otc":true,"type":"COMMODITY"},{"symbol":"SPX","otc":true,"type":"INDEX"},{"symbol":"NDX","otc":true,"type":"INDEX"},{"symbol":"DJI","otc":true,"type":"INDEX"},{"symbol":"COMP","otc":true,"type":"INDEX"},{"symbol":"RUT","otc":true,"type":"INDEX"},{"symbol":"SOX","otc":true,"type":"INDEX"},{"symbol":"OEX","otc":true,"type":"INDEX"},{"symbol":"DJT","otc":true,"type":"INDEX"},{"symbol":"DJU","otc":true,"type":"INDEX"}];
  const feeds = new Map();
  let selected = {symbol:"USD/JPY",otc:true};
  let signals = [];
  let lastTickAt = 0;
  let tvChart = null, tvCandleSeries = null, tvChartKey = null, tvResizeObserver = null;
  const keyOf = (s, otc) => s + (otc ? "|OTC" : "|FOREX");
  const currentKey = () => keyOf(selected.symbol, selected.otc);
  const intervalMs = () => ({ "5s":5000,"10s":10000,"15s":15000,"30s":30000,"45s":45000,"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000 }[$("feedInterval")?.value || $("chartTimeframeSelect")?.value || $("timeframe")?.value || "1m"] || 60000);
  const currentFeed = () => feeds.get(currentKey()) || [];
  const priceFormat = n => n < 10 ? n.toFixed(5) : n < 100 ? n.toFixed(3) : n.toFixed(2);
  const safe = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function parseTick(detail, allowHistorical = false) {
    const envelope = detail && typeof detail === "object" ? detail : {};
    let v = envelope.event || envelope.data || envelope;
    if (Array.isArray(v)) v = v.length > 1 ? v[1] : v[0];
    if (Array.isArray(v) && v.length > 1 && typeof v[1] === "object") v = v[1];
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
    if (!v || typeof v !== "object") return null;
    const candidate = v.data && typeof v.data === "object" ? v.data : v;
    const source = String(candidate.source || "").toLowerCase();
    const sourceType = String(candidate.sourceType || "").toLowerCase();
    // Defence in depth: delayed/unofficial reference prices must never enter
    // the signal engine, even if a future gateway change mixes history streams.
    if (sourceType.includes("reference") || source.includes("exchangerate.dev") || source.includes("yahoo finance")) return null;
    const price = Number(candidate.price ?? candidate.close ?? candidate.last ?? candidate.rate ?? candidate.value);
    const rawTime = Number(candidate.timestamp ?? candidate.time ?? candidate.ts ?? envelope.receivedAt ?? Date.now());
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(rawTime)) return null;
    const time = rawTime < 1e12 ? rawTime * 1000 : rawTime;
    const now = Date.now();
    // Reject delayed historical frames and impossible future timestamps: neither is a live quote.
    if (time > now + 30000 || (!allowHistorical && now - time > 120000)) return null;
    const rawSymbol = String(candidate.symbol || candidate.asset || "").toUpperCase();
    // Do not assign an unidentified upstream instrument to the currently selected market.
    if (!rawSymbol) return null;
    const otc = /-OTC$/.test(rawSymbol);
    const symbol = rawSymbol.replace(/-OTC$/,"");
    if (!/^[A-Z0-9._-]{1,24}(?:\/[A-Z0-9._-]{1,12})?$/.test(symbol)) return null;
    return {price,time,symbol,otc};
  }
  function storeTick(tick) {
    if (!symbols.some(item => item.symbol === tick.symbol && item.otc === tick.otc)) {
      symbols.push({ symbol: tick.symbol, type: tick.otc ? "OTC" : "FOREX", otc: tick.otc });
      populateAssetSelectors();
    }
    const k = keyOf(tick.symbol, tick.otc);
    const list = feeds.get(k) || [];
    const previous = list[list.length - 1];
    if (previous && tick.time < previous.time) return;
    const isNewObservation = !previous || tick.time > previous.time;
    if (previous && tick.time === previous.time) {
      // Upstream timestamps can have one-second precision. Replace the latest
      // price snapshot, but never count same-timestamp frames as new test samples.
      if (previous.price === tick.price) return;
      list[list.length - 1] = tick;
    } else {
      list.push(tick);
      if (list.length > 2500) list.splice(0, list.length - 2500);
      feeds.set(k, list);
    }
    lastTickAt = Date.now();
    scheduleMarketScan();
    if (isNewObservation) processJournalTick(tick);
    const confirmed = stableSignals.get(k);
    if (confirmed && (confirmed.direction === "UP" || confirmed.direction === "DOWN") &&
        confirmed.confirmedAt && confirmed.lastEmittedAt !== confirmed.confirmedAt &&
        signalPassesAccuracyGate(k, expiryDuration(), confirmed.direction)) {
      confirmed.lastEmittedAt = confirmed.confirmedAt;
      const requestedAt = Date.now();
      window.dispatchEvent(new CustomEvent("binarium:signal", { detail: {
        symbol: tick.symbol, otc: tick.otc, direction: confirmed.direction,
        strength: Number(confirmed.strength || 0), price: tick.price,
        requestedAt, expiresAt: requestedAt + expiryDuration(),
        signalKey: k + ":" + confirmed.direction + ":" + confirmed.confirmedAt,
        reason: confirmed.reason || "Подтверждённое направление"
      }}));
    }
    if (k === currentKey()) scheduleSelectedRender();
  }
  window.addEventListener("binarium:tick", e => {
    const tick = parseTick(e.detail);
    if (tick) storeTick(tick);
  });
  window.addEventListener("binarium:history", e => {
    const events = Array.isArray(e.detail?.events) ? e.detail.events : [];
    let changed = false;
    for (const event of events) {
      const tick = parseTick({ event, receivedAt: Date.now() }, true);
      if (!tick) continue;
      const key = keyOf(tick.symbol, tick.otc);
      const list = feeds.get(key) || [];
      const existing = list.findIndex(item => item.time === tick.time);
      if (existing >= 0) list[existing] = tick;
      else list.push(tick);
      list.sort((a, b) => a.time - b.time);
      if (list.length > 2500) list.splice(0, list.length - 2500);
      feeds.set(key, list);
      if (!symbols.some(item => item.symbol === tick.symbol && item.otc === tick.otc)) {
        symbols.push({ symbol: tick.symbol, type: tick.otc ? "OTC" : "FOREX", otc: tick.otc });
        populateAssetSelectors();
      }
      changed = true;
    }
    if (changed) {
      scan();
      updateLiveStatus();
      renderChart();
      updateTerminal();
    }
  });
  window.addEventListener("binarium:feedstatus", e => {
    const d = e.detail || {};
    const el = $("connectionText");
    if (el) el.textContent = String(d.state || "WS").toUpperCase();
    updateLiveStatus();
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
    if (!list || list.length < 55) return {direction:"WAIT",votes:0,buy:0,sell:0,voteStrength:0,reason:"Нужно минимум 55 уникальных ценовых обновлений",rsi:null,atr:null,prices:[],indicators:[],groups:[]};
    const p=list.map(x=>x.price), last=p[p.length-1];
    const sma=(a,n)=>a.length<n?null:a.slice(-n).reduce((s,v)=>s+v,0)/n;
    const es=(a,n)=>{if(a.length<n)return [];const k=2/(n+1);let v=a[0];const o=[v];for(let i=1;i<a.length;i++){v=a[i]*k+v*(1-k);o.push(v);}return o;};
    const sign=v=>v>0?1:v<0?-1:0;
    const e9=ema(p.slice(-90),9),e21=ema(p.slice(-120),21),e50=ema(p.slice(-180),50);
    const r=rsi(p),mean=sma(p,20);
    const sd=Math.sqrt(p.slice(-20).reduce((s,v)=>s+(v-mean)*(v-mean),0)/20);
    const hi=Math.max(...p.slice(-20)),lo=Math.min(...p.slice(-20)),range=hi-lo||Math.abs(last)*1e-12;
    const bb=(last-(mean-2*sd))/((4*sd)||1e-12);
    const roc10=(last/p[p.length-11]-1)*10000;
    const macdFast=es(p.slice(-100),12),macdSlow=es(p.slice(-100),26);
    const macd=macdFast.map((v,i)=>v-(macdSlow[i]??v));
    const macdHist=macd[macd.length-1]-(ema(macd.slice(-40),9)??0);
    const changes=p.slice(-21).slice(1).map((v,i)=>v-p.slice(-21)[i]);
    const absMoves=changes.map(Math.abs);
    const atr=absMoves.reduce((a,b)=>a+b,0)/(absMoves.length||1);
    const recentAtr=absMoves.slice(-10).reduce((a,b)=>a+b,0)/10;
    const priorAtr=absMoves.slice(0,10).reduce((a,b)=>a+b,0)/10;
    const volatilityRatio=recentAtr/(priorAtr||1e-12);
    const recent=p.slice(-15),prior=p.slice(-30,-15);
    const recentMove=recent[14]-recent[0],priorMove=prior[14]-prior[0];
    const a=p.slice(-20),mx=9.5,my=a.reduce((s,v)=>s+v,0)/a.length;
    let num=0,den=0;for(let i=0;i<a.length;i++){num+=(i-mx)*(a[i]-my);den+=(i-mx)*(i-mx);}
    const slope=den?num/den:0;
    const efficiency=changes.reduce((s,v)=>s+v,0)/(absMoves.reduce((s,v)=>s+v,0)||1);
    const priorHi=Math.max(...p.slice(-21,-1)),priorLo=Math.min(...p.slice(-21,-1));
    const tickChanges=p.slice(-13).slice(1).map((v,i)=>v-p.slice(-13)[i]);
    const tickPressure=tickChanges.reduce((sum,v)=>sum+sign(v),0)/(tickChanges.length||1);
    const recentPressure=tickChanges.slice(-6).reduce((sum,v)=>sum+sign(v),0);
    const previousPressure=tickChanges.slice(0,6).reduce((sum,v)=>sum+sign(v),0);
    const activityAcceleration=recentPressure-previousPressure;
    const fastEma=ema(p.slice(-70),5), slowEma=ema(p.slice(-100),13);
    const sma20=mean;
    const recentHigh=Math.max(...p.slice(-14)),recentLow=Math.min(...p.slice(-14));
    const stochK=(last-recentLow)/((recentHigh-recentLow)||1e-12)*100;
    const williamsR=-100*(recentHigh-last)/((recentHigh-recentLow)||1e-12);
    const rangeNow=Math.max(...p.slice(-10))-Math.min(...p.slice(-10));
    const rangeBefore=Math.max(...p.slice(-20,-10))-Math.min(...p.slice(-20,-10));
    const tickVolNow=absMoves.slice(-10).reduce((sum,v)=>sum+v,0), tickVolPrev=absMoves.slice(-20,-10).reduce((sum,v)=>sum+v,0);
    const upTicks=tickChanges.filter(v=>v>0).length, downTicks=tickChanges.filter(v=>v<0).length;
    const tickRate=activityAcceleration;
    const pivotHigh=Math.max(...p.slice(-31,-11)),pivotLow=Math.min(...p.slice(-31,-11));
    const higherHigh=recentHigh>pivotHigh, lowerLow=recentLow<pivotLow;
    const indicators=[
      {name:"EMA 9/21",group:"Тренд",vote:sign(e9-e21)},
      {name:"EMA 21/50",group:"Тренд",vote:sign(e21-e50)},
      {name:"Цена / EMA 50",group:"Тренд",vote:sign(last-e50)},
      {name:"EMA 5/13",group:"Тренд",vote:sign(fastEma-slowEma)},
      {name:"Цена / SMA 20",group:"Тренд",vote:sign(last-sma20)},
      {name:"MACD histogram",group:"Импульс",vote:sign(macdHist)},
      {name:"RSI 14",group:"Импульс",vote:r>55?1:r<45?-1:0},
      {name:"ROC 10",group:"Импульс",vote:sign(roc10)},
      {name:"Stochastic %K",group:"Импульс",vote:stochK>55&&stochK<85?1:stochK<45&&stochK>15?-1:0},
      {name:"Williams %R",group:"Импульс",vote:williamsR> -45&&williamsR< -15?1:williamsR< -55&&williamsR> -85?-1:0},
      {name:"Bollinger %B",group:"Волатильность",vote:bb>0.6&&bb<1.1?1:bb<0.4&&bb> -0.1?-1:0},
      {name:"ATR expansion",group:"Волатильность",vote:volatilityRatio>1.15?sign(recentMove):0},
      {name:"Volatility-adjusted impulse",group:"Волатильность",vote:volatilityRatio>1.05?sign(roc10):0},
      {name:"Range expansion",group:"Волатильность",vote:rangeNow>rangeBefore*1.15?sign(recentMove):0},
      {name:"Keltner position proxy",group:"Волатильность",vote:last>mean+1.5*atr?1:last<mean-1.5*atr?-1:0},
      {name:"Tick direction flow",group:"Объём и активность",vote:tickPressure>0.25?1:tickPressure< -0.25?-1:0},
      {name:"Tick activity acceleration",group:"Объём и активность",vote:activityAcceleration>=3?1:activityAcceleration<=-3?-1:0},
      {name:"Tick activity trend (proxy)",group:"Объём и активность",vote:tickVolNow>tickVolPrev*1.15?sign(recentMove):tickVolNow<tickVolPrev*0.85?-sign(recentMove):0},
      {name:"Up/down tick balance",group:"Объём и активность",vote:upTicks>downTicks+2?1:downTicks>upTicks+2?-1:0},
      {name:"Tick rate momentum",group:"Объём и активность",vote:tickRate>=3?1:tickRate<=-3?-1:0},
      {name:"Donchian breakout",group:"Структура цены",vote:last>priorHi?1:last<priorLo?-1:0},
      {name:"Linear regression",group:"Структура цены",vote:sign(slope)},
      {name:"Directional efficiency",group:"Структура цены",vote:efficiency>0.15?1:efficiency< -0.15?-1:0},
      {name:"Swing structure",group:"Структура цены",vote:recentMove>0&&recentMove>priorMove?1:recentMove<0&&recentMove<priorMove?-1:0},
      {name:"Higher high / lower low",group:"Структура цены",vote:higherHigh&&!lowerLow?1:lowerLow&&!higherHigh?-1:0},
      {name:"Pivot level break",group:"Структура цены",vote:last>pivotHigh?1:last<pivotLow?-1:0}
    ];
    const buy=indicators.filter(x=>x.vote===1).length,sell=indicators.filter(x=>x.vote===-1).length;
    const groupNames=["Тренд","Импульс","Волатильность","Объём и активность","Структура цены"];
    const groups=groupNames.map(name=>{
      const rows=indicators.filter(x=>x.group===name);
      const up=rows.filter(x=>x.vote===1).length,down=rows.filter(x=>x.vote===-1).length;
      return {name,buy:up,sell:down,total:rows.length,direction:up>down?"UP":down>up?"DOWN":"NEUTRAL"};
    });
    const upGroups=groups.filter(x=>x.direction==="UP").length;
    const downGroups=groups.filter(x=>x.direction==="DOWN").length;
    let direction="WAIT",reason="Недостаточно согласия: нужно 15 из 26 показаний, не более 6 противоположных и 3 из 5 групп";
    // The 26 readings are correlated technical features, not 26 independent probabilities.
    // Use a balanced consensus threshold so valid trends are not hidden by an overly strict gate.
    if(buy>=15&&sell<=6&&upGroups>=3){direction="UP";reason="15+ из 26 технических показаний и 3 из 5 групп подтверждают рост";}
    else if(sell>=15&&buy<=6&&downGroups>=3){direction="DOWN";reason="15+ из 26 технических показаний и 3 из 5 групп подтверждают снижение";}
    const strength=direction==="WAIT"?0:Math.round(Math.max(buy,sell)/26*100);
    return {direction,buy,sell,votes:Math.max(buy,sell),voteStrength:strength,reason,rsi:r,atr,mean,sd,roc:roc10,e9,e21,prices:p,indicators,groups,upGroups,downGroups};
  }
  // Balanced signal cadence: 3 initial / 4 reversal confirmations, 10s hold,
  // 8 neutral ticks and 20s cooldown. The independent 85% forward-test gate remains mandatory.
  // The separate 85% forward-test gate remains mandatory before publishing BUY/SELL.
  const stableSignals = new Map();
  const SIGNAL_MIN_HOLD_MS = 10000;
  const SIGNAL_INITIAL_CONFIRMATIONS = 3;
  const SIGNAL_SWITCH_CONFIRMATIONS = 4;
  const SIGNAL_NEUTRAL_EXPIRY = 8;
  const SIGNAL_REARM_COOLDOWN_MS = 20000;
  function analyzeStable(key, list) {
    const raw = analyze(list);
    const last = list && list[list.length - 1];
    let state = stableSignals.get(key);
    if (!state) state = {
      lastTick: "", candidate: "WAIT", streak: 0, neutralStreak: 0,
      direction: "WAIT", lastConfirmedDirection: "WAIT", strength: 0,
      confirmedAt: 0, lastChangeAt: 0,
      reason: "Нужно 3 последовательных подтверждения"
    };
    if (!Number.isFinite(state.confirmedAt)) state.confirmedAt = 0;
    if (!Number.isFinite(state.lastChangeAt)) state.lastChangeAt = state.confirmedAt || 0;
    if (!Number.isFinite(state.neutralStreak)) state.neutralStreak = 0;
    if (!state.lastConfirmedDirection) state.lastConfirmedDirection = state.direction || "WAIT";

    const tickId = last ? String(last.time) : "";
    if (tickId && tickId !== state.lastTick) {
      state.lastTick = tickId;
      if (raw.direction === "WAIT") {
        state.candidate = "WAIT";
        state.streak = 0;
        state.neutralStreak += 1;
        if (state.neutralStreak >= SIGNAL_NEUTRAL_EXPIRY) {
          state.direction = "WAIT";
          state.strength = 0;
          state.reason = "Нет устойчивого преимущества — ожидание";
          // Keep lastConfirmedDirection and confirmedAt to prevent same-side re-alerts.
        }
      } else if (raw.direction === state.direction) {
        state.candidate = "WAIT";
        state.streak = 0;
        state.neutralStreak = 0;
        state.strength = raw.voteStrength;
        state.reason = raw.reason;
      } else if (state.direction === "WAIT" && raw.direction === state.lastConfirmedDirection &&
          (state.neutralStreak < SIGNAL_NEUTRAL_EXPIRY ||
           last.time - state.lastChangeAt < SIGNAL_REARM_COOLDOWN_MS)) {
        // Require a sustained neutral phase and cooldown before re-arming the same side.
        state.candidate = "WAIT";
        state.streak = 0;
        state.reason = "Повторный сигнал ждёт нейтральную паузу и cooldown";
      } else {
        const isFirstSignal = state.lastConfirmedDirection === "WAIT" ||
          raw.direction === state.lastConfirmedDirection;
        state.neutralStreak = 0;
        const holdElapsed = !state.lastChangeAt || (last.time - state.lastChangeAt >= SIGNAL_MIN_HOLD_MS);
        if (!isFirstSignal && !holdElapsed) {
          state.candidate = raw.direction;
          state.streak = 0;
          state.reason = "Защита от смены сигнала: минимум 10 секунд удержания";
        } else {
          if (raw.direction === state.candidate) state.streak += 1;
          else { state.candidate = raw.direction; state.streak = 1; }
          const required = isFirstSignal ? SIGNAL_INITIAL_CONFIRMATIONS : SIGNAL_SWITCH_CONFIRMATIONS;
          if (state.streak >= required) {
            state.direction = state.candidate;
            state.lastConfirmedDirection = state.candidate;
            state.strength = raw.voteStrength;
            state.confirmedAt = last.time;
            state.lastChangeAt = last.time;
            state.reason = raw.reason;
            state.candidate = "WAIT";
            state.streak = 0;
          }
        }
      }
    }

    const fresh = !!last && Date.now() - last.time <= Math.max(15000, intervalMs() * 2);
    if (!fresh) {
      state.direction = "WAIT";
      state.candidate = "WAIT";
      state.streak = 0;
      state.strength = 0;
      state.reason = "Ожидание свежих котировок";
    }
    stableSignals.set(key, state);
    const pending = state.candidate !== "WAIT";
    const required = state.lastConfirmedDirection === "WAIT" ? SIGNAL_INITIAL_CONFIRMATIONS : SIGNAL_SWITCH_CONFIRMATIONS;
    return {
      ...raw,
      direction: state.direction,
      voteStrength: state.direction === "WAIT" ? 0 : state.strength,
      reason: state.direction === "WAIT"
        ? (pending ? "Проверка направления: " + state.streak + "/" + required + " подтверждений" : state.reason)
        : (pending ? "Сигнал удерживается; проверка смены: " + state.streak + "/" + required : state.reason),
      confirmationCount: state.streak,
      pendingDirection: state.candidate
    };
  }

  // Forward-test journal: each expiry runs its own non-overlapping live test window.
  // A new sample starts only after the prior sample for that expiry has settled.
  const LEGACY_JOURNAL_KEY = "binodex_signal_forward_journal_v1";
  const JOURNAL_KEY = "binarium_signal_forward_journal_v1";
  try {
    if (!localStorage.getItem(JOURNAL_KEY)) {
      const legacyJournal = localStorage.getItem(LEGACY_JOURNAL_KEY);
      if (legacyJournal) localStorage.setItem(JOURNAL_KEY, legacyJournal);
    }
    localStorage.removeItem(LEGACY_JOURNAL_KEY);
  } catch {}
  // Retain a complete rolling window per asset/expiry/direction instead of a
  // global FIFO, which previously let busy symbols evict quieter symbols.
  const JOURNAL_MAX_ROWS = 24000;
  const JOURNAL_LANE_SAMPLES = 30;
  const MIN_ACCURACY_SAMPLES = 30;
  const MIN_SIGNAL_ACCURACY = 85;
  function trimJournalRows(rows, maxRows = JOURNAL_MAX_ROWS) {
    return window.BinoDexSignalJournal.trimJournalRows(rows, maxRows, JOURNAL_LANE_SAMPLES, 5);
  }
  let journal = [];
  try {
    const saved = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]");
    if (Array.isArray(saved)) journal = trimJournalRows(saved);
  } catch { journal = []; }
  function saveJournal() {
    journal = trimJournalRows(journal);
    try {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal));
    } catch {
      // Quota recovery preserves recent per-lane outcomes before sacrificing
      // older history; accuracy remains unavailable until a full 30 remain.
      try {
        journal = trimJournalRows(journal, 12000);
        localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal));
      } catch {
        try {
          journal = trimJournalRows(journal, 6000);
          localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal));
        } catch {}
      }
    }
  }
  function expiryDuration() {
    const v = $("terminalExpiry")?.value || "1m";
    return ({ "5s":5000,"10s":10000,"15s":15000,"30s":30000,"45s":45000,"1m":60000,"5m":300000 })[v] || 60000;
  }
  // Cache settled forward-test statistics: market rendering can run many times
  // per second across hundreds of assets, while journal changes only on settlement.
  const journalStatsCache = new Map();
  function accuracyStats(key, duration = expiryDuration(), direction = null) {
    const lane = direction === "UP" || direction === "DOWN" ? direction : "ALL";
    const cacheKey = key + ":" + duration + ":" + lane;
    const cached = journalStatsCache.get(cacheKey);
    if (cached) return cached;
    // Each direction is qualified independently; ties never enter the sample.
    const stats = lane === "ALL"
      ? (() => {
          const settled = journal.filter(item => item.key === key && item.duration === duration &&
            (item.result === "WIN" || item.result === "LOSS")).slice(-MIN_ACCURACY_SAMPLES);
          const wins = settled.filter(item => item.result === "WIN").length;
          return { samples: settled.length, wins, losses: settled.length - wins,
            accuracy: settled.length ? wins / settled.length * 100 : 0 };
        })()
      : window.BinoDexSignalJournal.calculateAccuracy(journal, key, duration, lane, MIN_ACCURACY_SAMPLES);
    journalStatsCache.set(cacheKey, stats);
    return stats;
  }
  function signalPassesAccuracyGate(key, duration = expiryDuration(), direction = null) {
    if (direction !== "UP" && direction !== "DOWN") return false;
    const stats = accuracyStats(key, duration, direction);
    return window.BinoDexSignalJournal.passesAccuracyGate(stats, MIN_ACCURACY_SAMPLES, MIN_SIGNAL_ACCURACY);
  }

  function renderJournal() {
    const host = $("journalContent");
    if (!host) return;
    const settled = journal.filter(x => x.result === "WIN" || x.result === "LOSS");
    const ties = journal.filter(x => x.result === "TIE").length;
    const pending = journal.filter(x => x.result === "PENDING").length;
    const laneSummary = direction => {
      const rows = settled.filter(x => x.direction === direction).slice(-MIN_ACCURACY_SAMPLES);
      const wins = rows.filter(x => x.result === "WIN").length;
      return {
        samples: rows.length, wins, losses: rows.length - wins,
        accuracy: rows.length ? wins / rows.length * 100 : 0,
        label: rows.length >= MIN_ACCURACY_SAMPLES ? (wins / rows.length * 100).toFixed(1) + "%" : "Мало данных"
      };
    };
    const buy = laneSummary("UP");
    const sell = laneSummary("DOWN");
    const activeBuy = accuracyStats(currentKey(), expiryDuration(), "UP");
    const activeSell = accuracyStats(currentKey(), expiryDuration(), "DOWN");
    const activeLabel = (stats) => stats.samples >= MIN_ACCURACY_SAMPLES
      ? stats.accuracy.toFixed(1) + "%"
      : "Мало данных";
    const recent = journal.slice(-12).reverse();
    const horizons = [5000,10000,15000,30000,45000,60000,300000];
    const horizonStats = horizons.map(ms => {
      const lane = direction => {
        const rows = journal.filter(x => x.duration === ms && x.direction === direction &&
          (x.result === "WIN" || x.result === "LOSS")).slice(-MIN_ACCURACY_SAMPLES);
        const wins = rows.filter(x => x.result === "WIN").length;
        const accuracy = rows.length ? (wins / rows.length * 100).toFixed(1) + "%" : "—";
        return '<span>' + (direction === "UP" ? "BUY " : "SELL ") + accuracy + ' · ' + rows.length + '/30</span>';
      };
      return '<div class="expiry-stat"><small>' + Math.round(ms / 1000) + ' СЕК.</small><b>BUY / SELL</b>' +
        lane("UP") + lane("DOWN") + '</div>';
    }).join("");
    const metric = (label, stats) => '<div>' + label + '<b>' + stats.label + '</b><small>' +
      stats.wins + ' / ' + stats.losses + ' · ' + stats.samples + '/30</small></div>';
    host.innerHTML = '<div class="terminal-metrics">' +
      '<div>ЗАВЕРШЕНО <b>' + settled.length + '</b></div>' +
      metric("BUY · ТОЧНОСТЬ", buy) +
      metric("SELL · ТОЧНОСТЬ", sell) +
      '<div>НИЧЬИ / ОЖИДАЮТ <b>' + ties + ' / ' + pending + '</b></div></div>' +
      '<div class="journal-current"><b>ВЫБРАННЫЙ АКТИВ · ' + safe(selected.symbol) + (selected.otc ? ' OTC' : ' FOREX') + ' · ' + Math.round(expiryDuration() / 1000) + ' сек.</b>' +
      '<div><span>BUY <strong>' + activeLabel(activeBuy) + '</strong><small>' + activeBuy.wins + ' / ' + activeBuy.losses + ' · ' + activeBuy.samples + '/30</small></span>' +
      '<span>SELL <strong>' + activeLabel(activeSell) + '</strong><small>' + activeSell.wins + ' / ' + activeSell.losses + ' · ' + activeSell.samples + '/30</small></span></div></div>' +
      '<p class="terminal-details">Допуск BUY и SELL считается независимо: для конкретного актива, направления и выбранной экспирации нужны 30 последних завершённых проверок с точностью не ниже 85%. Ничьи не входят в расчёт точности. Матрица ниже показывает BUY и SELL отдельно по каждой экспирации, суммарно по активам; это обзор, а не допуск отдельного инструмента. Если выборка меньше 30 или порог не достигнут, система показывает WAIT. Прошлые результаты не гарантируют будущую точность. Журнал хранится локально в браузере этого устройства и не синхронизируется с другими устройствами.</p>' +
      '<div class="expiry-matrix">' + horizonStats + '</div>' +
      (recent.length ? recent.map(x => '<div class="market-row"><span class="asset">' + safe(x.symbol) + (x.otc ? ' · OTC' : '') +
        '<small>' + (x.direction === "UP" ? "BUY" : "SELL") + ' · ' + new Date(x.entryTime).toLocaleString() +
        ' · ' + Math.round(x.duration / 1000) + ' сек.</small></span><span class="price">' + priceFormat(x.entryPrice) +
        ' → ' + (x.exitPrice == null ? 'ожидание' : priceFormat(x.exitPrice)) + '</span><span class="signal ' +
        (x.result === 'WIN' ? 'up' : x.result === 'LOSS' ? 'down' : 'wait') + '">' + x.result + '</span></div>').join('') :
        '<div class="empty-state">Пока нет записей. Сигналы будут записываться автоматически после подтверждения.</div>');
  }
  function processJournalTick(tick) {
    const key = keyOf(tick.symbol, tick.otc);
    let changed = false;
    const durations = [5000,10000,15000,30000,45000,60000,300000];
    const pendingByDuration = new Set();
    const latestByDuration = new Map();

    // One pass over the journal replaces repeated some()/reduce() scans for
    // every expiry. This matters when the terminal tracks many symbols at once.
    for (const item of journal) {
      if (item.key !== key) continue;
      const previousLatest = latestByDuration.get(item.duration) || 0;
      if (item.entryTime > previousLatest) latestByDuration.set(item.duration, item.entryTime);
      if (item.result === "PENDING") {
        if (tick.time >= item.entryTime + item.duration) {
          item.exitPrice = tick.price;
          item.exitTime = tick.time;
          const delta = tick.price - item.entryPrice;
          item.result = Math.abs(delta) < 1e-12 ? "TIE" : ((item.direction === "UP" && delta > 0) || (item.direction === "DOWN" && delta < 0) ? "WIN" : "LOSS");
          changed = true;
        } else {
          pendingByDuration.add(item.duration);
        }
      }
    }

    // Start the next non-overlapping observation only after the previous lane settles.
    const direction = stableSignals.get(key)?.direction || "WAIT";
    if (direction === "UP" || direction === "DOWN") {
      for (const duration of durations) {
        if (!pendingByDuration.has(duration) && tick.time > (latestByDuration.get(duration) || 0)) {
          journal.push({
            key, symbol: tick.symbol, otc: tick.otc, direction,
            entryPrice: tick.price, entryTime: tick.time, duration,
            result: "PENDING", exitPrice: null, exitTime: null
          });
          changed = true;
        }
      }
    }

    if (changed) {
      journalStatsCache.clear();
      saveJournal();
    }
  }

  // Coalesce bursts from the multi-asset WebSocket feed. Re-scanning and rebuilding
  // the full 150-row market list for every individual tick made the browser stutter.
  let pendingScanTimer = null;
  function scheduleMarketScan() {
    if (pendingScanTimer) return;
    pendingScanTimer = setTimeout(() => {
      pendingScanTimer = null;
      scan();
    }, 750);
  }
  let selectedRenderQueued = false;
  function scheduleSelectedRender() {
    if (selectedRenderQueued) return;
    selectedRenderQueued = true;
    requestAnimationFrame(() => {
      selectedRenderQueued = false;
      updateLiveStatus();
      renderChart();
      updateTerminal();
    });
  }

  function scan() {
    const market=$("market")?.value || "all";
    signals=symbols.filter(s=>market==="all"||(market==="forex"&&!s.otc)||(market==="otc"&&s.otc)).map(s=>{
      const list=feeds.get(keyOf(s.symbol,s.otc)) || [];
      const a=analyzeStable(keyOf(s.symbol,s.otc),list);
      const last=list[list.length-1];
      const fresh=!!last && Date.now()-last.time<=Math.max(15000,intervalMs()*2);
      const result={...s,...a,price:last?.price || null,count:list.length,fresh};
      // Never leave an actionable UP/DOWN signal on screen after its quote stream goes stale.
      if(!fresh){result.direction="WAIT";result.voteStrength=0;result.reason="Ожидание свежих котировок";}
      return result;
    });
    signals.sort((a,b)=>Number(b.fresh)-Number(a.fresh)||b.voteStrength-a.voteStrength);
    renderMarkets();
    renderBestAsset();
    renderJournal();
  }
  function forexMarketClosed(date = new Date()) {
    const day = date.getUTCDay();
    const hour = date.getUTCHours();
    // FX generally trades from Sunday 22:00 UTC through Friday 22:00 UTC.
    return day === 6 || (day === 0 && hour < 22) || (day === 5 && hour >= 22);
  }
  function renderBestAsset() {
    const host=$("bestAssetPanel");
    if(!host)return;
    const duration=expiryDuration();
    const qualified=signals.filter(s=>{
      if(!s.fresh||s.count<55||(s.direction!=="UP"&&s.direction!=="DOWN"))return false;
      return signalPassesAccuracyGate(keyOf(s.symbol,s.otc),duration,s.direction);
    }).map(s=>{
      const stats=accuracyStats(keyOf(s.symbol,s.otc),duration,s.direction);
      return {...s,stats};
    }).sort((a,b)=>b.stats.accuracy-a.stats.accuracy||b.voteStrength-a.voteStrength||b.count-a.count);
    const name=$("bestAssetName"),dir=$("bestAssetDirection"),reason=$("bestAssetReason");
    const status=$("bestAssetStatus"),accuracy=$("bestAssetAccuracy"),strength=$("bestAssetStrength");
    const expiry=$("bestAssetExpiry"),button=$("bestAssetSelect"),caption=$("bestAssetCaption");
    if(expiry)expiry.textContent=$("terminalExpiry")?.selectedOptions?.[0]?.textContent||"1 минута";
    if(!qualified.length){
      if(name)name.textContent="Пока нет подтверждённого кандидата";
      if(dir){dir.textContent="WAIT · НЕ ВХОДИТЬ";dir.className="best-asset-wait";}
      if(reason)reason.textContent="Ни один актив пока не сочетает свежие котировки, минимум 55 наблюдений и 30 завершённых проверок с точностью от 85% на выбранной экспирации.";
      if(status)status.textContent="НЕТ ДОПУСКА";
      if(accuracy)accuracy.textContent="—";
      if(strength)strength.textContent="—";
      if(caption)caption.textContent="СИСТЕМА НЕ ВЫБИРАЕТ АКТИВ БЕЗ ДОКАЗАТЕЛЬСТВ";
      if(button){button.disabled=true;delete button.dataset.symbol;delete button.dataset.otc;}
      return;
    }
    const best=qualified[0];
    if(name)name.textContent=best.symbol+(best.otc?" · OTC":" · FOREX");
    if(dir){dir.textContent=best.direction==="UP"?"▲ BUY · ВВЕРХ":"▼ SELL · ВНИЗ";dir.className=best.direction==="UP"?"best-asset-up":"best-asset-down";}
    if(reason)reason.textContent="Лучший результат среди активов, прошедших фильтр. "+best.stats.wins+" побед из "+best.stats.samples+" проверок; "+(best.reason||"направление подтверждено")+".";
    if(status)status.textContent="КАНДИДАТ ПРОВЕРЕН";
    if(accuracy)accuracy.textContent=best.stats.accuracy.toFixed(1)+"%";
    if(strength)strength.textContent=best.voteStrength+"/100";
    if(caption)caption.textContent="ЛУЧШИЙ ИЗ "+qualified.length+" ПРОШЕДШИХ ФИЛЬТР";
    if(button){button.disabled=false;button.dataset.symbol=best.symbol;button.dataset.otc=String(best.otc);}
  }

  function renderMarkets() {
    const el=$("marketList"); if(!el)return;
    const query=String($("marketSearch")?.value||"").trim().toLowerCase();
    const duration=expiryDuration();
    const visibleSignals=signals.filter(s=>!query||(s.symbol+(s.otc?" otc":" forex")).toLowerCase().includes(query));
    el.innerHTML=visibleSignals.map(s=>{
      const active=s.symbol===selected.symbol && s.otc===selected.otc;
      const key=keyOf(s.symbol,s.otc);
      const hasDirection=s.direction==="UP"||s.direction==="DOWN";
      const stats=hasDirection?accuracyStats(key,duration,s.direction):null;
      const qualified=s.fresh && hasDirection && signalPassesAccuracyGate(key,duration,s.direction);
      const shownDirection=qualified?s.direction:"WAIT";
      const direction=shownDirection==="UP"?"up":shownDirection==="DOWN"?"down":"wait";
      const feedNote = !s.fresh ? (!s.otc && forexMarketClosed() && !s.count ? "FOREX · рынок закрыт" : (s.count ? "STALE · нет свежих тиков" : "NO LIVE DATA")) :
        (qualified ? "ПРОВЕРЕНО "+stats.accuracy.toFixed(1)+"% · "+stats.samples+" сделок" :
          (hasDirection ? "ФИЛЬТР 85% · "+stats.samples+"/30 · "+stats.accuracy.toFixed(1)+"%" :
            "ОЖИДАНИЕ ПОДТВЕРЖДЕНИЯ"));
      return '<button class="market-row '+(active?"selected":"")+'" data-symbol="'+safe(s.symbol)+'" data-otc="'+s.otc+'"><span class="asset">'+safe(s.symbol)+(s.otc?" · OTC":"")+'<small>'+feedNote+' · '+(s.rsi==null?"RSI —":"RSI "+s.rsi.toFixed(1))+'</small></span><span class="price">'+(s.price==null?"—":priceFormat(s.price))+'</span><span class="signal '+direction+'">'+shownDirection+' '+(qualified?s.voteStrength+"/100":"—")+'</span></button>';
    }).join("") || '<div class="empty-state"><b>Ничего не найдено</b><p>Измени поисковый запрос или фильтр рынка.</p></div>';
    const up=signals.filter(s=>s.direction==="UP"&&s.fresh&&signalPassesAccuracyGate(keyOf(s.symbol,s.otc),duration,s.direction)).length;
    const down=signals.filter(s=>s.direction==="DOWN"&&s.fresh&&signalPassesAccuracyGate(keyOf(s.symbol,s.otc),duration,s.direction)).length;
    const wait=signals.length-up-down;
    if($("signalCountUp"))$("signalCountUp").textContent=String(up);
    if($("signalCountDown"))$("signalCountDown").textContent=String(down);
    if($("signalCountWait"))$("signalCountWait").textContent=String(wait);
  }
  function ensureTvChart() {
    const host = $("candleChart");
    if (!host || !window.LightweightCharts) return false;
    if (tvChart) return true;
    host.replaceChildren();
    tvChart = LightweightCharts.createChart(host, {
      width: Math.max(320, host.clientWidth || 900), height: 390,
      layout: { background: { type: "solid", color: "#111820" }, textColor: "#aebbc7", fontFamily: "DM Mono, monospace" },
      grid: { vertLines: { color: "#202d38" }, horzLines: { color: "#202d38" } },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#344451", autoScale: true },
      timeScale: { borderColor: "#344451", timeVisible: true, secondsVisible: true, rightOffset: 6, barSpacing: 9, minBarSpacing: 3 },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true }
    });
    tvCandleSeries = tvChart.addCandlestickSeries({
      upColor: "#26a69a", downColor: "#ef5350",
      borderUpColor: "#26a69a", borderDownColor: "#ef5350",
      wickUpColor: "#26a69a", wickDownColor: "#ef5350",
      priceLineVisible: true, lastValueVisible: true
    });
    tvChart.subscribeCrosshairMove(param => {
      const p = param && param.seriesData && tvCandleSeries ? param.seriesData.get(tvCandleSeries) : null;
      if (p && $("terminalChartPrice")) $("terminalChartPrice").textContent = "O " + priceFormat(p.open) + "  H " + priceFormat(p.high) + "  L " + priceFormat(p.low) + "  C " + priceFormat(p.close);
    });
    if (typeof ResizeObserver !== "undefined") {
      tvResizeObserver = new ResizeObserver(entries => {
        const width = Math.floor(entries[0]?.contentRect?.width || host.clientWidth || 900);
        if (tvChart && width > 0) tvChart.applyOptions({ width });
      });
      tvResizeObserver.observe(host);
    }
    return true;
  }
  function renderChart() {
    const host = $("candleChart"); if (!host) return;
    const list = currentFeed();
    const bars = candles(list).map(b => ({
      time: Math.floor(b.time / 1000), open: b.open, high: b.high, low: b.low, close: b.close
    })).filter((b,i,a) => Number.isFinite(b.time) && (!i || b.time > a[i-1].time));
    if ($("terminalChartTitle")) $("terminalChartTitle").textContent = selected.symbol + (selected.otc ? " · OTC" : " · FOREX");
    if ($("chartAssetSelect")) $("chartAssetSelect").value = currentKey();
    if ($("chartTimeframe")) $("chartTimeframe").textContent = ($("chartTimeframeSelect")?.value || "1m") + " · " + bars.length + " свечей";
    const source = $("chartSourceTag");
    const last = list[list.length - 1];
    const age = last ? Math.max(0, Date.now() - last.time) : Infinity;
    const fresh = age < Math.max(15000, intervalMs() * 2);
    if (source) source.textContent = fresh ? "LIVE WS" : (list.length ? "STALE DATA" : (!selected.otc && forexMarketClosed() ? "FOREX MARKET CLOSED" : "WAITING FOR WS"));
    if ($("terminalChartPrice")) $("terminalChartPrice").textContent = last ? "Цена: " + priceFormat(last.price) : "Цена: —";
    if (!ensureTvChart()) {
      if (source) source.textContent = "LOADING CHART LIBRARY";
      host.setAttribute("aria-label", "Загрузка библиотеки графика");
      return;
    }
    tvCandleSeries.setData(bars);
    if (tvChartKey !== currentKey()) {
      tvChartKey = currentKey();
      tvChart.timeScale().fitContent();
    }
    if (!bars.length) host.setAttribute("aria-label", "Нет полученных свечей. Ожидание реальных котировок WebSocket.");
    else host.setAttribute("aria-label", "Свечной график " + selected.symbol + (selected.otc ? " OTC" : " Forex"));
  }
  window.addEventListener("binarium:chartlibready", () => {
    renderChart();
    requestAnimationFrame(() => { if (tvChart) tvChart.applyOptions({ width: Math.max(320, $("candleChart")?.clientWidth || 900) }); });
  });
  function renderSentiment() {
    const el=$("sentimentOverview"); if(!el)return;
    const duration=expiryDuration();
    const ready=signals.filter(x=>x.count>=55&&x.fresh&&
      (x.direction==="UP"||x.direction==="DOWN")&&
      signalPassesAccuracyGate(keyOf(x.symbol,x.otc),duration,x.direction));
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

  let requestedSignal = null;
  function selectInstrument(symbol,otc) {
    selected={symbol,otc};
    requestedSignal = null;
    if($("feedSymbol"))$("feedSymbol").value=symbol;
    if($("feedOtc"))$("feedOtc").checked=otc;
    if($("feedConnect") && $("feedConnect").disabled) {
      $("feedSymbol").dispatchEvent(new Event("change"));
    }
    scan();renderChart();
  }
  $("bestAssetSelect")?.addEventListener("click",e=>{
    const button=e.currentTarget;
    if(button.disabled||!button.dataset.symbol)return;
    selectInstrument(button.dataset.symbol,button.dataset.otc==="true");
    const terminal=$("terminalPanel");
    terminal?.scrollIntoView({behavior:"smooth",block:"start"});
    if($("terminalAsset"))$("terminalAsset").value=currentKey();
    updateTerminal();
  });
  $("marketList")?.addEventListener("click",e=>{
    const row=e.target.closest("[data-symbol]");if(!row)return;
    selectInstrument(row.dataset.symbol,row.dataset.otc==="true");

  });
  $("market")?.addEventListener("change",scan);
  $("marketSearch")?.addEventListener("input",renderMarkets);
  $("marketList")?.addEventListener("click",()=>{const v=$("terminalAsset");if(v)v.value=selected.symbol+"|"+String(selected.otc);updateTerminal();});
  $("chartTimeframeSelect")?.addEventListener("change",()=>{if($("feedInterval")){$("feedInterval").value=$("chartTimeframeSelect").value;$("feedInterval").dispatchEvent(new Event("change"));}renderChart();scan();});
  $("chartAssetSelect")?.addEventListener("change",e=>{const [symbol,otc]=e.target.value.split("|");selectInstrument(symbol,otc==="true");if($("terminalAsset"))$("terminalAsset").value=e.target.value;updateTerminal();});
  $("chartRefreshBtn")?.addEventListener("click",renderChart);
  $("scanBtn")?.addEventListener("click",scan);
  $("feedSymbol")?.addEventListener("change",()=>{selected.symbol=$("feedSymbol").value;selected.otc=!!$("feedOtc").checked;scan();renderChart();});
  $("feedOtc")?.addEventListener("change",()=>{selected.symbol=$("feedSymbol").value;selected.otc=$("feedOtc").checked;scan();renderChart();});

  function updateTerminal() {
    const list=currentFeed(), last=list[list.length-1];
    const fresh=!!last && Date.now()-last.time<=Math.max(15000,intervalMs()*2);
    const snapshot=requestedSignal && requestedSignal.key===currentKey() ? requestedSignal : null;
    const a=snapshot ? snapshot.analysis : null;
    const expired=!!snapshot && Date.now()>=snapshot.expiresAt;
    const hasSignal=!!a && (a.direction==="UP"||a.direction==="DOWN");
    const direction=hasSignal ? a.direction : "WAIT";
    const result=$("terminalResult");
    if(result){
      let label="ОЖИДАЕТ НАЖАТИЯ", headline="АНАЛИЗ...", cls="wait", small="Нажми «Получить сигнал»: система зафиксирует один результат по 26 индикаторам.";
      if(snapshot && !fresh){
        label="НЕТ СВЕЖИХ КОТИРОВОК";
        headline="АНАЛИЗ...";
        small="Поток котировок устарел. Запроси новый сигнал после восстановления данных.";
      } else if(snapshot && expired && hasSignal){
        label="СРОК СИГНАЛА ИСТЁК";
        headline="ИСТЁК";
        small="Предыдущий сигнал "+(direction==="UP"?"BUY":"SELL")+" больше не актуален. Нажми кнопку для нового анализа.";
      } else if(snapshot && hasSignal){
        label="ЗАФИКСИРОВАННЫЙ СИГНАЛ";
        headline=direction==="UP"?"▲ BUY":"▼ SELL";
        cls=direction==="UP"?"up":"down";
        small=(a.reason||"Подтверждённое направление")+". Сила: "+a.voteStrength+"/100 · цена входа: "+(snapshot.price==null?"—":priceFormat(snapshot.price))+" · действует до "+new Date(snapshot.expiresAt).toLocaleTimeString();
      } else if(snapshot){
        label="СИГНАЛ НЕ ПОДТВЕРЖДЁН";
        headline="АНАЛИЗ...";
        small=safe(a?.reason||"Недостаточно согласованных показаний. Не выдаю случайный BUY/SELL.");
      }
      result.innerHTML='<span class="terminal-result-label">'+label+' · '+safe(selected.symbol)+(selected.otc?' OTC':' FOREX')+'</span><strong class="terminal-'+cls+'">'+headline+'</strong><small>'+small+'</small>';
    }
    if($("panelLiveState"))$("panelLiveState").textContent=fresh?"LIVE DATA":"ОЖИДАНИЕ ДАННЫХ";
    const signalButton = $("getSignalBtn");
    if (signalButton) {
      signalButton.disabled = !fresh;
      signalButton.textContent = fresh ? "ПОЛУЧИТЬ СИГНАЛ" : "ОЖИДАНИЕ КОТИРОВОК";
      signalButton.setAttribute("aria-label", fresh ? "Получить сигнал по свежим котировкам" : "Ожидание свежих котировок");
    }
    const orderCard = $("orderSignalCard");
    if (orderCard) {
      const headline = snapshot && fresh && !expired && hasSignal ? (direction === "UP" ? "▲ BUY" : "▼ SELL") : snapshot && expired ? "ИСТЁК" : snapshot && fresh ? "WAIT" : "ОЖИДАНИЕ";
      const detail = snapshot && fresh && !expired && hasSignal
        ? a.reason + " · " + a.voteStrength + "/100"
        : snapshot && fresh ? (a?.reason || "Нет подтверждённого направления") : "Ожидание свежих котировок";
      orderCard.innerHTML = "<small>ПОСЛЕДНИЙ СИГНАЛ · " + (fresh ? "LIVE" : "NO DATA") + "</small><b class='" + (hasSignal && fresh && !expired ? (direction === "UP" ? "up" : "down") : "wait") + "'>" + headline + "</b><span>" + safe(detail) + "</span>";
    }
    if($("terminalChartTitle"))$("terminalChartTitle").textContent=selected.symbol+(selected.otc?' · OTC':' · FOREX');
    if($("terminalChartPrice"))$("terminalChartPrice").textContent='Цена: '+(last?priceFormat(last.price):'—');
    if($("terminalSignalDetails")){
      $("terminalSignalDetails").textContent=!snapshot
        ?"Нажми «Получить сигнал», чтобы зафиксировать результат анализа выбранного актива."
        :(!fresh?"Поток котировок устарел. Запроси новый сигнал."
          :(expired?"Срок действия результата истёк. Предыдущий результат: "+(hasSignal?direction==="UP"?"BUY":"SELL":"без сигнала")+"."
            :(hasSignal?(direction==="UP"?"BUY":"SELL")+" · "+a.reason+" · Сила "+a.voteStrength+"/100 · BUY "+a.buy+" / SELL "+a.sell+" · Группы BUY "+(a.upGroups||0)+" / SELL "+(a.downGroups||0)+" · Наблюдений "+snapshot.tickCount
              :"Сигнал не подтверждён: "+(a?.reason||"недостаточно данных"))));
    }
    if($("terminalIndicators"))$("terminalIndicators").innerHTML=!snapshot
      ?'<div class="indicator-summary">НАЖМИ «ПОЛУЧИТЬ СИГНАЛ» ДЛЯ АНАЛИЗА 26 ИНДИКАТОРОВ</div>'
      :'<div class="indicator-summary">26 ИНДИКАТОРОВ · BUY '+a.buy+' / SELL '+a.sell+' / NEUTRAL '+(26-a.buy-a.sell)+'</div>'+((a.groups||[]).map(g=>'<div class="indicator-summary">'+safe(g.name)+' · BUY '+g.buy+' / SELL '+g.sell+' · '+g.direction+'</div>').join(''))+((a.indicators||[]).map(x=>'<div class="indicator-row"><span>'+safe(x.name)+'</span><b class="'+(x.vote===1?'up':x.vote===-1?'down':'wait')+'">'+(x.vote===1?'BUY':x.vote===-1?'SELL':'NEUTRAL')+'</b></div>').join(''));
    if($("terminalForecast"))$("terminalForecast").textContent=!snapshot
      ?"Прогноз появится после нажатия кнопки анализа."
      :expired?"Срок действия сигнала истёк. Выполни новый анализ."
        :!fresh?"Нет свежих котировок для проверки сигнала."
          :hasSignal?(direction==="UP"?"BUY":"SELL")+" · "+a.reason+". Техническая оценка не гарантирует движение цены."
            :"Нет подтверждённого направления. Не выдаю случайный сигнал.";
  }
  function populateAssetSelectors() {
    const chart = $("chartAssetSelect");
    const terminal = $("terminalAsset");
    const auto = $("autoAsset");
    const feed = $("feedSymbol");
    const selectedValue = currentKey();
    const uniqueSymbols = [...new Set(symbols.map(x => x.symbol))];
    if (chart) {
      chart.replaceChildren();
      for (const item of symbols) {
        const option = document.createElement("option");
        option.value = keyOf(item.symbol, item.otc);
        option.textContent = item.symbol + " · " + item.type + (item.otc ? " · OTC" : "");
        chart.appendChild(option);
      }
      chart.value = selectedValue;
    }
    for (const el of [terminal, auto]) {
      if (!el) continue;
      const keep = el.value || selectedValue;
      el.replaceChildren();
      for (const item of symbols) {
        const option = document.createElement("option");
        option.value = keyOf(item.symbol, item.otc);
        option.textContent = item.symbol + (item.otc ? " · OTC" : " · Forex");
        el.appendChild(option);
      }
      el.value = [...el.options].some(o => o.value === keep) ? keep : selectedValue;
    }
    if (feed) {
      const keep = feed.value || selected.symbol;
      feed.replaceChildren();
      for (const symbol of uniqueSymbols) {
        const option = document.createElement("option");
        option.value = symbol;
        option.textContent = symbol;
        feed.appendChild(option);
      }
      feed.value = uniqueSymbols.includes(keep) ? keep : selected.symbol;
    }
  }
  populateAssetSelectors();
  $("terminalAsset")?.addEventListener("change",e=>{const [symbol,otc]=e.target.value.split("|");selectInstrument(symbol,otc==="true");updateTerminal();});
  $("terminalExpiry")?.addEventListener("change",e=>{requestedSignal=null;if($("feedInterval")){$("feedInterval").value=e.target.value;$("feedInterval").dispatchEvent(new Event("change"));}updateTerminal();});
  $("getSignalBtn")?.addEventListener("click",()=>{
    const list=currentFeed(), analysis=analyzeStable(currentKey(),list), last=list[list.length-1];
    const fresh=!!last && Date.now()-last.time<=Math.max(15000,intervalMs()*2);
    const requestedAt=Date.now();
    const accuracy = accuracyStats(currentKey(), expiryDuration(), analysis.direction);
    const qualified = signalPassesAccuracyGate(currentKey(), expiryDuration(), analysis.direction);
    const gatedAnalysis = fresh && (analysis.direction === "UP" || analysis.direction === "DOWN") && !qualified
      ? {...analysis,direction:"WAIT",voteStrength:0,reason:"BUY/SELL пока скрыт: проверено "+accuracy.samples+"/30 последних сделок, точность "+accuracy.accuracy.toFixed(1)+"%. Нужны минимум 30 сделок и не менее 85% на последних 30 проверках."}
      : analysis;
    requestedSignal={key:currentKey(),analysis:fresh?gatedAnalysis:{...analysis,direction:"WAIT",voteStrength:0,reason:"Нет свежих котировок — запроси сигнал после восстановления потока"},price:fresh?last.price:null,tickCount:list.length,requestedAt,expiresAt:requestedAt+expiryDuration()};
    window.dispatchEvent(new CustomEvent("binarium:signal", { detail: {
      symbol: selected.symbol, otc: selected.otc,
      direction: requestedSignal.analysis.direction,
      strength: Number(requestedSignal.analysis.voteStrength || 0),
      price: requestedSignal.price,
      requestedAt, expiresAt: requestedSignal.expiresAt,
      reason: requestedSignal.analysis.reason || ""
    }}));
    updateTerminal();
    $("terminalResult")?.classList.add("terminal-flash");
    setTimeout(()=>$("terminalResult")?.classList.remove("terminal-flash"),450);
  });
  // Trade Terminal controls: BUY/SELL request a read-only directional check, never a broker order.
  function requestDirectionalCheck(direction) {
    const amount = Number($("orderAmount")?.value || 10);
    const status = $("orderStatus");
    if (!Number.isFinite(amount) || amount < 1 || amount > 10000) {
      if (status) status.textContent = "Укажи условную сумму от 1 до 10 000.";
      $("orderAmount")?.focus();
      return;
    }
    const expiry = $("orderExpiry")?.value || $("terminalExpiry")?.value || "1m";
    if ($("terminalExpiry")) $("terminalExpiry").value = expiry;
    if ($("orderExpiry")) $("orderExpiry").value = expiry;
    const list = currentFeed();
    const analysis = analyzeStable(currentKey(), list);
    const last = list[list.length - 1];
    const fresh = !!last && Date.now() - last.time <= Math.max(15000, intervalMs() * 2);
    const expected = direction === "UP" ? "BUY" : "SELL";
    const stats = accuracyStats(currentKey(), expiryDuration(), direction);
    const qualified = signalPassesAccuracyGate(currentKey(), expiryDuration(), direction);
    const matches = fresh && analysis.direction === direction && qualified;
    if (status) {
      status.textContent = !fresh
        ? "Нет свежих котировок. Направление не подтверждено."
        : matches
          ? expected + " прошёл фильтр последних 30 проверок · " + stats.accuracy.toFixed(1) + "% · условная сумма $" + amount
          : !qualified
            ? "BUY/SELL скрыт фильтром качества: " + stats.samples + "/30 проверок, точность " + stats.accuracy.toFixed(1) + "% (нужно ≥85%)."
            : "Анализ не подтвердил " + expected + ". Результат: " + (analysis.direction === "WAIT" ? "WAIT" : analysis.direction === "UP" ? "BUY" : "SELL") + "."; 
    }
    const signalButton = $("getSignalBtn");
    if (signalButton) signalButton.click();
  document.querySelectorAll("[data-terminal-direction]").forEach(button => {
      button.classList.toggle("selected", button.dataset.terminalDirection === direction);
      button.setAttribute("aria-pressed", String(button.dataset.terminalDirection === direction));
    });
  }
  document.querySelectorAll("[data-terminal-direction]").forEach(button => {
    button.addEventListener("click", () => requestDirectionalCheck(button.dataset.terminalDirection));
  });
  $("orderGetSignalBtn")?.addEventListener("click", () => $("getSignalBtn")?.click());
  $("orderExpiry")?.addEventListener("change", event => {
    if ($("terminalExpiry")) $("terminalExpiry").value = event.target.value;
    requestedSignal = null;
    updateTerminal();
  });
  $("terminalExpiry")?.addEventListener("change", event => {
    if ($("orderExpiry")) $("orderExpiry").value = event.target.value;
  });
  $("terminalAsset")?.addEventListener("change", () => {
    if ($("orderAssetName")) $("orderAssetName").textContent = selected.symbol + (selected.otc ? " · OTC" : " · FOREX");
  });
  $("orderAmount")?.addEventListener("input", () => {
    const amount = Number($("orderAmount").value);
    if ($("orderStatus") && amount >= 1 && amount <= 10000) $("orderStatus").textContent = "Условная сумма $" + amount + " · режим анализа";
  });
  document.querySelectorAll(".terminal-tab").forEach(btn=>btn.addEventListener("click",()=>{document.querySelectorAll(".terminal-tab").forEach(x=>x.classList.toggle("active",x===btn));document.querySelectorAll(".terminal-tab-content").forEach(x=>x.classList.toggle("active",x.dataset.pane===btn.dataset.tab));if(btn.dataset.tab==="chart")renderChart();if(btn.dataset.tab==="calendar")loadTerminalCalendar();if(btn.dataset.tab==="journal")renderJournal();}));
  async function loadTerminalCalendar(){const el=$("terminalCalendar");if(!el||el.dataset.loaded)return;el.textContent="Загружаю календарь…";try{const r=await fetch("/api/calendar",{cache:"no-store"});if(!r.ok)throw new Error("Calendar API HTTP "+r.status);const d=await r.json();el.dataset.loaded="1";el.innerHTML=(d.events||[]).slice(0,8).map(x=>'<div class="terminal-event"><b>'+safe(x.title)+'</b><small>'+safe(x.currency)+' · '+safe(x.impact)+' · '+safe(x.date||"")+'</small></div>').join("")||"Нет доступных событий календаря.";}catch{el.textContent="Экономический календарь временно недоступен.";}}
  renderAudit();scan();updateLiveStatus();renderChart();updateTerminal();
  // Re-evaluate freshness even when the upstream feed silently stalls.
  setInterval(()=>{scan();updateLiveStatus();updateTerminal();},5000);
  window.addEventListener("resize",renderChart);
  window.addEventListener("binarium:chartlibready",renderChart);
})();

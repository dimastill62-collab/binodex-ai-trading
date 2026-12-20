"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const symbols = [
    {symbol:"USD/JPY",type:"FOREX",otc:false},{symbol:"USD/CAD",type:"FOREX",otc:false},
    {symbol:"EUR/USD",type:"FOREX",otc:false},{symbol:"GBP/USD",type:"FOREX",otc:false},
    {symbol:"EUR/JPY",type:"FOREX",otc:false},{symbol:"AUD/USD",type:"FOREX",otc:false},
    {symbol:"GBP/JPY",type:"FOREX",otc:false},{symbol:"EUR/GBP",type:"FOREX",otc:false},
    {symbol:"USD/CHF",type:"FOREX",otc:false},{symbol:"NZD/USD",type:"FOREX",otc:false},
    {symbol:"USD/JPY",type:"OTC",otc:true},{symbol:"USD/CAD",type:"OTC",otc:true},{symbol:"EUR/USD",type:"OTC",otc:true},{symbol:"GBP/USD",type:"OTC",otc:true},{symbol:"EUR/JPY",type:"OTC",otc:true},{symbol:"AUD/USD",type:"OTC",otc:true},{symbol:"GBP/JPY",type:"OTC",otc:true},{symbol:"EUR/GBP",type:"OTC",otc:true},{symbol:"USD/CHF",type:"OTC",otc:true},{symbol:"NZD/USD",type:"OTC",otc:true},
  ];
  const feeds = new Map();
  let selected = {symbol:"USD/JPY",otc:true};
  let signals = [];
  let lastTickAt = 0;
  const keyOf = (s, otc) => s + (otc ? "|OTC" : "|FOREX");
  const currentKey = () => keyOf(selected.symbol, selected.otc);
  const intervalMs = () => ({ "5s":5000,"10s":10000,"15s":15000,"30s":30000,"45s":45000,"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000 }[$("timeframe")?.value || $("feedInterval")?.value || "1m"] || 60000);
  const currentFeed = () => feeds.get(currentKey()) || [];
  const priceFormat = n => n < 10 ? n.toFixed(5) : n < 100 ? n.toFixed(3) : n.toFixed(2);
  const safe = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function parseTick(detail) {
    const envelope = detail && typeof detail === "object" ? detail : {};
    let v = envelope.event || envelope.data || envelope;
    if (Array.isArray(v)) v = v.length > 1 ? v[1] : v[0];
    if (Array.isArray(v) && v.length > 1 && typeof v[1] === "object") v = v[1];
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
    if (!v || typeof v !== "object") return null;
    const candidate = v.data && typeof v.data === "object" ? v.data : v;
    const price = Number(candidate.price ?? candidate.close ?? candidate.last ?? candidate.rate ?? candidate.value);
    const rawTime = Number(candidate.timestamp ?? candidate.time ?? candidate.ts ?? envelope.receivedAt ?? Date.now());
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(rawTime)) return null;
    const time = rawTime < 1e12 ? rawTime * 1000 : rawTime;
    const now = Date.now();
    // Reject delayed historical frames and impossible future timestamps: neither is a live quote.
    if (time > now + 30000 || now - time > 120000) return null;
    const rawSymbol = String(candidate.symbol || candidate.asset || "").toUpperCase();
    // Do not assign an unidentified upstream instrument to the currently selected market.
    if (!rawSymbol) return null;
    const otc = /-OTC$/.test(rawSymbol);
    const symbol = rawSymbol.replace(/-OTC$/,"");
    if (!/^[A-Z0-9._-]{3,24}[/][A-Z0-9._-]{3,12}$/.test(symbol)) return null;
    return {price,time,symbol,otc};
  }
  function storeTick(tick) {
    const k = keyOf(tick.symbol, tick.otc);
    const list = feeds.get(k) || [];
    const previous = list[list.length - 1];
    if (previous && tick.time < previous.time) return;
    if (previous && tick.time === previous.time) {
      // Upstream timestamps can have one-second precision. Update that observation
      // instead of counting repeated frames as independent market evidence.
      if (previous.price === tick.price) return;
      list[list.length - 1] = tick;
    } else {
      list.push(tick);
      if (list.length > 2500) list.splice(0, list.length - 2500);
      feeds.set(k, list);
    }
    lastTickAt = Date.now();
    scan();
    processJournalTick(tick);
    if (k === currentKey()) {
      updateLiveStatus();
      renderChart();updateTerminal();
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
    let direction="WAIT",reason="26 индикаторов не дали достаточного согласия минимум в 4 группах";
    if(buy>=18&&sell<=3&&upGroups>=4){direction="UP";reason="Не менее 18 из 26 голосов и 4 из 5 групп подтверждают рост";}
    else if(sell>=18&&buy<=3&&downGroups>=4){direction="DOWN";reason="Не менее 18 из 26 голосов и 4 из 5 групп подтверждают снижение";}
    const strength=direction==="WAIT"?0:Math.round(Math.max(buy,sell)/26*100);
    return {direction,buy,sell,votes:Math.max(buy,sell),voteStrength:strength,reason,rsi:r,atr,mean,sd,roc:roc10,e9,e21,prices:p,indicators,groups,upGroups,downGroups};
  }
  // Signal lock: require 5 distinct fresh ticks before publishing a new
  // direction. Keep the last confirmed direction through brief neutral/noisy
  // readings; switch only after 5 consecutive opposite confirmations.
  const stableSignals = new Map();
  function analyzeStable(key, list) {
    const raw = analyze(list);
    const last = list && list[list.length - 1];
    let state = stableSignals.get(key);
    if (!state) state = {
      lastTick: "", candidate: "WAIT", streak: 0, neutralStreak: 0,
      direction: "WAIT", strength: 0,
      reason: "Нужно 5 последовательных подтверждений"
    };
    // Migrate an older in-memory state created before neutralStreak existed.
    if (!Number.isFinite(state.neutralStreak)) state.neutralStreak = 0;

    const tickId = last ? String(last.time) : "";
    if (tickId && tickId !== state.lastTick) {
      state.lastTick = tickId;
      if (raw.direction === "WAIT") {
        state.candidate = "WAIT";
        state.streak = 0;
        state.neutralStreak += 1;
        // Brief neutral readings do not flicker the signal. Five consecutive
        // neutral readings expire it, preventing an old direction lingering.
        if (state.neutralStreak >= 5) {
          state.direction = "WAIT";
          state.strength = 0;
          state.reason = "Подтверждение направления потеряно: 5 нейтральных проверок";
        }
      } else if (raw.direction === state.direction) {
        state.candidate = "WAIT";
        state.streak = 0;
        state.neutralStreak = 0;
        state.strength = raw.voteStrength;
        state.reason = raw.reason;
      } else {
        state.neutralStreak = 0;
        if (raw.direction === state.candidate) state.streak += 1;
        else { state.candidate = raw.direction; state.streak = 1; }
        if (state.streak >= 5) {
          state.direction = state.candidate;
          state.strength = raw.voteStrength;
          state.reason = raw.reason;
          state.candidate = "WAIT";
          state.streak = 0;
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
    return {
      ...raw,
      direction: state.direction,
      voteStrength: state.direction === "WAIT" ? 0 : state.strength,
      reason: state.direction === "WAIT"
        ? (pending ? "Проверка направления: " + state.streak + "/5 подтверждений" : state.reason)
        : (pending ? "Сохранён последний подтверждённый сигнал; проверка смены " + state.streak + "/5" : state.reason),
      confirmationCount: state.streak,
      pendingDirection: state.candidate
    };
  }

  // Forward-test journal: entries are recorded at the first confirmed signal
  // and settled only on a later live tick at/after the chosen expiry.
  const JOURNAL_KEY = "binodex_signal_forward_journal_v1";
  let journal = [];
  const journalLastDirection = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]");
    if (Array.isArray(saved)) journal = saved.filter(x => x && typeof x === "object").slice(-200);
  } catch { journal = []; }
  for (const item of journal) journalLastDirection.set(item.key, item.direction);
  function saveJournal() {
    try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal.slice(-200))); } catch {}
  }
  function expiryDuration() {
    const v = $("terminalExpiry")?.value || "1m";
    return ({ "5s":5000,"10s":10000,"15s":15000,"30s":30000,"45s":45000,"1m":60000,"5m":300000 })[v] || 60000;
  }
  function renderJournal() {
    const host = $("journalContent");
    if (!host) return;
    const settled = journal.filter(x => x.result === "WIN" || x.result === "LOSS");
    const wins = settled.filter(x => x.result === "WIN").length;
    const losses = settled.filter(x => x.result === "LOSS").length;
    const ties = journal.filter(x => x.result === "TIE").length;
    const pending = journal.filter(x => x.result === "PENDING").length;
    const accuracy = wins + losses >= 30 ? (wins / (wins + losses) * 100).toFixed(1) + "%" : "Мало данных";
    const recent = journal.slice(-12).reverse();
    const horizons=[5000,10000,15000,30000,45000,60000,300000];
    const horizonStats=horizons.map(ms=>{
      const rows=journal.filter(x=>x.duration===ms&&(x.result==="WIN"||x.result==="LOSS"));
      const w=rows.filter(x=>x.result==="WIN").length,l=rows.length-w;
      const pct=rows.length>=30?(w/rows.length*100).toFixed(1)+"%":"Недостаточно данных";
      return '<div class="expiry-stat"><small>'+Math.round(ms/1000)+' СЕК.</small><b>'+pct+'</b><span>'+w+' / '+l+' · '+rows.length+'</span></div>';
    }).join("");
    host.innerHTML = '<div class="terminal-metrics"><div>ЗАВЕРШЕНО <b>'+settled.length+'</b></div><div>ОБЩАЯ ТОЧНОСТЬ <b>'+accuracy+'</b></div><div>ПОБЕДЫ / ПОТЕРИ <b>'+wins+' / '+losses+'</b></div><div>НИЧЬИ / ОЖИДАЮТ <b>'+ties+' / '+pending+'</b></div></div>' +
      '<p class="terminal-details">Каждый подтверждённый сигнал одновременно проверяется на семи экспирациях. Точность по горизонту появляется после 30 завершённых наблюдений. Это тест по последующим котировкам, не доходность и не гарантия.</p>' +
      '<div class="expiry-matrix">'+horizonStats+'</div>' +
      (recent.length ? recent.map(x => '<div class="market-row"><span class="asset">'+safe(x.symbol)+(x.otc?' · OTC':'')+'<small>'+x.direction+' · '+new Date(x.entryTime).toLocaleString()+' · '+Math.round(x.duration/1000)+' сек.</small></span><span class="price">'+priceFormat(x.entryPrice)+' → '+(x.exitPrice==null?'ожидание':priceFormat(x.exitPrice))+'</span><span class="signal '+(x.result==='WIN'?'up':x.result==='LOSS'?'down':'wait')+'">'+x.result+'</span></div>').join('') : '<div class="empty-state">Пока нет записей. Сигналы будут записываться автоматически после подтверждения.</div>');
  }
  function processJournalTick(tick) {
    const key = keyOf(tick.symbol, tick.otc);
    let changed = false;
    for (const item of journal) {
      if (item.key !== key || item.result !== "PENDING" || tick.time < item.entryTime + item.duration) continue;
      item.exitPrice = tick.price;
      item.exitTime = tick.time;
      const delta = tick.price - item.entryPrice;
      item.result = Math.abs(delta) < 1e-12 ? "TIE" : ((item.direction === "UP" && delta > 0) || (item.direction === "DOWN" && delta < 0) ? "WIN" : "LOSS");
      changed = true;
    }
    const state = stableSignals.get(key);
    const direction = state?.direction || "WAIT";
    const previous = journalLastDirection.get(key) || "WAIT";
    if (direction === "WAIT") journalLastDirection.set(key, "WAIT");
    else if (direction !== previous) {
      for (const duration of [5000,10000,15000,30000,45000,60000,300000]) journal.push({ key, symbol:tick.symbol, otc:tick.otc, direction, entryPrice:tick.price, entryTime:tick.time, duration, result:"PENDING", exitPrice:null, exitTime:null });
      journalLastDirection.set(key, direction);
      changed = true;
    }
    if (journal.length > 200) journal = journal.slice(-200);
    if (changed) saveJournal();
    renderJournal();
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
    renderJournal();
  }
  function forexMarketClosed(date = new Date()) {
    const day = date.getUTCDay();
    const hour = date.getUTCHours();
    // FX generally trades from Sunday 22:00 UTC through Friday 22:00 UTC.
    return day === 6 || (day === 0 && hour < 22) || (day === 5 && hour >= 22);
  }
  function renderMarkets() {
    const el=$("marketList"); if(!el)return;
    const query=String($("marketSearch")?.value||"").trim().toLowerCase();
    const visibleSignals=signals.filter(s=>!query||(s.symbol+(s.otc?" otc":" forex")).toLowerCase().includes(query));
    el.innerHTML=visibleSignals.map(s=>{
      const active=s.symbol===selected.symbol && s.otc===selected.otc;
      const direction=s.direction==="UP"?"up":s.direction==="DOWN"?"down":"wait";
      const feedNote = !s.fresh ? (!s.otc && forexMarketClosed() && !s.count ? "FOREX · рынок закрыт" : (s.count ? "STALE · нет свежих тиков" : "NO LIVE DATA")) : s.type+" · "+s.count+" ticks";
      return '<button class="market-row '+(active?"selected":"")+'" data-symbol="'+safe(s.symbol)+'" data-otc="'+s.otc+'"><span class="asset">'+safe(s.symbol)+(s.otc?" · OTC":"")+'<small>'+feedNote+' · '+(s.rsi==null?"RSI —":"RSI "+s.rsi.toFixed(1))+'</small></span><span class="price">'+(s.price==null?"—":priceFormat(s.price))+'</span><span class="signal '+direction+'">'+s.direction+' '+(s.fresh&&s.direction!=="WAIT"?s.voteStrength+"/100":"—")+'</span></button>';
    }).join("") || '<div class="empty-state"><b>Ничего не найдено</b><p>Измени поисковый запрос или фильтр рынка.</p></div>';
    const up=signals.filter(s=>s.direction==="UP"&&s.fresh).length;
    const down=signals.filter(s=>s.direction==="DOWN"&&s.fresh).length;
    const wait=signals.length-up-down;
    if($("signalCountUp"))$("signalCountUp").textContent=String(up);
    if($("signalCountDown"))$("signalCountDown").textContent=String(down);
    if($("signalCountWait"))$("signalCountWait").textContent=String(wait);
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
    if($("chartTimeframe"))$("chartTimeframe").textContent=($("timeframe")?.value||$("feedInterval")?.value||"1m")+" · "+bars.length+" свечей";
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
  $("marketList")?.addEventListener("click",e=>{
    const row=e.target.closest("[data-symbol]");if(!row)return;
    selectInstrument(row.dataset.symbol,row.dataset.otc==="true");

  });
  $("market")?.addEventListener("change",scan);
  $("marketSearch")?.addEventListener("input",renderMarkets);
  $("marketList")?.addEventListener("click",()=>{const v=$("terminalAsset");if(v)v.value=selected.symbol+"|"+String(selected.otc);updateTerminal();});
  $("timeframe")?.addEventListener("change",()=>{if($("feedInterval")){$("feedInterval").value=$("timeframe").value;$("feedInterval").dispatchEvent(new Event("change"));}renderChart();scan();});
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
  $("terminalAsset")?.addEventListener("change",e=>{const [symbol,otc]=e.target.value.split("|");selectInstrument(symbol,otc==="true");updateTerminal();});
  $("terminalExpiry")?.addEventListener("change",e=>{requestedSignal=null;if($("feedInterval")){$("feedInterval").value=e.target.value;$("feedInterval").dispatchEvent(new Event("change"));}updateTerminal();});
  $("getSignalBtn")?.addEventListener("click",()=>{
    const list=currentFeed(), analysis=analyzeStable(currentKey(),list), last=list[list.length-1];
    const fresh=!!last && Date.now()-last.time<=Math.max(15000,intervalMs()*2);
    const requestedAt=Date.now();
    requestedSignal={key:currentKey(),analysis:fresh?analysis:{...analysis,direction:"WAIT",voteStrength:0,reason:"Нет свежих котировок — запроси сигнал после восстановления потока"},price:fresh?last.price:null,tickCount:list.length,requestedAt,expiresAt:requestedAt+expiryDuration()};
    updateTerminal();
    $("terminalResult")?.classList.add("terminal-flash");
    setTimeout(()=>$("terminalResult")?.classList.remove("terminal-flash"),450);
  });
  document.querySelectorAll(".terminal-tab").forEach(btn=>btn.addEventListener("click",()=>{document.querySelectorAll(".terminal-tab").forEach(x=>x.classList.toggle("active",x===btn));document.querySelectorAll(".terminal-tab-content").forEach(x=>x.classList.toggle("active",x.dataset.pane===btn.dataset.tab));if(btn.dataset.tab==="chart")renderChart();if(btn.dataset.tab==="calendar")loadTerminalCalendar();if(btn.dataset.tab==="journal")renderJournal();}));
  async function loadTerminalCalendar(){const el=$("terminalCalendar");if(!el||el.dataset.loaded)return;el.textContent="Загружаю календарь…";try{const r=await fetch("https://binodex-ai-trading-server.onrender.com/api/calendar");const d=await r.json();el.dataset.loaded="1";el.innerHTML=(d.events||[]).slice(0,8).map(x=>'<div class="terminal-event"><b>'+safe(x.title)+'</b><small>'+safe(x.currency)+' · '+safe(x.impact)+' · '+safe(x.date||"")+'</small></div>').join("")||"Нет доступных событий календаря.";}catch{el.textContent="Экономический календарь временно недоступен.";}}
  renderAudit();scan();updateLiveStatus();updateTerminal();
  // Re-evaluate freshness even when the upstream feed silently stalls.
  setInterval(()=>{scan();updateLiveStatus();updateTerminal();},5000);
  window.addEventListener("resize",renderChart);
})();

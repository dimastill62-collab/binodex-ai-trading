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
  const AUDIT_KEY="binodex_forward_test_v1";
  let audit=[];try{const saved=JSON.parse(localStorage.getItem(AUDIT_KEY)||"[]");if(Array.isArray(saved))audit=saved.slice(-100);}catch{}
  const recordedDirection=new Map();
  function saveAudit(){try{localStorage.setItem(AUDIT_KEY,JSON.stringify(audit.slice(-100)));}catch{}}
  function renderAudit(){
    const stats=$("auditStats"),list=$("auditList");if(!stats||!list)return;
    const done=audit.filter(x=>x.status!=="PENDING"),wins=done.filter(x=>x.status==="WIN").length,losses=done.filter(x=>x.status==="LOSS").length;
    stats.innerHTML='<div><small>ПРОВЕРЕНО</small><b>'+done.length+'</b></div><div><small>ТОЧНОСТЬ</small><b>'+(wins+losses?(wins/(wins+losses)*100).toFixed(1)+"%":"—")+'</b></div><div><small>W / L</small><b>'+wins+' / '+losses+'</b></div>';
    list.innerHTML=audit.slice(-8).reverse().map(x=>'<div class="audit-row"><span>'+safe(x.symbol)+(x.otc?' OTC':' FOREX')+' · '+x.direction+'</span><b>'+(x.status==="PENDING"?"ОЖИДАНИЕ":x.status)+'</b></div>').join("")||"Первые результаты появятся после завершения экспирации.";
  }
  function recordSignal(s,tick){
    const key=keyOf(s.symbol,s.otc);
    if(!tick||!s.fresh||(s.direction!=="UP"&&s.direction!=="DOWN")){recordedDirection.delete(key);return;}
    if(recordedDirection.get(key)===s.direction)return;
    recordedDirection.set(key,s.direction);
    audit.push({key,symbol:s.symbol,otc:s.otc,direction:s.direction,entry:tick.price,at:tick.time,expiry:intervalMs(),status:"PENDING"});
    audit=audit.slice(-100);saveAudit();renderAudit();
  }
  function settleAudit(tick){
    let changed=false;
    for(const x of audit){if(x.status!=="PENDING"||x.key!==keyOf(tick.symbol,tick.otc)||tick.time<x.at+x.expiry)continue;
      const delta=tick.price-x.entry;x.exit=tick.price;
      x.status=Math.abs(delta)<Math.max(1e-10,Math.abs(x.entry)*1e-9)?"TIE":((x.direction==="UP"&&delta>0)||(x.direction==="DOWN"&&delta<0)?"WIN":"LOSS");changed=true;}
    if(changed){saveAudit();renderAudit();}
  }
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
    settleAudit(tick);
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
    if (!list || list.length < 55) return {direction:"WAIT",votes:0,buy:0,sell:0,voteStrength:0,reason:"Нужно минимум 55 уникальных ценовых обновлений",rsi:null,atr:null,prices:[]};
    const prices=list.map(x=>x.price);
    const last=prices[prices.length-1];
    const e9=ema(prices.slice(-90),9), e21=ema(prices.slice(-120),21), e50=ema(prices.slice(-180),50);
    const fast=ema(prices.slice(-80),12), slow=ema(prices.slice(-100),26);
    const r=rsi(prices);
    const mean=prices.slice(-20).reduce((a,b)=>a+b,0)/20;
    const variance=prices.slice(-20).reduce((a,b)=>a+(b-mean)*(b-mean),0)/20;
    const sd=Math.sqrt(variance);
    const roc=(last/prices[prices.length-6]-1)*10000;
    const recent=prices.slice(-15), prior=prices.slice(-30,-15);
    const recentMove=recent[recent.length-1]-recent[0];
    const priorMove=prior[prior.length-1]-prior[0];
    const localHigh=Math.max(...prices.slice(-21,-1));
    const localLow=Math.min(...prices.slice(-21,-1));
    const momentum5=last-prices[prices.length-6];
    const momentum10=last-prices[prices.length-11];
    const z=(last-mean)/(sd||1e-12);
    const sign=v=>v>0?1:v<0?-1:0;
    const group=votes=>{
      const up=votes.filter(v=>v===1).length;
      const down=votes.filter(v=>v===-1).length;
      return up>=2&&up>down?1:down>=2&&down>up?-1:0;
    };
    // Four evidence groups reduce over-counting correlated indicators.
    const trend=group([sign(e9-e21),sign(last-e50),sign(fast-slow)]);
    const momentum=group([sign(roc),sign(momentum5),sign(momentum10)]);
    const structure=group([sign(recentMove),sign(recentMove-priorMove),last>localHigh?1:last<localLow?-1:0]);
    const oscillator=group([r>54?1:r<46?-1:0,z>0.2?1:z<-.2?-1:0,sign(last-e9)]);
    const groups=[trend,momentum,structure,oscillator];
    const buy=groups.filter(v=>v===1).length;
    const sell=groups.filter(v=>v===-1).length;
    let direction="WAIT",reason="Недостаточно независимых подтверждений";
    if(buy>=3&&sell===0&&r<75){direction="UP";reason="Тренд, импульс и структура подтверждают рост";}
    else if(sell>=3&&buy===0&&r>25){direction="DOWN";reason="Тренд, импульс и структура подтверждают снижение";}
    else if((buy>=3&&r>=75)||(sell>=3&&r<=25)){reason="Движение перегрето: фильтр RSI блокирует сигнал";}
    const atrWindow=prices.slice(-15);
    const atr=atrWindow.slice(1).reduce((sum,p,i)=>sum+Math.abs(p-atrWindow[i]),0)/(atrWindow.length-1);
    const strength=direction==="WAIT"?0:Math.max(buy,sell)*25;
    return {direction,buy,sell,votes:Math.max(buy,sell),voteStrength:strength,reason,rsi:r,atr,mean,sd,roc,e9,e21,prices,groups};
  }
  // Signal hysteresis: only publish a direction after 3 consecutive fresh
  // observations agree. This prevents BUY/SELL flicker on individual ticks.
  const stableSignals = new Map();
  function analyzeStable(key, list) {
    const raw = analyze(list);
    const last = list && list[list.length - 1];
    let state = stableSignals.get(key);
    if (!state) state = { lastTick: "", candidate: "WAIT", streak: 0, direction: "WAIT", reason: "Ожидание подтверждения направления" };
    const tickId = last ? String(last.time) + "|" + String(last.price) : "";
    if (tickId && tickId !== state.lastTick) {
      state.lastTick = tickId;
      if (raw.direction === state.candidate) state.streak += 1;
      else { state.candidate = raw.direction; state.streak = 1; }
      if (state.streak >= 3 && state.direction !== state.candidate) {
        state.direction = state.candidate;
        state.reason = raw.reason;
      }
    }
    const fresh = !!last && Date.now() - last.time <= Math.max(15000, intervalMs() * 2);
    if (!fresh) {
      state.direction = "WAIT";
      state.candidate = "WAIT";
      state.streak = 0;
      state.reason = "Ожидание свежих котировок";
    }
    stableSignals.set(key, state);
    const confirmed = state.direction === raw.direction;
    return {
      ...raw,
      direction: state.direction,
      voteStrength: state.direction === "WAIT" ? 0 : (confirmed ? raw.voteStrength : 75),
      reason: state.direction === "WAIT"
        ? (state.reason || "Нужно 3 последовательных подтверждения")
        : (confirmed ? raw.reason : "Сигнал удерживается: проверка смены направления"),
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
  for (const item of journal) journalLastDirection.set(item.key, item.result === "PENDING" ? item.direction : (journalLastDirection.get(item.key) || "WAIT"));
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
    host.innerHTML = '<div class="terminal-metrics"><div>ТОЧНОСТЬ <b>'+accuracy+'</b></div><div>СДЕЛКИ-ТЕСТЫ <b>'+settled.length+'</b></div><div>ПОБЕДЫ / ПОТЕРИ <b>'+wins+' / '+losses+'</b></div><div>НИЧЬИ / ОЖИДАЮТ <b>'+ties+' / '+pending+'</b></div></div>' +
      '<p class="terminal-details">Точность показывается только после 30 завершённых наблюдений. Это проверка сигналов по последующим котировкам, без учёта выплат, спреда и задержки исполнения; результат не равен доходности.</p>' +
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
      journal.push({ key, symbol:tick.symbol, otc:tick.otc, direction, entryPrice:tick.price, entryTime:tick.time, duration:expiryDuration(), result:"PENDING", exitPrice:null, exitTime:null });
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
      recordSignal(result,last);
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
    const list=currentFeed(), a=analyzeStable(currentKey(),list), last=list[list.length-1];
    const result=$("terminalResult");
    if(result){const d=a.direction,cls=d==="UP"?"up":d==="DOWN"?"down":"wait";result.innerHTML='<span class="terminal-result-label">СИГНАЛ · '+safe(selected.symbol)+(selected.otc?' OTC':' FOREX')+'</span><strong class="terminal-'+cls+'">'+(d==="UP"?"▲ BUY":d==="DOWN"?"▼ SELL":"WAIT")+'</strong><small>'+(last?'Цена '+priceFormat(last.price)+' · '+list.length+' тиков':'Нет свежих котировок')+' · '+(d==="WAIT"?'Недостаточно подтверждений':'Сила '+a.voteStrength+'/100')+'</small>';}
    if($("panelLiveState"))$("panelLiveState").textContent=last&&Date.now()-last.time<Math.max(15000,intervalMs()*2)?"LIVE DATA":"ОЖИДАНИЕ ДАННЫХ";
    if($("terminalChartTitle"))$("terminalChartTitle").textContent=selected.symbol+(selected.otc?' · OTC':' · FOREX');
    if($("terminalChartPrice"))$("terminalChartPrice").textContent='Цена: '+(last?priceFormat(last.price):'—');
    if($("terminalSignalDetails"))$("terminalSignalDetails").textContent=a.reason+' · Подтверждения: '+a.buy+' вверх / '+a.sell+' вниз · Наблюдений: '+list.length;
    if($("terminalIndicators"))$("terminalIndicators").innerHTML='<div>EMA 9 / 21 <b>'+(a.e9&&a.e21?a.e9.toFixed(5)+' / '+a.e21.toFixed(5):'—')+'</b></div><div>RSI 14 <b>'+(a.rsi==null?'—':a.rsi.toFixed(1))+'</b></div><div>Импульс <b>'+(a.roc==null?'—':a.roc.toFixed(3)+' bp')+'</b></div><div>ATR <b>'+(a.atr==null?'—':a.atr.toFixed(5))+'</b></div>';
    if($("terminalForecast"))$("terminalForecast").textContent=a.direction==='WAIT'?'Нет подтверждённого направления. Прогноз не строится до появления достаточной истории.':'Технический уклон: '+(a.direction==='UP'?'вверх':'вниз')+'. '+a.reason+'. Оценка не является гарантией движения цены.';
  }
  $("terminalAsset")?.addEventListener("change",e=>{const [symbol,otc]=e.target.value.split("|");selectInstrument(symbol,otc==="true");updateTerminal();});
  $("terminalExpiry")?.addEventListener("change",e=>{if($("feedInterval")){$("feedInterval").value=e.target.value;$("feedInterval").dispatchEvent(new Event("change"));}updateTerminal();});
  $("getSignalBtn")?.addEventListener("click",()=>{updateTerminal();$("terminalResult")?.classList.add("terminal-flash");setTimeout(()=>$("terminalResult")?.classList.remove("terminal-flash"),450);});
  document.querySelectorAll(".terminal-tab").forEach(btn=>btn.addEventListener("click",()=>{document.querySelectorAll(".terminal-tab").forEach(x=>x.classList.toggle("active",x===btn));document.querySelectorAll(".terminal-tab-content").forEach(x=>x.classList.toggle("active",x.dataset.pane===btn.dataset.tab));if(btn.dataset.tab==="chart")renderChart();if(btn.dataset.tab==="calendar")loadTerminalCalendar();if(btn.dataset.tab==="journal")renderJournal();}));
  async function loadTerminalCalendar(){const el=$("terminalCalendar");if(!el||el.dataset.loaded)return;el.textContent="Загружаю календарь…";try{const r=await fetch("https://binodex-ai-trading-server.onrender.com/api/calendar");const d=await r.json();el.dataset.loaded="1";el.innerHTML=(d.events||[]).slice(0,8).map(x=>'<div class="terminal-event"><b>'+safe(x.title)+'</b><small>'+safe(x.currency)+' · '+safe(x.impact)+' · '+safe(x.date||"")+'</small></div>').join("")||"Нет доступных событий календаря.";}catch{el.textContent="Экономический календарь временно недоступен.";}}
  renderAudit();scan();updateLiveStatus();updateTerminal();
  // Re-evaluate freshness even when the upstream feed silently stalls.
  setInterval(()=>{scan();updateLiveStatus();updateTerminal();},5000);
  window.addEventListener("resize",renderChart);
})();

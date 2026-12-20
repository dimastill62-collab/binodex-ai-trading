"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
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
  $("timeframe")?.addEventListener("change",()=>{if($("feedInterval")){$("feedInterval").value=$("timeframe").value;$("feedInterval").dispatchEvent(new Event("change"));}renderChart();scan();});
  $("chartRefreshBtn")?.addEventListener("click",renderChart);
  $("scanBtn")?.addEventListener("click",scan);
  $("feedSymbol")?.addEventListener("change",()=>{selected.symbol=$("feedSymbol").value;selected.otc=!!$("feedOtc").checked;scan();renderChart();});
  $("feedOtc")?.addEventListener("change",()=>{selected.symbol=$("feedSymbol").value;selected.otc=$("feedOtc").checked;scan();renderChart();});
  scan();updateLiveStatus();
  // Re-evaluate freshness even when the upstream feed silently stalls.
  setInterval(()=>{scan();updateLiveStatus();},5000);
  window.addEventListener("resize",renderChart);
})();

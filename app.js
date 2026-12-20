const $=id=>document.getElementById(id);
const assets=[{name:"EUR/USD",type:"FOREX",price:1.08426},{name:"GBP/USD",type:"FOREX",price:1.27184},{name:"USD/JPY",type:"FOREX",price:149.382},{name:"AUD/USD",type:"FOREX",price:.65418},{name:"EUR/JPY",type:"FOREX",price:161.924},{name:"EUR/USD OTC",type:"OTC DEMO",price:1.08391},{name:"GBP/JPY OTC",type:"OTC DEMO",price:190.284},{name:"GOLD OTC",type:"OTC DEMO",price:2034.62}];
const STORAGE_KEY="binodex-demo-v2";
let signals=[],trades=[],balance=1000,running=false,sessionStart=1000,loop=null,selectedAsset=null,installPrompt=null;
const money=n=>"$"+n.toFixed(2);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let x=seed>>>0;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}}
function ema(values,period){const k=2/(period+1);let v=values[0];for(let i=1;i<values.length;i++)v=values[i]*k+v*(1-k);return v}
function rsi(values,period=14){let up=0,down=0;for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)up+=d;else down-=d}if(!down)return 100;return 100-100/(1+up/down)}
function candlesFor(asset,index,tf,forward=0,count=140){const bucket=Math.floor(Date.now()/300000),seed=hash(asset.name+"|"+tf+"|"+bucket+"|"+forward),rand=rng(seed),out=[];let p=asset.price;const bias=(rand()-.49)*.00016;for(let i=0;i<count;i++){const n=(rand()-.5)*.00075+bias;p=Math.max(p*.5,p*(1+n));out.push(p)}return out}
function analyze(asset,index,pricesOverride=null){const tf=$("timeframe").value,prices=pricesOverride||candlesFor(asset,index,tf),last=prices.at(-1),fast=ema(prices.slice(-70),9),slow=ema(prices.slice(-100),21),macd=ema(prices.slice(-60),12)-ema(prices.slice(-60),26),r=rsi(prices),mean=prices.slice(-20).reduce((a,b)=>a+b,0)/20,sd=Math.sqrt(prices.slice(-20).reduce((a,b)=>a+(b-mean)**2,0)/20),roc=(last/prices.at(-6)-1)*10000;
let buy=0,sell=0;const vote=(v)=>{if(v>0)buy++;else if(v<0)sell++};
for(let p=5;p<=14;p++){const e=ema(prices.slice(-p*5),Math.max(3,Math.round(p*1.3)));vote(last>e?1:-1)}
for(let p=8;p<=17;p++){const m=prices.at(-1)/prices.at(-p)-1;vote(m>0?1:-1)}
for(let p=10;p<=19;p++){const e=ema(prices.slice(-p*4),Math.max(4,Math.round(p/2)));vote(last>e?1:-1)}
for(let p=10;p<=19;p++){const avg=prices.slice(-p).reduce((a,b)=>a+b,0)/p;vote(last>avg?1:-1)}
const extra=[fast>slow?1:-1,macd>0?1:-1,r>52?1:r<48?-1:0,last>mean?1:-1,roc>0?1:-1,last>mean+sd?1:last<mean-sd?-1:0,r>60?1:r<40?-1:0, last>ema(prices.slice(-45),5)?1:-1, last>ema(prices.slice(-65),13)?1:-1, last>prices.slice(-50).reduce((a,b)=>a+b,0)/50?1:-1];
extra.forEach(vote);
const total=buy+sell,net=buy-sell,side=net>=0?"BUY":"SELL",votes=Math.max(buy,sell),direction=votes>=40?side:"WAIT";
return {name:asset.name,type:asset.type,price:last,direction,votes,buy,sell,rsi:r,ema:fast>slow?"BULLISH":"BEARISH",macd:macd>0?"BULLISH":"BEARISH",roc,prices};}

function runBacktest(){
 const tf=$("timeframe").value, selected=assets.filter(a=>$("market").value==="all"||($("market").value==="forex"&&a.type==="FOREX")||($("market").value==="otc"&&a.type!=="FOREX"));
 let wins=0,losses=0,signalsTested=0,skipped=0;
 selected.forEach((asset,index)=>{
  const series=candlesFor(asset,index,tf,0,260);
  for(let i=140;i<series.length-1;i+=2){
   const result=analyze(asset,index,series.slice(i-140,i));
   if(result.votes<40||result.direction==="WAIT"){skipped++;continue}
   signalsTested++;
   const actual=series[i]-series[i-1];
   const correct=result.direction==="BUY"?actual>0:actual<0;
   if(correct)wins++;else losses++;
  }
 });
 const rate=signalsTested?(wins/signalsTested*100):0;
 $("backtestResult").innerHTML='<div class="backtest-grid"><div><small>ПРОВЕРЕНО СИГНАЛОВ</small><b>'+signalsTested+'</b></div><div><small>WIN / LOSS</small><b>'+wins+' / '+losses+'</b></div><div><small>УСПЕШНОСТЬ</small><b>'+rate.toFixed(1)+'%</b></div><div><small>ПРОПУЩЕНО</small><b>'+skipped+'</b></div></div><p>Таймфрейм '+tf+' · '+selected.length+' инструментов · порог 40/50 голосов. Только синтетические данные; результат не прогнозирует реальную доходность.</p>';
}
function chartAsset(){return assets.find(a=>a.name===selectedAsset)||assets.find(a=>a.name===signals[0]?.name)||assets[0]}
function renderChart(){
 const canvas=$("candleChart");if(!canvas)return;
 const asset=chartAsset(),tf=$("timeframe").value,prices=candlesFor(asset,0,tf).slice(-72),rand=rng(hash(asset.name+"|"+tf+"|chart-wicks"));
 const bars=[];let previous=prices[0];
 for(let i=0;i<prices.length;i++){const close=prices[i],open=i?previous:close*(1+(rand()-.5)*.00018),wick=Math.max(close*.000035,Math.abs(close-open)*(.35+rand()));bars.push({open,close,high:Math.max(open,close)+wick,low:Math.min(open,close)-wick});previous=close}
 const rect=canvas.getBoundingClientRect(),width=Math.max(320,Math.floor(rect.width)),height=290,dpr=Math.min(window.devicePixelRatio||1,2);
 canvas.width=Math.floor(width*dpr);canvas.height=Math.floor(height*dpr);const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
 const left=12,right=70,top=16,bottom=27,plotW=width-left-right,plotH=height-top-bottom;
 let min=Math.min(...bars.map(b=>b.low)),max=Math.max(...bars.map(b=>b.high));const pad=(max-min)*.1||Math.abs(max)*.0001;min-=pad;max+=pad;
 const y=v=>top+(max-v)/(max-min)*plotH;
 ctx.strokeStyle="#243044";ctx.lineWidth=1;ctx.fillStyle="#8290a6";ctx.font="10px 'DM Mono', monospace";ctx.textAlign="left";
 for(let i=0;i<=4;i++){const yy=top+plotH*i/4,val=max-(max-min)*i/4;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(width-right+4,yy);ctx.stroke();ctx.fillText(val.toFixed(asset.price<10?5:3),width-right+10,yy+3)}
 const step=plotW/bars.length,cw=Math.max(2,Math.min(9,step*.58));
 bars.forEach((b,i)=>{const x=left+step*i+step/2,up=b.close>=b.open,color=up?"#55d6a4":"#ff7f91";ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y(b.high));ctx.lineTo(x,y(b.low));ctx.stroke();const yo=y(Math.max(b.open,b.close)),bodyH=Math.max(1.5,Math.abs(y(b.open)-y(b.close)));ctx.fillRect(x-cw/2,yo,cw,bodyH)});
 ctx.fillStyle="#8290a6";ctx.textAlign="center";ctx.font="9px 'DM Mono', monospace";[0,18,36,54,71].forEach(i=>{const x=left+step*i+step/2;ctx.fillText(String(i+1),x,height-8)});
 const last=bars[bars.length-1].close;$("chartTitle").textContent="График · "+asset.name;$("chartInstrument").textContent=asset.name+" · "+asset.type;$("chartTimeframe").textContent=tf+" · 72 свечи";$("chartPrice").textContent=last.toFixed(asset.price<10?5:3);
}
function scan(){const filter=$("market").value;signals=assets.filter(a=>filter==="all"||(filter==="forex"&&a.type==="FOREX")||(filter==="otc"&&a.type!=="FOREX")).map((asset,index)=>analyze(asset,index)).sort((a,b)=>b.votes-a.votes);renderMarkets();renderChart();renderSentiment();$("agentStatus").textContent="Анализ завершён: "+signals.length+" инструментов · синтетическая демо-история, не котировки BinoDex."}
function renderMarkets(){$("marketList").innerHTML=signals.map(a=>'<div class="market-row '+(selectedAsset===a.name?"selected":"")+'" data-asset="'+a.name+'"><div class="asset">'+a.name+'<small>'+a.type+' · '+$("timeframe").value+' · BUY '+a.buy+'/50 · SELL '+a.sell+'/50 · RSI '+a.rsi.toFixed(1)+'</small></div><div class="price">'+(a.price<10?a.price.toFixed(5):a.price.toFixed(3))+'</div><div class="signal '+a.direction.toLowerCase()+'">'+a.direction+' '+a.votes+'/50</div></div>').join("")}
function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify({balance,sessionStart,trades,settings:{stake:$("stake").value,target:$("target").value,stop:$("stop").value,maxTrades:$("maxTrades").value,autoMarket:$("autoMarket").checked,market:$("market").value,timeframe:$("timeframe").value}}))}catch(e){$("agentStatus").textContent="Не удалось сохранить данные браузера."}}
function stats(){const wins=trades.filter(t=>t.result>0).length,losses=trades.filter(t=>t.result<0).length;$("balance").textContent=money(balance);$("tradeCount").textContent=trades.length;$("winLoss").textContent=wins+" / "+losses;$("pnl").textContent=(balance-sessionStart>=0?"+":"")+money(balance-sessionStart);$("pnl").style.color=balance>=sessionStart?"var(--green)":"var(--red)";$("winRate").textContent=trades.length?(wins/trades.length*100).toFixed(0)+"% · модельная симуляция":"Нет завершённых сделок"}
function renderHistory(){if(!trades.length){$("historyBody").innerHTML='<tr><td colspan="6" class="empty">Сделок пока нет. Запустите демо-автопилот.</td></tr>';return}$("historyBody").innerHTML=trades.slice().reverse().map(t=>'<tr><td>'+t.time+'</td><td><b>'+t.asset+'</b></td><td><span class="signal '+t.side.toLowerCase()+'">'+t.side+'</span></td><td>'+money(t.stake)+'</td><td style="color:'+(t.result>=0?"var(--green)":"var(--red)")+'">'+(t.result>=0?"+":"")+money(t.result)+'</td><td>'+money(t.balance)+'</td></tr>').join("")}
function oneTrade(){if(!running)return;scan();const max=clamp(Number($("maxTrades").value)||5,1,50),stake=clamp(Number($("stake").value)||1,1,100),target=clamp(Number($("target").value)||20,1,500),stop=clamp(Number($("stop").value)||15,1,500),pnl=balance-sessionStart;if(stake>balance){stopAgent("Недостаточно демо-баланса для выбранной суммы сделки.");return}if(trades.length>=max){stopAgent("Достигнут лимит сделок.");return}if(pnl>=target){stopAgent("Достигнута цель прибыли.");return}if(pnl<=-stop){stopAgent("Достигнут лимит убытка.");return}
const candidates=signals.filter(s=>s.direction!=="WAIT"&&s.votes>=40);if(!candidates.length){$("agentStatus").textContent="Нет направления с порогом 40 из 50 голосов. Вход пропущен.";return}
const best=$("autoMarket").checked?candidates[0]:candidates.find(s=>s.name===selectedAsset);if(!best){$("agentStatus").textContent=selectedAsset?"Выбранный инструмент не прошёл порог 40/50. Вход пропущен.":"Отключён автовыбор: выберите инструмент в сканере. Вход пропущен.";return}const asset=assets.find(a=>a.name===best.name),forward=candlesFor(asset,0,$("timeframe").value,trades.length+1),move=forward.at(-1)/forward.at(-4)-1,correct=(best.direction==="BUY"?move>0:move<0),payout=.78,result=correct?stake*payout:-stake;balance+=result;trades.push({time:new Date().toLocaleTimeString("ru-RU"),asset:best.name,side:best.direction,stake,result,balance,model:true});save();stats();renderHistory();$("agentStatus").textContent="DEMO SIMULATION · "+best.name+" · "+best.direction+" · "+(correct?"положительный":"отрицательный")+" модельный исход "+money(Math.abs(result))+". Это не результат брокерской сделки.";if(balance-sessionStart>=target)stopAgent("Достигнута цель прибыли.");else if(balance-sessionStart<=-stop)stopAgent("Достигнут лимит убытка.");else if(trades.length>=max)stopAgent("Достигнут лимит сделок.")}
function startAgent(){if(running)return;const stake=Number($("stake").value),target=Number($("target").value),stop=Number($("stop").value);if(!Number.isFinite(stake)||stake<1||stake>100||!Number.isFinite(target)||target<1||!Number.isFinite(stop)||stop<1){$("agentStatus").textContent="Проверьте параметры: сумма 1–100 $, цель и лимит убытка должны быть больше нуля.";return}scan();running=true;$("startBtn").disabled=true;$("stopBtn").disabled=false;$("agentStatus").textContent="Автопилот работает в локальной симуляции. Реальные ордера не отправляются.";oneTrade();if(running)loop=setInterval(oneTrade,5000)}
function stopAgent(msg="Автопилот остановлен пользователем."){running=false;clearInterval(loop);loop=null;$("startBtn").disabled=false;$("stopBtn").disabled=true;$("agentStatus").textContent=msg;save()}
$("marketList").addEventListener("click",e=>{const row=e.target.closest("[data-asset]");if(!row)return;selectedAsset=row.dataset.asset;renderMarkets();renderChart();$("agentStatus").textContent="Выбран инструмент "+selectedAsset+". При отключённом автовыборе агент будет проверять только его."});$("scanBtn").addEventListener("click",scan);$("backtestBtn").addEventListener("click",runBacktest);$("timeframe").addEventListener("change",scan);$("startBtn").addEventListener("click",startAgent);$("stopBtn").addEventListener("click",()=>stopAgent());$("resetBtn").addEventListener("click",()=>{stopAgent("Демо-сессия сброшена.");balance=1000;sessionStart=1000;trades=[];save();stats();renderHistory();scan()});
try{const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");if(saved&&Number.isFinite(saved.balance)&&Array.isArray(saved.trades)){balance=saved.balance;sessionStart=Number(saved.sessionStart)||1000;trades=saved.trades;if(saved.settings){for(const [key,id] of [["stake","stake"],["target","target"],["stop","stop"],["maxTrades","maxTrades"],["market","market"],["timeframe","timeframe"]])if(saved.settings[key]!=null)$(id).value=saved.settings[key];if(saved.settings.autoMarket!=null)$("autoMarket").checked=!!saved.settings.autoMarket}}}catch(e){}
scan();stats();renderHistory();window.addEventListener("resize",renderChart);
["stake","target","stop","maxTrades","autoMarket","market","timeframe"].forEach(id=>$(id).addEventListener("change",save));
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").hidden=false});
$("installBtn").addEventListener("click",async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installBtn").hidden=true});
window.addEventListener("appinstalled",()=>{$("installBtn").hidden=true;$("agentStatus").textContent="BinoDex установлен как приложение."});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

function renderSentiment(){
 const list=signals||[];
 const buy=list.filter(x=>x.direction==="BUY").length,sell=list.filter(x=>x.direction==="SELL").length,wait=list.length-buy-sell,total=Math.max(1,list.length);
 const mood=buy>sell?"BULLISH":sell>buy?"BEARISH":"NEUTRAL";
 const strength=Math.round(Math.max(buy,sell)/total*100);
 const el=$("sentimentOverview");
 if(el)el.innerHTML='<div class="sentiment-tile"><b>'+mood+'</b><small>Общее направление · демо-оценка</small></div><div class="sentiment-tile"><b>'+strength+'%</b><small>Доля активов с доминирующим направлением</small></div><div class="sentiment-tile"><b>'+wait+' / '+list.length+'</b><small>Активов без направленного сигнала</small></div>';
 const rows=$("sentimentList");
 if(rows)rows.innerHTML=list.map(x=>'<div class="market-row"><div class="asset">'+x.name+'<small>'+x.type+' · RSI '+x.rsi.toFixed(1)+' · EMA '+x.ema+'</small></div><div class="price">'+(x.roc>=0?"+":"")+x.roc.toFixed(2)+' bp</div><div class="signal '+x.direction.toLowerCase()+'">'+x.direction+'</div></div>').join("");
}
const viewTitles={home:"Главная",chart:"График",terminal:"Торговый терминал",sentiment:"Рыночные настроения",strategies:"Стратегии",news:"Новости",calendar:"Календарь",settings:"Настройки"};
function showView(name){
 if(!viewTitles[name])return;
 document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+name));
 document.querySelectorAll("#mainNav [data-view]").forEach(a=>a.classList.toggle("active",a.dataset.view===name));
 $("pageTitle").textContent=viewTitles[name];
 if(name==="chart")requestAnimationFrame(renderChart);
 if(name==="sentiment")renderSentiment();
 history.replaceState(null,"","#"+name);
}
document.querySelectorAll("#mainNav [data-view]").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();showView(a.dataset.view)}));
const brandLink=document.querySelector(".brand");if(brandLink)brandLink.addEventListener("click",e=>{e.preventDefault();showView("home")});
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.go)));
$("chartRefreshBtn").addEventListener("click",()=>{scan();renderChart()});
$("market").addEventListener("change",()=>{selectedAsset=null;scan()});

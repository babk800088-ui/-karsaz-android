from pathlib import Path
p=Path('app/src/main/assets/index.html')
s=p.read_text(encoding='utf-8')
assert 'نسخه ۲.۰' in s and 'function balanceFor(name)' in s
assert '<button class="tab" data-tab="accounts">حساب مشتریان</button>' in s
s=s.replace('<button class="tab" data-tab="accounts">حساب مشتریان</button>', '<button class="tab" data-tab="accounts">حساب مشتریان</button><button class="tab" data-tab="profitReports">گزارش فروش و سود</button>')
anchor='<section id="guide" class="section">'
assert anchor in s
ui='''<section id="profitReports" class="section"><div class="grid">
<div class="card"><h3>گزارش فروش و سود</h3>
<div class="field"><label for="profitPeriod">بازه گزارش</label><select id="profitPeriod"><option value="all">کل دوره</option><option value="day">امروز</option><option value="month">ماه جاری</option></select></div>
<div class="metric"><span>مجموع فروش</span><b id="reportSalesTotal">۰</b></div>
<div class="metric"><span>فروش نقدی</span><b id="reportCashTotal">۰</b></div>
<div class="metric"><span>فروش نسیه</span><b id="reportCreditTotal">۰</b></div>
<div class="metric"><span>تعداد فاکتور</span><b id="reportSaleCount">۰</b></div>
<div class="metric"><span>سود ناخالص</span><b id="reportProfitTotal">—</b></div>
<div class="metric"><span>هزینه‌های ثبت‌شده</span><b id="reportExpenseTotal">۰</b></div>
<div class="metric"><span>سود پس از هزینه‌ها</span><b id="reportNetProfit">—</b></div>
<p class="note" id="profitDataNote">سود فقط بر اساس بهای تمام‌شدهٔ ثبت‌شده محاسبه می‌شود.</p>
<button class="btn primary" id="exportSalesReport">خروجی CSV گزارش</button>
</div>
<div class="card"><h3>سود به تفکیک کالا</h3><div id="productProfitList" class="list"><div class="empty">هنوز داده‌ای برای گزارش وجود ندارد.</div></div></div>
<div class="card"><h3>فهرست بدهکاران</h3><div id="debtorReportList" class="list"><div class="empty">مشتری بدهکار ثبت نشده است.</div></div></div>
</div></section>
'''
s=s.replace(anchor,ui+anchor)
assert "if(t==='accounts')renderAccounts()}" in s
s=s.replace("if(t==='accounts')renderAccounts()}","if(t==='accounts')renderAccounts();if(t==='profitReports')renderProfitReports()}")
marker="calculate();if('serviceWorker'in navigator"
assert marker in s
logic=r'''
// Karsaz 3.0 reports: totals, debtors, product profit and CSV export.
function saleDateKey(x){return String(x.date||x.saleDate||'').slice(0,10)}
function reportSales(){const mode=$('profitPeriod').value,now=today(),month=now.slice(0,7);return getSales().filter(x=>{const d=saleDateKey(x);return mode==='all'||(mode==='day'&&d===now)||(mode==='month'&&d.slice(0,7)===month)})}
function saleRevenue(x){return Number(x.revenue??x.total??x.amount??0)||0}
function saleProfit(x){for(const k of ['profit','grossProfit','netProfit','profitAmount'])if(Number.isFinite(Number(x[k]))&&x[k]!=='' )return Number(x[k]);for(const k of ['cost','totalCost','costAmount'])if(Number.isFinite(Number(x[k]))&&x[k]!=='' )return saleRevenue(x)-Number(x[k]);if(Array.isArray(x.items)){let cost=0,ok=x.items.length>0;for(const it of x.items){const q=Number(it.quantity??it.qty??1),c=Number(it.unitCost??it.costPrice??it.cost);if(!Number.isFinite(c)||c<0){ok=false;break}cost+=q*c}if(ok)return saleRevenue(x)-cost}return null}
function renderProfitReports(){const sales=reportSales(),period=$('profitPeriod').value,now=today(),month=now.slice(0,7),expenses=getExpenses().filter(x=>{const d=String(x.date||'').slice(0,10);return period==='all'||(period==='day'&&d===now)||(period==='month'&&d.slice(0,7)===month)}),expenseTotal=expenses.reduce((n,x)=>n+Number(x.amount||0),0),cash=sales.filter(x=>x.paymentType!=='credit').reduce((n,x)=>n+saleRevenue(x),0),credit=sales.filter(x=>x.paymentType==='credit').reduce((n,x)=>n+saleRevenue(x),0),total=cash+credit;const profits=sales.map(saleProfit),known=profits.filter(x=>x!==null);$('reportSalesTotal').textContent=fmt(total);$('reportCashTotal').textContent=fmt(cash);$('reportCreditTotal').textContent=fmt(credit);$('reportSaleCount').textContent=fmt(sales.length);$('reportProfitTotal').textContent=known.length===sales.length&&sales.length?fmt(known.reduce((a,b)=>a+b,0)):'—';$('reportExpenseTotal').textContent=fmt(expenseTotal);$('reportNetProfit').textContent=known.length===sales.length&&sales.length?fmt(known.reduce((a,b)=>a+b,0)-expenseTotal):'—';$('profitDataNote').textContent=known.length===sales.length&&sales.length?'سود بر اساس بهای تمام‌شدهٔ ثبت‌شده محاسبه شده است.':(sales.length?'برای بعضی یا همه فروش‌ها بهای تمام‌شده ثبت نشده؛ سود کل نمایش داده نمی‌شود.':'برای این بازه فروشی ثبت نشده است.');const groups=new Map();sales.forEach((x,i)=>{const key=String(x.productName||x.name||x.product||'کالای ثبت‌شده');if(!groups.has(key))groups.set(key,{profit:0,known:0,count:0});const g=groups.get(key),p=profits[i];g.count++;if(p!==null){g.profit+=p;g.known++}});const root=$('productProfitList');root.replaceChildren();if(!groups.size){const e=document.createElement('div');e.className='empty';e.textContent='فروشی برای گزارش وجود ندارد.';root.append(e)}groups.forEach((g,n)=>{const d=document.createElement('div');d.className='item';const b=document.createElement('b'),sm=document.createElement('small');b.textContent=n;sm.textContent=g.known===g.count?'سود ثبت‌شده: '+fmt(g.profit)+' · '+fmt(g.count)+' فروش':'سود قابل محاسبه نیست · '+fmt(g.count)+' فروش';d.append(b,sm);root.append(d)});const debt=$('debtorReportList');debt.replaceChildren();let count=0;customerNames().forEach(n=>{const b=balanceFor(n);if(b.receivable>0){count++;const d=document.createElement('div');d.className='item';const a=document.createElement('b'),sm=document.createElement('small');a.textContent=n;sm.textContent='مانده بدهی: '+fmt(b.receivable);d.append(a,sm);debt.append(d)}});if(!count){const e=document.createElement('div');e.className='empty';e.textContent='مشتری بدهکار ثبت نشده است.';debt.append(e)}}
$('profitPeriod').onchange=renderProfitReports;
$('exportSalesReport').onclick=()=>{const rows=[['تاریخ','شرح کالا','نوع پرداخت','مبلغ فروش','سود ثبت‌شده']];reportSales().forEach(x=>{const p=saleProfit(x);rows.push([saleDateKey(x),x.productName||x.name||x.product||'',x.paymentType==='credit'?'نسیه':'نقدی',saleRevenue(x),p===null?'':p])});const csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');downloadFile('karsaz-sales-report.csv','text/csv;charset=utf-8',csv)};
'''
s=s.replace(marker,logic+'\n'+marker)
s=s.replace('<span class="pill">نسخه ۲.۰</span>','<span class="pill">نسخه ۳.۰</span>')
assert 'profitReports' in s and 'reportProfitTotal' in s and 'exportSalesReport' in s
p.write_text(s,encoding='utf-8')

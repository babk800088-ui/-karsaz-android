from pathlib import Path
p=Path('app/src/main/assets/index.html')
s=p.read_text(encoding='utf-8')
if 'data-tab="accounts"' not in s:
    s=s.replace('<button class="tab" data-tab="ops">فروش، موجودی و هزینه‌ها</button>', '<button class="tab" data-tab="ops">فروش، موجودی و هزینه‌ها</button><button class="tab" data-tab="accounts">حساب مشتریان</button>')
    anchor='<section id="guide" class="section">'
    ui='''<section id="accounts" class="section"><div class="grid"><div class="card"><h3>ثبت طلب یا بدهی مشتری</h3><div class="field"><label for="accountName">نام مشتری</label><input id="accountName" maxlength="70" placeholder="نام مشتری"></div><div class="field"><label for="accountPhone">شماره تماس (اختیاری)</label><input id="accountPhone" inputmode="tel" maxlength="20" placeholder="شماره تماس"></div><div class="row2"><div class="field"><label for="accountType">نوع حساب</label><select id="accountType"><option value="receivable">مشتری به ما بدهکار است</option><option value="payable">ما به مشتری بدهکاریم</option></select></div><div class="field"><label for="accountAmount">مبلغ</label><input id="accountAmount" type="number" min="1" step="1" value="0"></div></div><div class="field"><label for="accountDate">تاریخ</label><input id="accountDate" type="date"></div><div class="field"><label for="accountNote">شرح (اختیاری)</label><input id="accountNote" maxlength="100" placeholder="مثلاً تسویه سفارش"></div><button class="btn primary" id="addAccount">ثبت در حساب مشتری</button></div><div class="card"><h3>خلاصه حساب‌ها</h3><div class="metric"><span>جمع طلب از مشتریان</span><b id="receivableTotal">۰</b></div><div class="metric"><span>جمع بدهی به مشتریان</span><b id="payableTotal">۰</b></div><div class="metric"><span>مانده خالص</span><b id="accountBalance">۰</b></div><p class="note">ثبت‌ها جدا از فروش هستند؛ هنگام دریافت یا پرداخت، یک ثبت تسویه با مبلغ مربوط ایجاد کن.</p></div><div class="card"><h3>گردش حساب مشتریان</h3><div id="accountsList" class="list"><div class="empty">هنوز گردش حسابی ثبت نشده است.</div></div></div></div></section>
'''
    s=s.replace(anchor,ui+anchor)
if 'id="lowStockList"' not in s:
    s=s.replace('<div class="card"><h3>ثبت فروش</h3>', '<div class="card"><h3>هشدار موجودی کم (۲ عدد یا کمتر)</h3><div id="lowStockList" class="list"><div class="empty">موجودی کم ثبت نشده است.</div></div></div><div class="card"><h3>ثبت فروش</h3>')
s=s.replace("version:2,products:getSaved(),sales:getSales(),expenses:getExpenses()", "version:3,products:getSaved(),sales:getSales(),expenses:getExpenses(),accounts:getAccounts()")
s=s.replace("if(Array.isArray(data.expenses))setExpenses(getExpenses().concat(data.expenses));renderSaved();", "if(Array.isArray(data.expenses))setExpenses(getExpenses().concat(data.expenses));if(Array.isArray(data.accounts))setAccounts(getAccounts().concat(data.accounts));renderSaved();")
needle="const today=()=>{const d=new Date();"
if 'const getAccounts=()=>readArray' not in s:
    s=s.replace(needle,"const getAccounts=()=>readArray('karsaz_accounts'),setAccounts=a=>localStorage.setItem('karsaz_accounts',JSON.stringify(a));\n"+needle)
needle='function renderOps(){'
if 'function renderAccounts(){' not in s:
    account_js='''function renderAccounts(){const a=getAccounts(),recv=a.filter(x=>x.type==='receivable').reduce((n,x)=>n+Number(x.amount||0),0),pay=a.filter(x=>x.type==='payable').reduce((n,x)=>n+Number(x.amount||0),0);$('receivableTotal').textContent=fmt(recv);$('payableTotal').textContent=fmt(pay);$('accountBalance').textContent=fmt(recv-pay);const root=$('accountsList');root.replaceChildren();if(!a.length){const e=document.createElement('div');e.className='empty';e.textContent='هنوز گردش حسابی ثبت نشده است.';root.append(e);return}a.slice().reverse().forEach(x=>{const d=document.createElement('div');d.className='item';const info=document.createElement('div'),b=document.createElement('b'),sm=document.createElement('small'),del=document.createElement('button');b.textContent=(x.name||'مشتری')+' · '+(x.type==='receivable'?'طلب ما':'بدهی ما');sm.textContent=(x.date||'')+' · '+fmt(x.amount)+' '+(x.note?'· '+x.note:'')+(x.phone?' · '+x.phone:'');info.append(b,sm);del.className='btn danger';del.textContent='حذف';del.onclick=()=>{if(confirm('این ثبت حساب حذف شود؟')){setAccounts(getAccounts().filter(y=>y.id!==x.id));renderAccounts()}};d.append(info,del);root.append(d)})}
$('accountDate').value=today();$('addAccount').onclick=()=>{const name=$('accountName').value.trim(),amount=Number($('accountAmount').value);if(!name||!Number.isFinite(amount)||amount<=0){toast('نام مشتری و مبلغ معتبر را وارد کن');return}setAccounts(getAccounts().concat({id:Date.now(),name,phone:$('accountPhone').value.trim(),type:$('accountType').value,amount,date:$('accountDate').value||today(),note:$('accountNote').value.trim()}));$('accountAmount').value='0';$('accountNote').value='';renderAccounts();toast('حساب مشتری ثبت شد')};
'''
    s=s.replace(needle,account_js+needle)
s=s.replace("if(t==='ops')renderOps()}","if(t==='ops')renderOps();if(t==='accounts')renderAccounts()}")
needle="const products=getSaved(),sel=$('saleProduct'),keep=sel.value;sel.replaceChildren();"
repl="const products=getSaved(),sel=$('saleProduct'),keep=sel.value;sel.replaceChildren();const low=$('lowStockList');if(low){low.replaceChildren();const scarce=products.filter(p=>Number(p.stock||0)<=2);if(!scarce.length){const e=document.createElement('div');e.className='empty';e.textContent='موجودی کم ثبت نشده است.';low.append(e)}else scarce.forEach(p=>{const e=document.createElement('div');e.className='item';const t=document.createElement('b');t.textContent=(p.name||'محصول')+' · فقط '+fmt(Number(p.stock||0))+' عدد';e.append(t);low.append(e)})}"
s=s.replace(needle,repl)
s=s.replace('<span class="pill">نسخه ۱.۲</span>','<span class="pill">نسخه ۱.۶</span>')
s=s.replace('<span class="pill">نسخه ۱.۵</span>','<span class="pill">نسخه ۱.۶</span>')
p.write_text(s,encoding='utf-8')

# Keep every navigation tab visible on narrow Android screens.
mobile_nav = '@media(max-width:720px){.tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible}.tab{white-space:normal;min-height:44px}}'
if mobile_nav not in s:
    assert '</style>' in s, 'style closing tag not found'
    s=s.replace('</style>', mobile_nav + chr(10) + '</style>')
assert 'grid-template-columns:repeat(2,minmax(0,1fr))' in s
assert '<span class="pill">نسخه ۱.۶</span>' in s
p.write_text(s,encoding='utf-8')

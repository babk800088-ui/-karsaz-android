# راه‌اندازی سامانه فعال‌سازی کارساز

این شاخه زیرساخت اولیه مجوزدهی را آماده می‌کند. تا زمان استقرار Worker و تنظیم نشانی آن در GitHub Actions، APK این شاخه برای عرضه آماده نیست و صفحه فعال‌سازی را نشان می‌دهد. شاخه اصلی و نسخه ۳ دست‌نخورده می‌مانند.

## امکانات
- کد آزمایشی ۷ روزه یک‌بارمصرف؛ هر کد به اولین دستگاه متصل می‌شود و روی دستگاه دیگر قابل استفاده نیست.
- نصب مجدد روی همان دستگاه، کد آزمایشی مصرف‌شده را قابل استفاده مجدد نمی‌کند؛ سابقه مصرف در سرور نگهداری می‌شود.
- فعال‌سازی با کلید اختصاصی و محدودیت پیش‌فرض یک دستگاه برای هر مجوز.
- ساخت کلید با مدت اعتبار و تعداد دستگاه مشخص.
- لغو مجوز از سمت مدیر.
- بررسی اعتبار هنگام شروع برنامه؛ در این نسخه اینترنت لازم است.

## استقرار با Cloudflare Workers و D1
1. در Cloudflare یک D1 Database با نام karsaz-licenses بساز.
2. شناسه دیتابیس را در security/worker/wrangler.toml جایگزین REPLACE_WITH_D1_DATABASE_ID کن.
3. در پوشه security/worker این فرمان‌ها را اجرا کن:
   - npx wrangler d1 execute karsaz-licenses --remote --file=schema.sql
   - npx wrangler secret put ADMIN_SECRET
   - npx wrangler deploy
4. نشانی Worker را بردار؛ معمولاً به شکل https://karsaz-license-api.ACCOUNT.workers.dev است.
5. در GitHub repository secrets، مقدار KARSAZ_LICENSE_API_URL را برابر نشانی Worker و بدون اسلش انتهایی ثبت کن.
6. ADMIN_SECRET را محرمانه نگه دار؛ آن را داخل اپ یا فایل عمومی قرار نده.

## ساخت کد آزمایشی
برای هر متقاضی یک کد آزمایشی جدا بساز:
curl -X POST "https://YOUR-WORKER.workers.dev/admin/trials" -H "Authorization: Bearer YOUR_ADMIN_SECRET" -H "Content-Type: application/json" -d '{}'

کد برگشتی فقط یک بار و روی اولین دستگاه پذیرفته می‌شود. اگر فایل APK برای چند نفر فرستاده شود، هر نفر برای شروع آزمایش به کد جداگانه نیاز دارد.

## ساخت کلید خرید
این نمونه یک مجوز یک‌دستگاهی با اعتبار ۳۶۵ روز می‌سازد:
curl -X POST "https://YOUR-WORKER.workers.dev/admin/licenses" -H "Authorization: Bearer YOUR_ADMIN_SECRET" -H "Content-Type: application/json" -d '{"maxDevices":1,"days":365}'

برای مجوز دائمی، days را حذف کن. برای لغو مجوز از مسیر POST /admin/licenses/ID/revoke استفاده کن. کلید فقط در پاسخ اولیه نشان داده می‌شود؛ آن را امن نگه دار.

## محدودیت‌های فعلی
- این کنترل مجوز سمت سرور است، اما ضدکپی یا ضد مهندسی معکوس صددرصدی نیست.
- در این نسخه برای بررسی مجوز در هر بار شروع برنامه اینترنت لازم است؛ حالت آفلاین هنوز پیاده‌سازی نشده.
- Android ID شناسه دستگاه است، نه اثبات هویت صاحب دستگاه؛ روی دستگاه روت‌شده یا APK دستکاری‌شده امکان دورزدن وجود دارد.
- محدودسازی نرخ درخواست و پنل مدیریتی گرافیکی هنوز اضافه نشده‌اند.
- پیش از نصب روی گوشی دارای اطلاعات واقعی، از اطلاعات کارساز پشتیبان بگیر.

## استقرار ساده‌تر از داخل GitHub (بدون اجرای فرمان روی گوشی)
در تنظیمات مخزن GitHub به Settings > Secrets and variables > Actions برو و این سه Repository secret را بساز:
- `CLOUDFLARE_API_TOKEN`: توکن API کلادفلر با دسترسی‌های Workers Scripts: Edit و D1: Edit برای همان حساب.
- `CLOUDFLARE_ACCOUNT_ID`: شناسه حساب Cloudflare.
- `ADMIN_SECRET`: یک رمز مدیریتی طولانی و تصادفی که فقط نزد مدیر بماند.

سپس از تب Actions، گردش‌کار **Deploy Karsaz License Server** را انتخاب و Run workflow را بزن. این گردش‌کار دیتابیس D1 را می‌سازد یا دیتابیس موجود را دوباره استفاده می‌کند، جدول‌ها را اعمال می‌کند و Worker را منتشر می‌کند. پس از موفقیت، نشانی Worker در خروجی مرحله Deploy نمایش داده می‌شود. آن نشانی را به‌عنوان Repository secret با نام `KARSAZ_LICENSE_API_URL` ثبت کن؛ سپس گردش‌کار **Build Karsaz APK** را از Actions اجرا کن تا APK به نشانی واقعی سرور متصل شود.

توکن Cloudflare و ADMIN_SECRET را در چت، کد برنامه یا فایل عمومی قرار نده. اگر حساب Cloudflare هنوز workers.dev را فعال نکرده باشد، ابتدا باید آن را در داشبورد Cloudflare فعال کنی.

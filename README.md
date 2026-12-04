# VoicePluss

VoicePluss فایل صوتی را به متن و زیرنویس تبدیل می‌کند. برنامهٔ عملیاتی در
[voice.mypluss.ir](https://voice.mypluss.ir) در دسترس است. کد در مخزن
[MFarkhondei/voicepluss](https://github.com/MFarkhondei/voicepluss) و شاخهٔ `main` نگهداری می‌شود.
پروژه به Lovable متصل است؛ تاریخچهٔ منتشرشده را بازنویسی نکنید.

## فناوری‌ها و معماری

| بخش | فناوری و نقش |
| --- | --- |
| رابط کاربری | React، TypeScript و Tailwind CSS؛ آماده‌سازی و قطعه‌بندی صوت در مرورگر |
| برنامه و API | TanStack Start و Vite؛ بیلد تولید با Nitro برای Node.js |
| کتابخانهٔ کاربر | IndexedDB در مرورگر؛ برای استقرار اصلی پایگاه دادهٔ جداگانه لازم نیست |
| تبدیل صوت | Groq با Whisper یا Google با `SpeechRecognition.recognize_google` |
| میزبانی | Ubuntu، Node.js 22، مدیریت سرویس با systemd و HTTPS با Caddy |

مدل از زیر فیلد «زبان خروجی» انتخاب می‌شود. Google به کلید Gemini نیاز ندارد و صوت
را در قطعه‌های ۳۰ثانیه‌ای پردازش می‌کند. زمان زیرنویس این گزینه مربوط به هر قطعه است.
صوت به سرویس انتخاب‌شده ارسال می‌شود. سرویس جانبی Express برای آپلود قطعه‌ای،
در [راهنمای آپلود](docs/upload.md) توضیح داده شده و بخشی از سرویس اصلی تولید نیست.

## اجرای محلی

```sh
git clone https://github.com/MFarkhondei/voicepluss.git
cd voicepluss
npm ci
npm run dev
```

اگر `npm ci` خطای ناهماهنگی فایل قفل داد، ابتدا
`npm install --package-lock-only --ignore-scripts` را اجرا و تغییر فایل قفل را بررسی کنید.

## محیط تولید

| مورد | مقدار |
| --- | --- |
| دامنه و رکورد A | `voice.mypluss.ir` → `94.184.28.219` |
| پوشهٔ اختصاصی برنامه | `/srv/voicepluss/app` |
| سرویس و کاربر اجرا | `voicepluss.service`، کاربر `voicepluss` |
| مقصد داخلی Caddy | `127.0.0.1:4317` |
| تنظیمات دامنه | `/etc/caddy/voicepluss.caddy`، واردشده در `/etc/caddy/Caddyfile` |
| تنظیمات محیطی سرویس | `/etc/voicepluss.env`، با دسترسی `0600` |
| نقطهٔ شروع | `/usr/bin/node /srv/voicepluss/app/.output/server/index.mjs` |

Caddy بین چند سامانه مشترک است. انتشار عادی برنامه نیازی به تغییر یا reload
کردن Caddy ندارد. اگر تعریف دامنه تغییر کرد، ابتدا
`caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` را اجرا کنید
و فقط بعد از موفقیت، `systemctl reload caddy` را بزنید.

| متغیر | کاربرد |
| --- | --- |
| `GROQ_API_KEY` | تبدیل صوت با Groq و قابلیت‌های وابسته به آن |
| `VOICEPLUSS_GOOGLE_PYTHON` | مسیر مطلق مفسر محیط مجازی Python برای Google |

برای Google یک محیط مجازی در پوشهٔ اختصاصی VoicePluss بسازید و
`SpeechRecognition==3.17.0` را در آن نصب کنید. اگر تبدیل به FLAC روی معماری
سرور در دسترس نبود، ابزار `flac` را نیز فراهم کنید. سپس مسیر مطلق
`bin/python` آن محیط را در `VOICEPLUSS_GOOGLE_PYTHON` قرار دهید.
کلیدها را فقط روی سرور نگه دارید و بعد از تغییر فایل محیطی سرویس را ری‌استارت کنید.

## ترجمهٔ متن بدون کلید

دکمهٔ ترجمه، مانند Moviepluss، متن انتخابی را از مرورگر به سرویس MyMemory
می‌فرستد و از انگلیسی به فارسی ترجمه می‌کند. به کلید API یا نصب سرویس روی
سرور نیاز ندارد. سهمیهٔ رایگان و محدودیت ۵۰۰ بایت برای هر متن اعمال می‌شود.

## انتشار و بازگشت

گردش‌کار `Deploy VoicePluss` با هر push به `main` اجرا می‌شود و در تب
Actions به‌صورت دستی هم قابل اجراست. برای فعال‌سازی، در محیط
`production` تنظیمات GitHub این secrets را وارد کنید:

| Secret | مقدار |
| --- | --- |
| `VOICEPLUSS_SSH_HOST` | نشانی SSH سرور |
| `VOICEPLUSS_SSH_USER` | حساب انتشار روی سرور |
| `VOICEPLUSS_SSH_KEY` | کلید خصوصی جداگانه برای اتصال Actions به سرور؛ کلید عمومی متناظر در `authorized_keys` حساب انتشار |
| `VOICEPLUSS_SSH_KNOWN_HOSTS` | خط `known_hosts` با کلید میزبان تأییدشدهٔ سرور |

حساب انتشار باید در ورود غیرتعاملی به Node.js و npm دسترسی داشته باشد،
بتواند در `/srv/voicepluss/app` بنویسد و با `sudo -n systemctl restart voicepluss.service`
سرویس را بدون رمز راه‌اندازی مجدد کند. کلید فقط‌خواندنی GitHub
با نام `~/.ssh/voicepluss_deploy_ed25519` و ورودی تأییدشدهٔ GitHub در
`known_hosts` همان حساب باقی می‌مانند. این کلید برای دریافت مخزن است و با
کلید اتصال Actions به سرور فرق دارد.

برای انتشار دستی:

1. با SSH یا Bitvise به سرور وصل شوید و هویت میزبان را با اثرانگشت تأییدشده بررسی کنید.
2. کامیت موردنظر از `origin/main` را در یک پوشهٔ موقتِ جدا زیر
   `/srv/voicepluss` دریافت کنید. قبل از تغییر پوشهٔ فعال، وضعیت Git آن را بررسی کنید.
3. در پوشهٔ آماده‌سازی و با کاربر `voicepluss` بیلد بگیرید:

   ```sh
   npm ci --include=dev
   NITRO_PRESET=node_server npm run build
   test -s .output/server/index.mjs
   ```

4. از `/srv/voicepluss/app/.output` نسخهٔ بازگشت نگه دارید، خروجی جدید را در همان
   مسیر قرار دهید و `systemctl restart voicepluss.service` را اجرا کنید.
5. وضعیت سرویس، صفحهٔ عمومی و یک فایل گفتاری کوتاه را بررسی کنید:

   ```sh
   systemctl is-active voicepluss.service
   curl -fsS -o /dev/null -w 'HTTPS %{http_code}\n' https://voice.mypluss.ir/
   curl -sS https://voice.mypluss.ir/api/health
   journalctl -u voicepluss.service -n 50 --no-pager
   ```

`/api/health` وضعیت Groq را بررسی می‌کند؛ برای Google از خود گزینهٔ Google در
رابط استفاده کنید. اگر نسخهٔ جدید بالا نیامد، خروجی قبلی را برگردانید و فقط
سرویس `voicepluss` را دوباره راه‌اندازی کنید.

## نتیجهٔ بررسی اتصال Groq

در آزمایش ۳ دسامبر ۲۰۲۶، سرور VoicePluss برای تبدیل صوت و دریافت فهرست
مدل‌های Groq (`/openai/v1/models`) پاسخ `403 Forbidden` گرفت.

| مسیر | نتیجه |
| --- | --- |
| اتصال مستقیم از سرور | تبدیل صوت و فهرست مدل‌ها هر دو `403` |
| Cloudflare Worker با نام `voicepluss-groq` | درخواست بدون توکن `401`؛ تست مجاز بدون فایل در `/diagnostics/groq` پاسخ `200` با بدنهٔ `{"upstreamStatus":403}` |
| Cloud Run | کد و [راهنمای استقرار](deploy/cloud-run-groq/README.md) آماده است؛ منتشر و آزمایش نشده است. |
| Vercel | نمونهٔ اولیه برای تست فایل کوتاه آماده شد؛ منتشر و آزمایش نشده است. |

تفاوت دو کد در تست Worker مهم است: `200` پاسخ خود مسیر تشخیصی است؛
`403` پاسخ Groq است. بنابراین Worker به Groq می‌رسد، اما Groq درخواست
بدون فایل را هم رد می‌کند. پاسخ موجود مشخص نمی‌کند محدودیت مربوط به IP،
منطقه، حساب یا پروژه است. برای پیگیری با پشتیبانی Groq، زمان درخواست،
مسیر API و شناسهٔ درخواست (در صورت وجود) را بفرستید؛ کلید یا توکن را نفرستید.

هیچ‌یک از واسط‌ها به VoicePluss در محیط تولید متصل نشده‌اند. در کد آزمایشی،
`GROQ_RELAY_URL` و `GROQ_RELAY_TOKEN` فقط مسیر تبدیل صوت Groq و
`/api/health` را تغییر می‌دهند. قبل از فعال‌سازی، تبدیل یک فایل گفتاری کوتاه
را از طریق واسط تأیید کنید. در همین حال، گزینهٔ مستقل **Google Speech Recognition**
بدون کلید Gemini در محیط تولید در دسترس است.

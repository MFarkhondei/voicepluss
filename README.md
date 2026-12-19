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

## فضای پردازش و پاک‌سازی

در اجرای تولید با Node، مسیر پیش‌فرض صف و صوت `.voicepluss-data` در پوشهٔ کاری سرویس است. با `VOICEPLUSS_QUEUE_DIR` می‌توان مسیر را تغییر داد. پوشهٔ ورودی و صف باید روی یک فایل‌سیستم باشند. در اولین انتقال، پس از توقف سرویس، صف قدیمی `/tmp/voicepluss-queue` را با حفظ مالکیت به مسیر جدید منتقل کنید. سرویس را در یک فرایند اجرا کنید.

نشست‌های غیرفعال بعد از ۳۰ دقیقه منقضی می‌شوند. برنامه هر ۱۰ دقیقه پوشه‌های ورودی رهاشده را بررسی می‌کند. پوشه‌های پردازش بدون پروندهٔ صف پس از ۲۴ ساعت پاک می‌شوند. نتیجهٔ تکمیل‌شده تا ۲۴ ساعت قابل دریافت است.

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

### انتشار دستی از GitHub با Bitvise

تغییرات باید روی `main` باشند. پس از تأیید اثرانگشت سرور، با حساب دارای
دسترسی `sudo` وارد Bitvise شوید. کلید فقط‌خواندنی مخزن باید در
`~/.ssh/voicepluss_deploy_ed25519` و کلید میزبان تأییدشدهٔ GitHub در
`~/.ssh/known_hosts` همین حساب باشد. فایل‌ها از GitHub روی سرور دریافت
می‌شوند و انتقال فایل از رایانه لازم نیست.

اگر سرور کند است، ابتدا با `uptime`، `free -h` و `df -h / /tmp`
وضعیت منابع را بررسی کنید. انتشار دستی و GitHub Actions را هم‌زمان اجرا نکنید.

```bash
bash <<'DEPLOY'
set -euo pipefail

app=/srv/voicepluss/app
build_dir=$(mktemp -d /var/tmp/voicepluss-build.XXXXXXXX)
trap 'rm -rf -- "$build_dir"' EXIT
export TMPDIR="$build_dir"
stamp="$(date +%Y%m%d-%H%M%S)-$$"
staged="$app/.output.next-$stamp"
backup="$app/.output.backup-$stamp"

export GIT_SSH_COMMAND='ssh -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i "$HOME/.ssh/voicepluss_deploy_ed25519"'
git clone --depth 1 --branch main git@github.com:MFarkhondei/voicepluss.git "$build_dir"
cd "$build_dir"
git log -1 --oneline

npm ci --include=dev
NITRO_PRESET=node_server npm run build
test -s .output/server/index.mjs
install -m 755 "$(node -p "require('ffmpeg-static')")" .output/server/ffmpeg

sudo cp -a .output "$staged"
sudo chown -R voicepluss "$staged"
sudo mv "$app/.output" "$backup"

if sudo mv "$staged" "$app/.output" &&
   sudo systemctl restart voicepluss.service &&
   curl -fsS --max-time 5 --retry 5 --retry-delay 2 --retry-connrefused \
     -o /dev/null http://127.0.0.1:4317/; then
  printf 'Deployed: %s\nBackup: %s\n' "$(git rev-parse --short HEAD)" "$backup"
else
  if sudo test -e "$app/.output"; then
    sudo mv "$app/.output" "$staged"
  fi
  sudo mv "$backup" "$app/.output"
  sudo systemctl restart voicepluss.service
  echo 'Deployment failed; previous version restored.' >&2
  exit 1
fi
DEPLOY
```

خطای نصب یا بیلد قبل از جابه‌جایی نسخهٔ فعال، انتشار را متوقف می‌کند.
اگر نسخهٔ جدید پس از راه‌اندازی پاسخ ندهد، اسکریپت نسخهٔ قبلی را برمی‌گرداند.
پس از دیدن `Deployed`، سایت را تازه کنید و یک جملهٔ کوتاه انگلیسی را
ترجمه کنید. برای بررسی سرویس و لاگ‌ها:

```sh
systemctl is-active voicepluss.service
curl -fsS -o /dev/null -w 'HTTPS %{http_code}\n' https://voice.mypluss.ir/
sudo journalctl -u voicepluss.service -n 50 --no-pager
```

`/api/health` وضعیت Groq را بررسی می‌کند. ترجمهٔ MyMemory و تبدیل صوت Google
را جداگانه در رابط کاربری امتحان کنید.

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

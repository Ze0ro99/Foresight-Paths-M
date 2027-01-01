# تدقيق السيرفرات السحابية والحدود المجانية — مرحلة 30A (2027-01-01)

الهدف: ضبط ما هو قائم أصلاً (Vercel / Cloudflare Primary+Backup /
Supabase / D1 / MCP / cache / cron / polling / storage) ضمن صفر
تكاليف، دون حسابات أو خدمات جديدة، ودون لمس ملفات الخريطة
(PR #583 قيد الدمج)، ودون Telegram/YouTube. حدود كل مزوّد الرسمية
موثقة أصلاً في `docs/CLOUD_DISTRIBUTION_FREE_TIER_2027-01-01.md`
(قُرئت من صفحات المزوّدين في اليوم نفسه) ولا تُعاد هنا كأرقام
جديدة؛ هذه الوثيقة تضيف **قياسات حية** وإصلاح أكبر هدر قابل
للإغلاق بالكود.

## قياسات حية (2027-01-01 ~18:55 UTC، طلبات قراءة عامة فقط)

| السطح | `/api/health` | build.sha | ملاحظة |
|---|---|---|---|
| Vercel `foresight-paths-mainnet.vercel.app` | 200، 1.73s | `d460fc5ca18d` | دمج #581 |
| Cloudflare Primary `foresight-paths-m…workers.dev` | 200، 1.48s | `d460fc5ca18d` | دمج #581 |
| Cloudflare Backup `foresight-paths-mainnet-backup…workers.dev` | 200، 1.69s | `d460fc5ca18d` | دمج #581 |

الأسطح الثلاثة متطابقة SHA عند الفحص، لكنها **دمج واحد خلف
`main` ‏(`f2ad3dd`، دمج #584 قبل الفحص بدقيقتين)** — النشر كان
جاريا على الأرجح؛ لا يُدّعى وصول #584 للإنتاج من هذا الفحص.
`network-readiness` على الأسطح الثلاثة: Pi Mainnet ledger
‏30579279–30579281، protocol 28. `feature-readiness`:
`operational_with_restricted_features`، A2U/signing/transfers/x402
معطلة، U2A Premium مفتوح كما هو (لم يُمس).

| المسار | Vercel | Cloudflare Primary | الحجم |
|---|---|---|---|
| `/api/global-sense` | MISS 3.75s ثم STALE 0.75s ‏(Age=85) | **12.0–12.4s كل مرة** | 63–78 KB ‏(~12 KB مضغوطاً) |
| `/api/news` | MISS 1.0–2.3s | 1.5–2.0s كل مرة | ~21 KB |
| `/api/market-indicators` | HIT ‏(Age=70) بعد أول MISS | 1.5–1.7s كل مرة | ~2 KB |
| `/api/dollar-stress-index` | MISS ~1.0s | 1.3–1.6s كل مرة | ~2.7 KB |
| `/api/intelligence/overview` | `no-store` ‏~0.9–1.1s | `no-store` ‏~1.4–1.5s | ~11.5 KB |
| `/api/cyber/kev` | — | 4.48s | ~47 KB |
| `/api/agent-catalog` | — | 2.09s | ~13 KB |
| `/api/global-sense/snapshot` | — | 1.30s | ~34 KB |
| `/api/public-data` | — | 1.29s | ~8.7 KB |
| `/api/pi/mainnet-heartbeat` | — | 1.08s | ~0.4 KB |

لا ترويسة `cf-cache-status` على أي استجابة Cloudflare: الـWorker
لم يكن يستخدم Cache API إطلاقاً، فـ`s-maxage` (حتى 900s في KEV)
لم يكن يخزّن شيئاً على الحافة. كل poll للـglobal-sense (60s لكل
عميل ظاهر) كان يعيد تنفيذ fan-out ‏13 مصدراً كاملاً + محاولة بوابة
كتابة Supabase (`persistence: rate_limited` عند الفحص — البوابة
الذرية `claim_source_refresh` تعمل وتمنع الكتابة المتكررة).

ملاحظة ثانية: `/api/market-indicators` و`/api/dollar-stress-index`
على Vercel أعادا `Cache-Control: public` فقط — Vercel استهلك
`s-maxage` ولم يبقَ للمتصفح `max-age` صريح، ما يفتح باب التخزين
التخميني. السبب غياب `max-age=0` ومرآة `Vercel-CDN-Cache-Control`
الموجودة في مسارات أخرى (news/global-sense/health).

## الإصلاح المنفذ في هذه المرحلة

1. **`lib/edge-cache.mjs` + توصيله في `cloudflare-worker.ts`**:
   كاش حافة Cache API لمسارات GET العامة فقط (قائمة بيضاء:
   global-sense، news، market-indicators، dollar-stress-index،
   health، agent-catalog، community/reputation، cyber/kev،
   global-sense/snapshot، intelligence/overview،
   pi/mainnet-heartbeat، public-data).
   - طلبات Cookie/Authorization أو `no-cache` تتجاوز الكاش كلياً؛
     auth/payments/MCP/wallet خارج القائمة أصلاً.
   - لا يُخزَّن إلا 200 JSON أعلن المسار نفسه `public` +
     `s-maxage>0` بلا Set-Cookie؛ `no-store` (جزئي/غير متاح)
     لا يُثبَّت على الحافة أبداً.
   - مفتاح الكاش يحتفظ فقط بالبارامترات التي يقرأها المسار،
     فلا تجاوز ولا تلوث بـ`?x=random`؛ المتغيرات الحرة
     (`agent-catalog?q=`، `public-data?since=`) لا تُخزَّن.
   - حداثة صادقة موسومة: `hit` داخل s-maxage،
     `stale-while-revalidate` داخل نافذة SWR مع إعادة تحقق
     خلفية واحدة، و`stale-if-error` محدود لكل مسار
     (120s–3600s) مع `Age` و`Warning: 110` عند فشل الأصل فقط.
     `/api/health` بلا stale-if-error: العطل يجب أن يقرأ عطلاً.
     الأجسام تحمل `fetchedAtUtc` أصلاً فالعمر ظاهر داخل البيانات.
   - سقف جسم 512 KB، وتدهور آمن: أي فشل في طبقة الكاش يعني
     تنفيذاً عادياً، لا عطلاً جديداً. تحديث cron الذاتي
     (host خدمة الربط) يتجاوز الكاش دائماً فيبقى منفذاً فعلياً.
   - الأثر المتوقع بعد النشر: poll الـglobal-sense على
     Primary/Backup يصبح hit حافة (<0.1s نموذجياً) بدل ~12s
     تنفيذ، وتقل استدعاءات Worker وضغط المصادر وegress
     ‏Supabase بنفس النسبة تقريباً. **غير مثبت حياً بعد** —
     يحتاج نشراً ثم فحص `x-foresight-edge-cache` على السطحين.
2. **تطبيع ترويسات الكاش**: market-indicators و
   dollar-stress-index وcyber/kev وglobal-sense/snapshot و
   intelligence/overview صارت `max-age=0` + مرآة
   `Vercel-CDN-Cache-Control` مطابقة، كالمسارات السليمة.

## جرد بقية الأسطح (حالة قائمة، لم تُغيَّر)

- **Cron**: Cloudflare `*/30 * * * *` على Primary فقط (Backup بلا
  cron): مفهرس Pi→D1 + تحديث public-cache→D1 عند جاهزية المخطط،
  وإلا refresh قرائي لـnews/global-sense. GitHub Actions: رصد حصة
  Cloudflare اليومي `15 0 * * *` فقط كمجدول؛ البقية push/PR/يدوي.
  Supabase Edge Functions: news-refresh، hazard-refresh،
  cisa-kev-refresh، pi-mainnet-indexer، agent-workbench،
  hermes-runtime (نشرها/جدولتها من حساب المالك، لا من المستودع).
- **Polling العميل**: global-sense ‏60s واعٍ بالرؤية/الاتصال
  (phase28b) مع backoff؛ heartbeat ‏90s؛ حالة الخدمة والمرصد
  ‏300s. لا فواصل جديدة ولا تخفيف لوسم الحداثة في هذه المرحلة.
- **MCP**: قراءة فقط، جسم ≤8 KB، ‏60 طلب/دقيقة للأدوات و240
  لدورة الحياة، كاش isolate ‏60s + stale موسوم 5 دقائق (26H).
- **Supabase**: مصدر السلطة؛ كتابة المخاطر محروسة ببوابة ذرية
  15 دقيقة (`claim_source_refresh`) + بوابة ذاكرة لكل instance؛
  القراءات العامة المتكررة عبر D1 public-cache وكاش MCP، والآن
  كاش الحافة أيضاً. حارس تخزين phase18b قائم. ترحيل
  `20270101040000` وترحيلا نيات السوق `20270101130000/160000`
  غير مثبتة التطبيق على القاعدة الحية من هذا الفحص.
- **D1**: قاعدتان إنتاج (DB + PUBLIC_DB) ونسخ preview منفصلة؛
  7 ترحيلات + ترحيل public-cache واحد. كتابات cron كل 30 دقيقة
  هي الكاتب الأساسي للكاش العام.
- **Storage**: لا رفع ملفات مستخدمين إلى تخزين سحابي في مسار
  الطلب؛ Obsidian محلي أولاً ومزامنة D1 اختيارية مقيدة.
- **Vercel**: نشر Git التلقائي معطّل (`deploymentEnabled=false`)؛
  CDN يخدم HIT/STALE فعلياً كما قيس. تنبيه Hobby/الاستخدام
  التجاري في وثيقة 26H يبقى قائماً ولا يُوسَّع دور Vercel هنا.

## خدمات مقترحة — قرارات

لا خدمة جديدة اعتُمدت أو سُجّل فيها. قرارات 26H تبقى: Netlify
مرفوض الآن، Replicate مرفوض (لا طبقة مجانية دائمة)، AWS غير
معتمد لخادم دائم ضمن صفر التكاليف. كاش الحافة المنفذ هنا يغني
عن أي CDN/كاش خارجي إضافي لهذه المسارات.

## بوابات المالك (Ka) الدقيقة

1. دمج هذا الـPR ثم التحقق الحي أن الأسطح الثلاثة على نفس SHA
   وأن `x-foresight-edge-cache: hit` يظهر على Primary/Backup.
2. حسابات المنصات الشخصية (Cloudflare/Vercel/Supabase) وحدود
   الاستخدام الفعلية داخل لوحاتها لا تُقاس من هنا بلا أسرار؛
   رصد الحصة اليومي في CI هو المصدر، وتنبيه 70%/90% يبقى
   توصية تشغيلية في وثيقة 26H.
3. تطبيق ترحيلات Supabase المعلقة ونشر Edge Functions من حسابه
   إن أراد تفعيل نيات السوق — خارج نطاق هذه المرحلة.
4. لا دفع mainnet، لا A2U/x402/بيع Link، لا حذف بيانات في هذه
   المرحلة.

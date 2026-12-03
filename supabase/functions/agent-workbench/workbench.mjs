import { normalizeCisaKevCatalog } from "./cisa-kev.mjs";
export { normalizeCisaKevCatalog };

const DAY_MS = 24 * 60 * 60 * 1000;

function safeDate(value) {
  if (!value) return null;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? millis : null;
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isMainnetReadOnlyAgentTemplate(template) {
  return Boolean(
    template
    && template.mainnet_enabled === true
    && ["prototype", "demo"].includes(template.capability_level)
    && template.requires_external_credentials === false
  );
}

function sourceFreshness(source, nowMs) {
  const millis = safeDate(source.last_success_at);
  if (millis === null) return "unknown";
  const age = Math.max(0, nowMs - millis);
  if (age <= 6 * 60 * 60 * 1000) return "recent";
  if (age <= DAY_MS) return "aging";
  return "stale";
}

function localize(locale, ar, en) {
  return locale === "ar" ? ar : en;
}

export function buildAgentRunSummary(templateKey, dataset = {}, options = {}) {
  const locale = options.locale === "ar" ? "ar" : "en";
  const observedAt = options.observedAt || new Date().toISOString();
  const nowMs = safeDate(observedAt) ?? Date.now();
  const sources = Array.isArray(dataset.sources) ? dataset.sources.filter((item) => item && item.enabled === true) : [];
  const news = Array.isArray(dataset.news) ? dataset.news : [];
  const cisaKev = dataset.cisaKev && typeof dataset.cisaKev === "object" ? dataset.cisaKev : null;
  const relevantCisaKev = Array.isArray(cisaKev?.vulnerabilities) ? cisaKev.vulnerabilities : [];
  const hazards = Array.isArray(dataset.hazards) ? dataset.hazards : [];
  const risks = Array.isArray(dataset.risks) ? dataset.risks : [];
  const scenarios = Array.isArray(dataset.scenarios) ? dataset.scenarios : [];
  const telemetry = dataset.piTelemetry ?? null;
  const sourceCoverage = sources.map((source) => ({
    key: String(source.source_key || "unknown"),
    name: String(source.display_name || source.source_key || "Source"),
    sourceType: String(source.source_type || "unknown"),
    lastSuccessAt: source.last_success_at || null,
    freshness: sourceFreshness(source, nowMs),
    coverageNote: String(source.coverage_note || ""),
  }));

  let relevantNews = [];
  let relevantHazards = [];
  let relevantSources = [];
  let expected = [];
  let recommendations = [];
  let summaryEn = "";
  let summaryAr = "";
  let status = "unavailable";
  let findings = [];
  let dataCount = 0;
  const limits = [
    localize(locale, "هذه جولة تحليل ومحاكاة للقراءة فقط؛ لا يتم تعديل أنظمة أو إرسال معاملات.", "This is a read-only analysis simulation; it does not modify systems or submit transactions."),
    localize(locale, "التغطية محدودة بالمصادر المتصلة وسجلاتها؛ غياب السجل لا يثبت غياب الحدث.", "Coverage is limited to connected sources and their records; an empty feed does not prove an event did not occur."),
  ];

  switch (templateKey) {
    case "cyber-threat-watch": {
      relevantNews = news.filter((item) => item.category === "cyber");
      relevantSources = sourceCoverage.filter((source) => source.key === "gdelt-doc" || source.key === "cisa-kev");
      expected = ["gdelt-doc", "cisa-kev"];
      const cisaCount = relevantCisaKev.length;
      dataCount = relevantNews.length + cisaCount;
      summaryEn = cisaCount
        ? "CISA KEV contributes " + cisaCount + " known-exploited CVE record(s)" + (relevantNews.length ? "; GDELT contributes " + relevantNews.length + " indexed cyber report(s)." : ".") + " KEV inclusion does not prove your assets are affected; match vendor, product, version, and exposure."
        : relevantNews.length
          ? "Found " + relevantNews.length + " source-indexed cyber report(s), but no cached CISA KEV records are available. Reports are for triage, not confirmation that an attack is active."
          : "No cyber reports or cached CISA KEV records are available. Incident status is unavailable, not clear or safe.";
      summaryAr = cisaCount
        ? "يحتوي كتالوج CISA KEV المخزن على " + cisaCount + " سجلًا لثغرات مستغلة معروفة" + (relevantNews.length ? "، ويحتوي GDELT على " + relevantNews.length + " تقرير سيبراني مفهرس." : ".") + " إدراج الثغرة لا يثبت تأثر أصولك؛ طابق الشركة والمنتج والإصدار والتعرض أولًا."
        : relevantNews.length
          ? "تم العثور على " + relevantNews.length + " تقريرًا سيبرانيًا مفهرسًا، لكن لا تتوفر سجلات CISA KEV مخزنة. التقارير للفرز وليست تأكيدًا على هجوم نشط."
          : "لا تتوفر تقارير سيبرانية أو سجلات CISA KEV مخزنة. حالة الحوادث غير متاحة، وهذا لا يعني أن البيئة آمنة.";
      recommendations = locale === "ar"
        ? ["طابق الشركة والمنتج والإصدار مع جرد أصول مصرح به قبل اعتبار أي نظام معرضًا.", "رتب المراجعة بحسب تاريخ الاستحقاق والإجراء المنشور من CISA وتعليمات المورد.", "تحقق من المؤشرات عبر مصدر مستقل واحفظ سجلات الهوية والشبكة والتطبيقات والطوابع الزمنية.", "اعزل الأصول التي تملكها أو تديرها بتفويض فقط، مع مسار استعادة موثق.", "اختبر التصحيح في بيئة مرحلية واطلب موافقة مسؤول النظام قبل أي تغيير أو استعادة."]
        : ["Match vendor, product, affected version, and exposure against an authorized asset inventory before marking an asset vulnerable.", "Prioritize review using the CISA due date and the published CISA/vendor required action.", "Corroborate indicators independently and preserve identity, network, and application logs with timestamps.", "Contain only assets you own or are explicitly authorized to administer, with a documented recovery path.", "Test patches in staging and require the system owner's approval before changes or restoration."];
      limits.push(localize(locale, "قائمة CISA KEV عالمية ولا تثبت أن أصولك متأثرة؛ لا يتصل هذا الوكيل بجرد أصولك ولا يفحصها.", "The global CISA KEV list does not prove your assets are affected; this agent does not connect to or scan your asset inventory."));
      break;
    }

    case "global-disaster-watch":
      relevantHazards = hazards;
      relevantSources = sourceCoverage.filter((source) => source.key === "usgs-earthquakes" || source.key === "nasa-eonet");
      expected = ["usgs-earthquakes", "nasa-eonet"];
      dataCount = relevantHazards.length;
      summaryEn = dataCount
        ? "The connected hazard feeds contain " + dataCount + " active or recently observed event record(s). Severity and local coverage vary by source."
        : "No hazard records are currently available from the connected feeds. This is a coverage gap, not an all-clear.";
      summaryAr = dataCount
        ? "تحتوي مصادر المخاطر الطبيعية المتصلة على " + dataCount + " سجلًا نشطًا أو مرصودًا حديثًا. تختلف الشدة والتغطية المحلية حسب المصدر."
        : "لا تتوفر حاليًا سجلات مخاطر طبيعية من المصادر المتصلة. هذه فجوة تغطية وليست إعلانًا عن خلو المخاطر.";
      recommendations = locale === "ar"
        ? ["تحقق من التنبيهات الرسمية المحلية قبل اتخاذ قرارات الإخلاء أو السلامة.", "قارن توقيت الحدث وموقعه مع الجهة الناشرة، ولا تستنتج شدة غير منشورة."]
        : ["Check local official alerts before making evacuation or safety decisions.", "Compare event time and location with the publishing agency; do not infer an unpublished severity."];
      break;

    case "news-source-verifier":
      relevantNews = news;
      relevantSources = sourceCoverage.filter((source) => source.sourceType === "news");
      expected = ["gdelt-doc"];
      dataCount = relevantNews.length;
      summaryEn = dataCount
        ? "Reviewed " + dataCount + " indexed news item(s). The index provides discovery, not independent corroboration or a truth verdict."
        : "No indexed news items are currently available. The system cannot verify a story without attributable records.";
      summaryAr = dataCount
        ? "تمت مراجعة " + dataCount + " مادة إخبارية مفهرسة. يوفّر الفهرس الاكتشاف، لا التحقق المستقل أو حكمًا نهائيًا بالحقيقة."
        : "لا تتوفر مواد إخبارية مفهرسة حاليًا. لا يستطيع النظام التحقق من قصة دون سجلات منسوبة إلى مصادر.";
      recommendations = locale === "ar"
        ? ["افحص الناشر الأصلي وتاريخ النشر والرابط canonical.", "اطلب مصدرًا مستقلًا ثانيًا قبل رفع التصنيف إلى مؤكد.", "افصل بين الخبر المنشور وتحليل النموذج."]
        : ["Check the original publisher, publication time, and canonical link.", "Require a second independent source before upgrading a claim to corroborated.", "Separate the published report from model interpretation."];
      break;

    case "market-risk-monitor":
      relevantNews = news.filter((item) => ["economy", "energy"].includes(item.category));
      relevantSources = sourceCoverage.filter((source) => source.sourceType === "research" || source.sourceType === "news");
      expected = ["licensed-market-price-feed", "macro-economic-series"];
      dataCount = 0;
      summaryEn = "Live, timestamped market-price and macroeconomic time-series connectors are not configured. No price, return forecast, crash probability, or trade signal is generated.";
      summaryAr = "لم يتم إعداد موصلات أسعار سوق وسلاسل اقتصادية كلية مؤرخة وموثوقة. لن يتم إنشاء سعر أو توقع عائد أو احتمال انهيار أو إشارة تداول.";
      recommendations = locale === "ar"
        ? ["اربط مصدر أسعار مرخصًا وسلسلة تاريخية موثوقة لكل أصل.", "استخدم سيناريوهات متعددة وفواصل عدم يقين بعد اكتمال البيانات، لا توقعًا مضمونًا."]
        : ["Connect a licensed price feed and reliable history for each asset.", "Use multiple scenarios and uncertainty intervals once data is complete, never a guaranteed forecast."];
      break;

    case "space-anomaly-observer": {
      relevantNews = news.filter((item) =>
        item.category === "science" && item.metadata?.source_key === "nasa-cneos-fireballs",
      );
      relevantSources = sourceCoverage.filter((source) => source.key === "nasa-cneos-fireballs");
      expected = ["nasa-cneos-fireballs"];
      dataCount = relevantNews.length;
      summaryEn = dataCount
        ? "Reviewed " + dataCount + " NASA/JPL atmospheric fireball catalog record(s) with reported coordinates. These are bolide observations, not UAP determinations or evidence of extraterrestrial origin."
        : "No recent NASA/JPL CNEOS fireball records with valid coordinates are available. This does not mean that no objects were observed.";
      summaryAr = dataCount
        ? "تمت مراجعة " + dataCount + " سجلًا من كتالوج الأجسام النارية الجوية لدى NASA/JPL بإحداثيات منشورة. هذه رصود لكرات نارية جوية وليست إثباتًا لظواهر UAP أو لأصل خارج الأرض."
        : "لا تتوفر حاليًا سجلات حديثة بإحداثيات صالحة من كتالوج NASA/JPL CNEOS. لا يعني ذلك عدم رصد أجسام.";
      recommendations = locale === "ar"
        ? ["راجع توقيت الرصد والإحداثيات والبيانات الطاقية بوصفها قياسات تقريبية عند ذروة السطوع.", "قارن أي ادعاء بملاحظات أولية مستقلة وبيانات فلكية منشورة أخرى.", "لا تصنّف الحدث على أنه جسم مجهول أو مركبة فضائية اعتمادًا على هذا الكتالوج وحده."]
        : ["Review the observation time, coordinates, and approximate energy measurements at peak brightness.", "Compare claims with independent primary observations and other published astronomical data.", "Do not label a record as an unidentified object or spacecraft based on this catalog alone."];
      limits.push(localize(locale,
        "بيانات كتالوج CNEOS لكرات نارية جوية؛ لا تثبت أصلًا خارج الأرض ولا تمثل تغطية كاملة لكل الرصدات أو بلاغات UAP.",
        "CNEOS records atmospheric fireballs; they do not prove extraterrestrial origin and are not a complete dataset of all observations or UAP reports."));
      break;
    }

    case "public-health-watch": {
      relevantNews = news.filter((item) =>
        item.category === "health" && item.metadata?.source_key === "who-disease-outbreak-news",
      );
      relevantSources = sourceCoverage.filter((source) => source.key === "who-disease-outbreak-news");
      expected = ["who-disease-outbreak-news"];
      dataCount = relevantNews.length;
      summaryEn = dataCount
        ? "Reviewed " + dataCount + " WHO Disease Outbreak News publication record(s). These are official reports, not a complete global outbreak census or a diagnosis."
        : "No recent WHO Disease Outbreak News records are available from the connected feed. This is a coverage gap, not evidence that no outbreak exists.";
      summaryAr = dataCount
        ? "تمت مراجعة " + dataCount + " مادة منشورة في أخبار تفشي الأمراض لدى منظمة الصحة العالمية. هذه تقارير رسمية وليست تعدادًا عالميًا كاملًا للتفشيات أو تشخيصًا."
        : "لا تتوفر حاليًا سجلات منشورة حديثة من مصدر أخبار تفشي الأمراض لدى منظمة الصحة العالمية. هذه فجوة تغطية وليست دليلًا على عدم وجود تفشٍ.";
      recommendations = locale === "ar"
        ? ["تحقق من تحديثات وزارة الصحة والسلطات الصحية المحلية عند تقييم وضع بلد معين.", "استخدم تقييمات WHO الأصلية مع تاريخ النشر ونطاقها الجغرافي؛ لا تستنتج معدل انتشار من عنوان الخبر وحده.", "لا تستخدم هذا الوكيل للتشخيص أو وصف العلاج."]
        : ["Check local health ministry and public-health authority updates for country-specific decisions.", "Use the original WHO report with its publication date and geographic scope; do not infer prevalence from a headline alone.", "Do not use this agent for diagnosis or treatment advice."];
      limits.push(localize(locale,
        "تنشر WHO أخبار التفشي للحالات التي تستوفي معاييرها فقط؛ القائمة ليست حصرًا لكل الأحداث الصحية ولا بديلًا عن السلطات الصحية.",
        "WHO publishes Disease Outbreak News for events meeting its criteria; the feed is not exhaustive and does not replace local health authorities."));
      break;
    }

    default:
      relevantNews = news;
      relevantHazards = hazards;
      dataCount = relevantNews.length + relevantHazards.length + risks.length + scenarios.length;
      summaryEn = "This template has no specialized data connector yet. Available records are shown without extrapolating missing data.";
      summaryAr = "لا يملك هذا القالب موصل بيانات متخصصًا بعد. تُعرض السجلات المتاحة دون استنتاج بيانات مفقودة.";
      recommendations = locale === "ar"
        ? ["أضف مصدرًا موثوقًا مع الإسناد والطابع الزمني قبل تفعيل التحليل."]
        : ["Add a trusted source with attribution and timestamps before enabling analysis."];
  }

  status = dataCount > 0 ? "partial" : "unavailable";

  if (relevantNews.length > 0) {
    const newsLimit = templateKey === "cyber-threat-watch" ? 4 : 8;
    findings.push(...relevantNews.slice(0, newsLimit).map((item) => {
      const metadata = item.metadata && typeof item.metadata === "object" && !Array.isArray(item.metadata)
        ? item.metadata
        : {};
      const coordinates = typeof metadata.latitude === "number" && Number.isFinite(metadata.latitude)
        && typeof metadata.longitude === "number" && Number.isFinite(metadata.longitude)
        ? { latitude: metadata.latitude, longitude: metadata.longitude }
        : null;
      const details = [String(item.source_domain || "Source unavailable")];
      if (coordinates) details.push("Coordinates " + coordinates.latitude.toFixed(4) + ", " + coordinates.longitude.toFixed(4));
      if (typeof metadata.total_radiated_energy_1e10_j === "number") {
        details.push("Radiated energy " + metadata.total_radiated_energy_1e10_j + " × 10^10 J");
      }
      if (typeof metadata.estimated_impact_energy_kt === "number") {
        details.push("Estimated impact energy " + metadata.estimated_impact_energy_kt + " kt");
      }
      return {
        title: String(item.title || "Untitled report").slice(0, 240),
        detail: details.join(" · ").slice(0, 1000),
        evidenceClass: String(item.evidence_class || "unverified"),
        sourceUrl: safeUrl(item.canonical_url),
        observedAt: item.observed_at || item.published_at || null,
        coordinates,
        observationKind: typeof metadata.event_kind === "string" ? metadata.event_kind : null,
      };
    }));
  }
  if (templateKey === "cyber-threat-watch" && relevantCisaKev.length > 0) {
    findings.push(...relevantCisaKev.slice(0, 8).map((item) => ({
      title: (String(item.cve_id || "CVE unavailable") + " — " + String(item.vulnerability_name || "Known exploited vulnerability")).slice(0, 240),
      detail: [
        String(item.vendor_project || ""),
        String(item.product || ""),
        "Added " + String(item.date_added || "unknown"),
        "Due " + String(item.due_date || "unknown"),
        item.known_ransomware_campaign_use === "Known" ? "Known ransomware use" : "",
        String(item.required_action || ""),
      ].filter(Boolean).join(" · ").slice(0, 1000),
      evidenceClass: "cisa_kev_known_exploited",
      sourceUrl: safeUrl(item.source_url),
      observedAt: item.observed_at || item.catalog_date_released || null,
    })));
  }
  if (relevantHazards.length > 0) {
    findings.push(...relevantHazards.slice(0, 8).map((item) => ({
      title: String(item.title || "Hazard event").slice(0, 240),
      detail: [item.hazard_type, item.location_label, item.severity_label].filter(Boolean).join(" · ").slice(0, 240),
      evidenceClass: "source_attributed_hazard_record",
      sourceUrl: safeUrl(item.source_url),
      observedAt: item.occurred_at || item.observed_at || null,
    })));
  }
  if (templateKey === "news-source-verifier" && findings.length > 0) {
    findings = findings.map((finding) => ({ ...finding, verification: "single_index_record_only" }));
  }

  const freshness = sourceCoverage.reduce((acc, source) => {
    acc[source.freshness] = (acc[source.freshness] || 0) + 1;
    return acc;
  }, {});
  const connectedExpected = expected.filter((key) => sourceCoverage.some((source) => source.key === key));
  const missingSources = expected.filter((key) => !sourceCoverage.some((source) => source.key === key));

  return {
    status,
    executionMode: "simulation",
    templateKey,
    observedAt,
    summary: localize(locale, summaryAr, summaryEn),
    coverage: {
      status: status === "ok" ? "connected" : status,
      recordsReviewed: dataCount,
      sources: relevantSources.length ? relevantSources : sourceCoverage,
      expectedSources: expected,
      connectedExpectedSources: connectedExpected,
      missingSources,
      freshness,
      marketRiskAssessmentsAvailable: risks.length,
      savedScenarioSnapshotsAvailable: scenarios.length,
    },
    findings: findings.slice(0, 12),
    recommendations,
    limits,
    riskScore: null,
    forecast: null,
    externalActionsExecuted: 0,
    transactionsSubmitted: 0,
    entitlementsGranted: 0,
  };
}

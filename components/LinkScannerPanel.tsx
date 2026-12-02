'use client';

import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {AlertTriangle,CheckCircle2,ExternalLink,Globe,LoaderCircle,LockKeyhole,ScanSearch,ShieldCheck} from 'lucide-react';
import {initializePiSdk} from '@/lib/pi-sdk-client';
import type {AppLocale} from '@/lib/types';

type PiAuth={accessToken:string;user?:{username?:string;uid?:string}};
type InspectorPi=NonNullable<Window['Pi']>&{authenticate:(scopes:string[],onIncompletePaymentFound?:(payment:unknown)=>void)=>Promise<PiAuth>};
type InspectionReport={
 status:'reachable'|'http_error';inspectedAtUtc:string;requestedHost:string;finalUrl:string;httpStatus:number;contentType:string;
 redirects:Array<{statusCode:number;host:string}>;transport:{https:boolean};
 securityHeaders:{strictTransportSecurity:boolean;contentSecurityPolicy:boolean;xContentTypeOptions:boolean;frameProtection:boolean};
 appSignals:{title:string|null;description:string|null;hasViewport:boolean;hasPiSdk:boolean;hasPiInit:boolean;hasPiAuthenticate:boolean;hasPrivacyPolicy:boolean};
 recommendations:string[];limitations:string[];
};
type IntegrationBlueprint={title:string;priority:'high'|'medium'|'exploratory';why:string;steps:string[]};

type AiRoadmap = {
 executiveSummary: string;
 priorityFixes: Array<{title:string;reason:string;priority:string;steps:string[]}>;
 productIdeas: Array<{name:string;problem:string;benefit:string;priority:string;complexity:string;features:string[]}>;
 architectureNotes: string[];
 caveats: string[];
};

function buildIntegrationBlueprints(report:InspectionReport,ar:boolean):IntegrationBlueprint[]{
 const securityGaps=[
  !report.transport.https&&(ar?'تفعيل HTTPS وإعادة توجيه HTTP بأمان':'Enforce HTTPS and safely redirect HTTP'),
  !report.securityHeaders.strictTransportSecurity&&(ar?'إضافة HSTS بعد التأكد من إعداد HTTPS':'Add HSTS after confirming HTTPS is correctly configured'),
  !report.securityHeaders.contentSecurityPolicy&&(ar?'كتابة CSP صريحة تسمح فقط بالمصادر اللازمة':'Define an explicit CSP with only required origins'),
  !report.securityHeaders.frameProtection&&(ar?'تحديد سياسة frame-ancestors المناسبة لتضمين PiNet':'Set frame-ancestors for the intended PiNet embedding'),
 ].filter(Boolean);
 const piGaps=[
  !report.appSignals.hasPiSdk&&(ar?'تحميل Pi SDK من المصدر الرسمي':'Load the Pi SDK from the official source'),
  !report.appSignals.hasPiInit&&(ar?'تهيئة Pi SDK قبل استدعاء المصادقة':'Initialize the Pi SDK before authentication'),
  !report.appSignals.hasPiAuthenticate&&(ar?'إضافة مصادقة Pi مع تحقق خادمي من الهوية':'Add Pi sign-in with server-side identity verification'),
  !report.appSignals.hasPrivacyPolicy&&(ar?'نشر سياسة خصوصية واضحة وسهلة الوصول':'Publish a clear, accessible privacy policy'),
 ].filter(Boolean);
 const appName=report.appSignals.title||report.requestedHost;
 return [
  {title:ar?'اتجاه المنتج وتميّزه':'Product direction & differentiation',priority:'medium',why:ar?'الفحص السطحي لا يثبت ملاءمة السوق؛ استخدم اسم التطبيق ووصفه لتحديد المستخدم الأساسي والقيمة التي يقدمها.':`The scan identifies ${appName} but cannot validate market demand. Clarify the primary user and the product's measurable value.`,steps:[ar?'حدد فئة مستخدم واحدة ومشكلة رئيسية قابلة للقياس.':'Choose one primary user group and one measurable problem.',ar?'بسّط الرحلة الأساسية إلى خطوات قليلة من التسجيل حتى النتيجة.':'Reduce the core journey to a few steps from onboarding to outcome.',ar?'أضف مؤشرات نجاح وقياس استخدام بموافقة واضحة من المستخدم.':'Add user-consented success metrics and usage feedback.']},
  {title:ar?'الأمان وجاهزية Pi':'Security & Pi readiness',priority:securityGaps.length?'high':'medium',why:securityGaps.length?(ar?'تظهر نتيجة الفحص مؤشرات تحتاج مراجعة قبل الإطلاق.':'The scan found configuration signals worth reviewing before launch.'):(ar?'اختبر الإعدادات دوريًا داخل Pi Browser وPiNet.':'Re-test these controls in Pi Browser and the PiNet embed.'),steps:securityGaps.length?securityGaps as string[]:[ar?'اختبر تسجيل الدخول والجلسة داخل Pi Browser.':'Exercise sign-in and session behavior in Pi Browser.',ar?'تحقق من سياسة التضمين داخل PiNet دون تعطيل الحماية.':'Verify PiNet embedding without weakening protections.']},
  {title:ar?'وكلاء مساعدة المطوّر':'Developer-assistant agents',priority:'medium',why:ar?'يمكن للوكلاء تحويل نتائج الفحص إلى مهام مراجعة قابلة للتتبع؛ يجب أن تبقى الصلاحيات محدودة.':'Agents can turn scan findings into reviewable tasks; keep their permissions narrowly scoped.',steps:[ar?'وكيل مراجعة يحوّل كل ملاحظة إلى مهمة مع دليل وأولوية.':'A review agent converts each finding into a cited, prioritized task.',ar?'وكيل اختبار ينشئ حالات تحقق وبيانات اختبار غير حساسة.':'A test agent drafts validation cases and non-sensitive test data.',ar?'استخدم Hermes عبر SoloHost بعد التحقق من الحزمة، ولا تضع مفاتيح المنصة أو المحفظة داخله.':'Use a validated, user-owned Hermes runtime through SoloHost; never mount platform or wallet secrets.']},
  {title:ar?'خيار عقد Soroban (مسودة فقط)':'Soroban contract option (draft only)',priority:'exploratory',why:ar?'لا يثبت فحص الرابط أن التطبيق يحتاج عقدًا؛ لا تقترحه إلا عند وجود حالة مشتركة أو قواعد قابلة للتحقق.':'A URL scan cannot establish that a contract is needed. Consider one only for real shared state or verifiable rules.',steps:[ar?'وثّق المتطلبات ونموذج التهديد قبل اختيار Soroban.':'Document requirements and a threat model before choosing Soroban.',ar?'ابدأ بمراجعة واختبارات معزولة دون نشر أو توقيع Mainnet.':'Start with isolated review and tests; do not deploy or sign on Mainnet.',ar?'لا تستخدم عقد اشتراكات Pi v1 على Mainnet؛ فهو متاح على Testnet فقط حاليًا.':'Do not use Pi subscription v1 on Mainnet; it is currently Testnet-only.']},
  {title:ar?'الاشتراكات والمدفوعات المستقبلية':'Future Mainnet payments & subscriptions',priority:'exploratory',why:ar?'هذه ميزة مستقبلية فقط؛ لا توجد اشتراكات تلقائية على Mainnet في هذا الإصدار.':'Future-only: automatic Mainnet subscriptions are not available in this release.',steps:[ar?'حدد المزايا المدفوعة والإلغاء والاسترداد وسجل الاستحقاق أولاً.':'Define paid entitlements, cancellation, refunds, and an entitlement ledger first.',ar?'أكمل محفظة التطبيق وموافقة Incoming Multisig ووثائق Pi الرسمية.':'Complete the app wallet, Incoming Multisig approval, and official Pi requirements.',ar?'اترك الدفع والتوقيع والتحويلات معطلة حتى الاختبار والمراجعة والموافقة.':'Keep payments, signing, and transfers disabled until testing, review, and approval.']},
  {title:ar?'الاحتفاظ بالمستخدمين والتعاون':'Engagement & collaboration',priority:'low',why:ar?'يمكن تحسين قيمة التطبيق بإضافة سير عمل مستمر بدلاً من زيارة واحدة.':'A recurring workflow can make the product more useful than a one-time visit.',steps:[ar?'أضف مساحات عمل محفوظة وتنبيهات اختيارية قابلة للتحكم.':'Add saved workspaces and user-controlled opt-in alerts.',ar?'أتح مشاركة النتائج والتعليقات مع صلاحيات واضحة.':'Allow sharing and comments with explicit access controls.',ar?'اعرض سجل تغييرات ومصادر لكل نتيجة.':'Show a change history and source trail for each result.']},
 ];
}}
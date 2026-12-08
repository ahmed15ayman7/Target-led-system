# 06 · الهوية والتصميم (Design System)

المرجع البصري: `design/prototype/admin.html`، و`design/prototype/store.html`، و`design/screenshots/`. والتوكنز في `design/tokens.css`.

## الهوية

- **اللوجو:** `design/assets/logo-white.png` هو اللوجو الأبيض المفرّغ (للخلفيات الكحلي)، والأصلي على الخلفية الزرقا في `logo-on-blue.png`.
- **الألوان:** أزرق تارجت `#1F4E9E`، والكحلي `#0F2558`، والبرتقاني `#F08A24` (من مشابك البلفونيرات في صور المنتجات). البرتقاني للتمييز بس: شريط القسم النشط، والأرقام المهمة، وزرار "تحديث". ألوان الحالة (أخضر، كهرماني، أحمر) منفصلة عن البرتقاني.
- **خلفية المثلثات (facets):** بترسم على `<canvas>` بالكود (الدالة `paintFacets` في النموذج). مثلثات low-poly بتتلوّن بين `rgb(11,30,84)` و`rgb(74,134,222)` حسب اتجاه ضوء ثابت، وبـ seed ثابت فبتطلع نفس الشكل كل مرة. **متستخدمش صورة**، عشان تفضل واضحة على أي مقاس. بتظهر في: القائمة الجانبية، وواجهة المتجر، وشريط الفاتورة وبيان الأسعار. في Next.js تتعمل component اسمه `<Facets />` بـ `useEffect` و`ResizeObserver`.
- **صور المنتجات:** وش العلبة من تصميمات العلب (`design/assets/products/*.jpg`) على خلفية `#1E2160`. صورة 9 و12 وات معمولة من علبة 20 وات بتغيير الرقم، وصورة الزجاجي مؤقتة. التصميمات الأصلية في `design/assets/box-designs/`.
- **صورة المنتجات المجمعة:** `products-lineup.png` (خلفيتها شفافة) في واجهة المتجر. ولوجو الأيزو الأبيض `iso-9001-white.png`.

## الخطوط

- **Cairo** (600/700/800) للعناوين والأرقام الكبيرة.
- **IBM Plex Sans Arabic** (400/500/600) للنص: 15px، line-height 1.55.
- `font-variant-numeric: tabular-nums` في كل الجداول والأرقام.
- في Next.js: `next/font/google` بالـ subset `arabic`.

## الاتجاه واللغة

- `<html lang="ar" dir="rtl">`. استخدم `margin-inline-start` و`inset-inline-start` بدل left/right.
- الأرقام إنجليزي (en-US) بفواصل، والموبايلات والأكواد بـ `direction:ltr; unicode-bidi:isolate`.
- النصوص مصري بسيط ومباشر: "اتحفظ"، "متأكد؟ دوس تاني"، "مفيش فواتير هنا".

## المكونات

| المكون | الشكل |
|---|---|
| Card | أبيض، حواف 16px، border `--line`، ظل خفيف، header فيه عنوان Cairo 16px وأكشنز على الشمال |
| Tile (رقم) | حواف 14px، label رمادي 13px، رقم Cairo 22px/800، سطر صغير تحته. `lead` = خلفية زرقا، و`good`/`bad` = لون الرقم |
| Button | حواف 10px، أنواعه: `primary` أزرق، `accent` برتقاني، `ghost` لينك، `danger` إطار أحمر، و`sm` |
| Chip | حبة دايرية للفلاتر، والنشطة زرقا |
| Pill | حالة: `ok` أخضر، `warn` كهرماني، `bad` أحمر، `info` أزرق فاتح، `mute` رمادي، `acc` برتقاني فاتح (آجل) |
| Table | header بخلفية `--surface-2` ونص 12.5px، والأرقام `text-align:end`، وfooter للإجمالي، و`overflow-x:auto` على الموبايل |
| Bar | شريط استخدام 6px (الآجل، المخزون). `hot` برتقاني لو فوق 80%، و`over` أحمر |
| Timeline | الساعة، ونقطة ملونة بأيقونة (بيع أخضر، تحصيل برتقاني، مصروف أحمر، حركة رمادي)، والوصف، والمبلغ، وأكشن |
| Modal | 580px أو 1000px (wide)، header وbody وfooter رمادي، الأزرار في الفوتر والحفظ على الشمال |
| Toast | أسود تحت في النص، بيختفي بعد 3 ثواني |
| Customer card | كارت يتضغط: الاسم والمحل، pill الرصيد، الموبايل والمنطقة وآجل/كاش، العنوان، آخر تعامل |

## الأيقونات

أيقونات stroke 1.8 بمقاس 24 (inline SVG في `IC` جوه النموذج): home, day, sales, doc, van, cart, users, credit, wallet, box, factory, tag, plus, pin, phone, move, load. البديل في Next.js: `lucide-react` (Home, CalendarDays, Receipt, FileText, Truck, ShoppingCart, Users, CreditCard, Wallet, Package, Factory, Tag, Plus, MapPin, Phone, ArrowLeftRight, Download).

## الثيم الغامق

كل الألوان tokens، والثيم الغامق بيعيد تعريفها (شوف `tokens.css`). القالب المطبوع (الفاتورة وبيان الأسعار) دايماً فاتح.

## PDF

- النموذج بيعمل الـ PDF بـ `html2canvas@1.4.1` و`jspdf@2.5.1`، ومقاس A4 وبيتقسم على صفحات.
- في Next.js الأفضل يتعمل على السيرفر (Route Handler بـ Playwright/Chromium أو `@react-pdf/renderer` بخط عربي مضمّن) عشان النص يفضل نص مش صورة. لو اتعمل على المتصفح، نفس طريقة النموذج شغالة والعربي بيطلع سليم.

# 04 · نموذج البيانات (Data Model)

المصدر الرسمي هو `supabase/migrations/0001_init.sql`، والملف ده ملخص بيشرحه.

اتجرّب على Postgres 16 بـ stubs شبه Supabase: الـ migration والـ seed اشتغلوا، والأرقام طلعت مطابقة للنموذج (4,880 علبة كاسة باقية، رصيد المصنع 19,575، رصيد مروان باك 45,753.6، و4,430 قطعة في المخزن). واتجرّب كمان إن المندوب ميشوفش غير فواتير عربيته، ومش قادر يبيع من المخزن الرئيسي، وإن المتجر العام بيقدر يسجّل طلب.

## الجداول

| الجدول | الوظيفة | أهم الأعمدة |
|---|---|---|
| `profiles` | المستخدمين (مربوط بـ `auth.users`) | `full_name`, `phone`, `role`, `van_id`, `active` |
| `vans` | عربيات التوزيع | `name`, `plate`, `driver_name`, `phone`, `active` |
| `products` | أصناف البيع | `id` (p01…), `per_carton`, `factory_price`, `wholesale_price`, `box_id`, `carton_id`, `opening_qty`, `min_stock`, `in_store`, `active` |
| `packaging` | العلب والكراتين | `id` (k01…), `kind`, `price`, `opening_qty`, `min_stock` |
| `parties` | العملاء + المصنع + موردين التغليف | `type`, `shop`, `phone`, `phone2`, `area`, `address`, `landmark`, `map_url`, `credit_allowed`, `credit_limit`, `credit_days`, `opening_balance` |
| `invoices` | فواتير بيع / مصنع / تغليف | `type`, `no`, `date`, `party_id`, `van_id` (null = المخزن), `pay_type`, `due_date`, `discount`, `status`, `driver`, `order_id` |
| `invoice_lines` | سطور الفواتير | `product_id` **أو** `packaging_id`, `cartons`, `qty`, `price`, `total` |
| `payments` | تحصيل من عملاء + دفع لموردين | `party_id`, `amount`, `method`, `van_id`, `invoice_id`, `reference`, `updated_at`, `updated_by` |
| `payment_edits` | سجل تعديلات الدفعات (create/update/delete + before/after) | `payment_id` (بيبقى null بعد الحذف), `invoice_id`, `party_id`, `action`, `before`, `after`, `reason`, `changed_by`, `changed_at` |
| `transfers` + `transfer_lines` | تحميل العربية / مرتجع | `from_van_id`, `to_van_id` (null = المخزن) |
| `adjustments` | تسويات الجرد | `kind` (product/pack), `van_id`, `delta`, `note` |
| `expenses` | المصاريف | `category`, `amount`, `van_id` |
| `van_log` | حركات العربية اليدوية | `van_id`, `date`, `time`, `kind`, `party_id`, `place`, `note` |
| `van_days` | تقفيل يوم العربية | PK (`van_id`,`date`), `odo_start`, `odo_end`, `cash_handed` |
| `store_orders` | طلبات المتجر | `id` = كود الطلب، `lines` jsonb، `status`، `invoice_id` |
| `quotes` | بيانات الأسعار | `no`, `customer` jsonb, `lines` jsonb, `with_qty`, `discount`, `total` |
| `cash_openings` | رصيد الخزنة الافتتاحي (صف واحد) | `date`, `amount`, `note`, `updated_at`, `updated_by` |
| `cash_opening_edits` | سجل تعديلات الرصيد الافتتاحي (before/after) | `opening_id`, `action`, `before`, `after`, `reason`, `changed_by`, `changed_at` |
| `cash_moves` | فلوس المالك: رأس مال داخل / سحب شخصي خارج | `date`, `kind` (capital_in/withdrawal), `amount`, `note`, `cancelled_at` |
| `settings` | إعدادات (بيانات الشركة) | `key='company'` → `{phone,address,terms}` |

## الأرقام المحسوبة (Views)

| View | بيرجّع |
|---|---|
| `v_invoice_totals` | subtotal, total, cartons, pieces لكل فاتورة |
| `v_product_moves` | كل حركة صنف (افتتاحي، مصنع، بيع، تحويل، جرد) بمكانها |
| `v_product_stock` | الرصيد لكل صنف في كل مكان |
| `v_packaging_stock` | رصيد العلب والكراتين |
| `v_product_cost` | تكلفة التغليف للقطعة والتكلفة الكلية |
| `v_party_balance` | رصيد كل جهة وآخر تعامل |
| `products_public` | الأصناف من غير التكلفة (للمندوب والمتجر) |

## الدوال

| الدالة | الوظيفة |
|---|---|
| `app_role()`, `app_van()`, `is_staff()` | دور وعربية المستخدم الحالي (للـ RLS) |
| `next_doc_no('S'\|'F'\|'K'\|'Q')` | الرقم الجاي للمستند |
| `open_invoices(party_id)` | الفواتير المفتوحة: الباقي على كل فاتورة = إجماليها − الدفعات المربوطة بيها؛ والدفعات اللي من غير فاتورة (والرصيد الافتتاحي الدائن) بتتوزع على الأقدم الأول. مع ميعاد الاستحقاق |
| `submit_store_order(...)` | تسجيل طلب من المتجر العام من غير دخول (بيتأكد من الأصناف والكميات) |

## من النموذج للجداول

النموذج الحالي بيخزن JSON في collections. التحويل:

| Collection في النموذج | الجدول | ملاحظات |
|---|---|---|
| `products` | `products` | `perCarton`→`per_carton`، `factoryPrice`→`factory_price`، `wholesalePrice`→`wholesale_price`، `boxId`/`cartonId`، `opening`→`opening_qty`، `inStore`→`in_store` |
| `packaging` | `packaging` | `opening`→`opening_qty` |
| `parties` | `parties` | `credit`→`credit_allowed`، `creditLimit`، `creditDays`، `opening`→`opening_balance`، `mapUrl`→`map_url` |
| `invoices` | `invoices` + `invoice_lines` | `location` (`"main"` أو id عربية) → `van_id` (null للمخزن)، `payType`→`pay_type`، `lines[]` → صفوف |
| `payments` | `payments` | `vanId`→`van_id`، `invoiceId`→`invoice_id` |
| `transfers` | `transfers` + `transfer_lines` | `from`/`to` (`"main"` → null) |
| `adjustments` | `adjustments` | `location`→`van_id` |
| `expenses`, `vanlog`, `vandays` | `expenses`, `van_log`, `van_days` | `vandays` id = `<vanId>_<date>` |
| `orders` | `store_orders` | |
| `quotes`, `settings` | `quotes`, `settings` | |

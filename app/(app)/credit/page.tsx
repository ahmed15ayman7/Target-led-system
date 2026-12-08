import Soon from '@/components/Soon';

export default function Page() {
  return (
    <Soon
      title="البيع الآجل"
      points={[
        'إجمالي الآجل والمتأخر، وعدد العملاء المسموح لهم',
        'جدول لكل عميل: الحد، شريط الاستخدام، الرصيد، أقدم فاتورة مفتوحة، الحالة',
        'تحصيل وكشف حساب من نفس الشاشة',
        'الأرقام جاهزة في قاعدة البيانات (open_invoices و open_invoices_all) — الشاشة بس اللي لسه',
      ]}
    />
  );
}

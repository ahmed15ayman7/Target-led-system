import Soon from '@/components/Soon';

// Rendered per request: these pages read the session, so they must never be
// prerendered at build time.
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <Soon
      title="بيان أسعار"
      points={[
        'اختيار العميل والأصناف وتعديل السعر، وكميات اختيارية',
        'ترقيم Q-0001 وحفظ البيان وطباعته',
        'بيانات الشركة بتتحفظ مرة وتظهر في البيان والفاتورة',
        'save_quote جاهزة ومختبرة',
      ]}
    />
  );
}

import Soon from '@/components/Soon';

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

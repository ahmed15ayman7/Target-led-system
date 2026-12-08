import Soon from '@/components/Soon';

export default function Page() {
  return (
    <Soon
      title="طلبات المتجر"
      points={[
        'لصق رسالة الواتساب وقراءتها بنفس صيغة القواعد §12',
        'تسجيل الطلب وتحويله لفاتورة بيع متعبّية',
        'submit_store_order جاهزة ومختبرة — بتقبل الطلب من غير تسجيل دخول',
        'كود الطلب هو المفتاح، فنفس الرسالة مش هتتسجل مرتين',
      ]}
    />
  );
}

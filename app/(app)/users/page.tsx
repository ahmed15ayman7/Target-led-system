import Soon from '@/components/Soon';

export default function Page() {
  return (
    <Soon
      title="المستخدمين"
      points={[
        'المالك يضيف مستخدم بموبايل وباسورد، ويحدد الدور والعربية',
        'تغيير الباسورد وإيقاف المستخدم',
        'إنشاء المستخدم بيتم على السيرفر بمفتاح service role — مفيش تسجيل مفتوح',
        'الدوال جاهزة (createUser / setPassword) — الشاشة هي اللي لسه',
      ]}
    />
  );
}

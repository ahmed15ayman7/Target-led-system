import { Hammer } from "lucide-react";
import { Card, Empty, PageHeader } from "@/components/ui";
export const ComingSoon = ({ title }: { title: string }) => (
  <><PageHeader title={title} /><Card><Empty icon={<Hammer />} title="الشاشة دي لسه في مرحلة التنفيذ" hint="موجودة في البروتوتايب الأصلي وهتتبني بنفس المكونات في المرحلة الجاية." /></Card></>
);

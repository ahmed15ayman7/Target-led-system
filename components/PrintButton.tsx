'use client';

export default function PrintButton({ label = 'طباعة / حفظ PDF' }: { label?: string }) {
  return (
    <button className="btn primary no-print" type="button" onClick={() => window.print()}>
      {label}
    </button>
  );
}

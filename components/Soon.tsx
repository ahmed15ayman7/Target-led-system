import { Card } from '@/components/ui';

/** Honest placeholder for a screen that is not built yet, so no nav link 404s
 *  while the rest of the system lands. */
export default function Soon({ title, points }: { title: string; points: string[] }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h2>{title}</h2>
          <p>الشاشة دي لسه بتتبني. اللي تحتها اللي هتعمله لما تخلص.</p>
        </div>
      </div>
      <Card title="اللي جاي">
        <div className="list">
          {points.map((p) => (
            <div className="row" key={p}>
              <div className="grow">{p}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

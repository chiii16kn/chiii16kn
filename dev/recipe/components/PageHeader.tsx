// 各画面の一番上の見出しです。
// 「この画面で何をするか」を一言そえて、迷わないようにしています。

import type { ReactNode } from "react";

export function PageHeader({ icon, title, sub, right }: { icon: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>
          <span aria-hidden>{icon}</span> {title}
        </h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

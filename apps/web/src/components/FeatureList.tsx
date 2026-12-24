import type { LucideIcon } from 'lucide-react';

interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
}

export function FeatureList({ features }: { features: Feature[] }) {
  return (
    <ul className="divide-y divide-contrast/10">
      {features.map(({ icon: Icon, title, description }) => (
        <li key={title} className="flex gap-3 py-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-contrast/[0.07] text-accent">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-fg">{title}</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

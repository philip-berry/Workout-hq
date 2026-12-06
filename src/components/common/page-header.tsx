import { ProfileMenu } from "@/components/navigation/profile-menu";

export function PageHeader({ title, eyebrow, action }: { title: string; eyebrow?: string; action?: React.ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 pb-4 pt-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">{eyebrow}</p>}
        <h1 className="truncate text-3xl font-bold tracking-tight">{title}</h1>
      </div>
      <div className="flex items-center gap-2">
        {action}
        <ProfileMenu />
      </div>
    </header>
  );
}

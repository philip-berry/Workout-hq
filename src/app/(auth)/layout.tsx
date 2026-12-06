export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 pt-safe pb-safe">
      <div className="mb-8">
        <p className="text-xs font-medium tracking-[0.2em] text-muted-foreground">PERSONAL PERFORMANCE</p>
        <h1 className="mt-1 text-4xl font-bold tracking-tight">Workout HQ</h1>
      </div>
      {children}
    </main>
  );
}

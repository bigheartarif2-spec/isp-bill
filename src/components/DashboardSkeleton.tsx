export function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="ড্যাশবোর্ড লোড হচ্ছে">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-5 w-48 rounded app-skeleton" />
          <div className="h-3.5 w-64 rounded app-skeleton" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="h-9 w-28 rounded-lg app-skeleton" />
          <div className="h-9 w-24 rounded-lg app-skeleton" />
          <div className="h-9 w-28 rounded-lg app-skeleton" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="h-3 w-24 rounded app-skeleton" />
            <div className="h-7 w-28 rounded app-skeleton" />
            <div className="h-2.5 w-20 rounded app-skeleton" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="h-4 w-56 rounded app-skeleton" />
          <div className="h-3 w-full rounded-full app-skeleton" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 rounded-lg app-skeleton" />
            ))}
          </div>
        </div>
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="h-4 w-40 rounded app-skeleton" />
          <div className="h-8 w-28 rounded app-skeleton" />
          <div className="h-3 w-36 rounded app-skeleton" />
        </div>
      </div>
    </div>
  );
}

export function CustomerTableSkeletonRows({ colCount }: { colCount: number }) {
  return (
    <>
      {Array.from({ length: 6 }).map((_, idx) => (
        <tr key={idx}>
          <td colSpan={colCount} className="py-3.5 px-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full shrink-0 app-skeleton" />
              <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="h-3.5 rounded app-skeleton" />
                <div className="h-3.5 rounded app-skeleton" />
                <div className="h-3.5 rounded hidden sm:block app-skeleton" />
                <div className="h-3.5 rounded hidden sm:block app-skeleton" />
              </div>
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}

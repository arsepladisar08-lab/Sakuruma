export function WalletPageSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Memuat daftar dompet">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex h-[252px] flex-col justify-between rounded-[22px] border border-dark-outline-variant bg-dark-surface p-6 lg:col-span-6">
          <div className="flex justify-between">
            <div className="skeleton-shimmer h-6 w-32 rounded-full opacity-25" />
            <div className="skeleton-shimmer h-6 w-24 rounded-full opacity-25" />
          </div>
          <div className="space-y-2">
            <div className="skeleton-shimmer h-10 w-48 rounded-xl opacity-30" />
            <div className="skeleton-shimmer h-3.5 w-56 rounded-lg opacity-20" />
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
            <div className="skeleton-shimmer h-9 rounded-lg opacity-20" />
            <div className="skeleton-shimmer h-9 rounded-lg opacity-20" />
          </div>
        </div>
        <div className="card-surface flex h-[252px] flex-col justify-between rounded-[22px] p-6 lg:col-span-6">
          <div className="flex justify-between">
            <div className="skeleton-shimmer h-6 w-28 rounded-full" />
            <div className="skeleton-shimmer h-6 w-16 rounded-lg" />
          </div>
          <div className="space-y-2.5">
            <div className="skeleton-shimmer h-6 w-10 rounded-md" />
            <div className="skeleton-shimmer h-4 w-32 rounded-md" />
            <div className="skeleton-shimmer h-9 w-44 rounded-xl" />
          </div>
          <div className="flex justify-between border-t border-line pt-3">
            <div className="skeleton-shimmer h-5 w-28 rounded-md" />
            <div className="skeleton-shimmer h-8 w-24 rounded-full" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card-surface flex flex-col gap-3 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="skeleton-shimmer h-10 w-11 rounded-xl" />
                <div className="skeleton-shimmer h-4 w-28 rounded-md" />
              </div>
              <div className="skeleton-shimmer h-5 w-16 rounded-full" />
            </div>
            <div className="skeleton-shimmer h-7 w-36 rounded-lg" />
            <div className="skeleton-shimmer h-4 w-24 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TransactionListSkeleton() {
  return (
    <div className="card-surface overflow-hidden rounded-2xl" aria-busy="true" aria-label="Memuat transaksi">
      <div className="flex items-center justify-between border-b border-line bg-elevated/55 px-4 py-2.5">
        <div className="skeleton-shimmer h-4 w-28 rounded-md" />
        <div className="skeleton-shimmer h-4 w-24 rounded-md" />
      </div>
      <div className="divide-y divide-line">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center justify-between gap-3 p-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="skeleton-shimmer h-11 w-11 shrink-0 rounded-xl" />
              <div className="space-y-2">
                <div className="skeleton-shimmer h-4 w-40 rounded-md" />
                <div className="skeleton-shimmer h-3 w-52 rounded-md" />
              </div>
            </div>
            <div className="skeleton-shimmer h-5 w-24 shrink-0 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function InboxDraftSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-[600px] flex-col gap-4" aria-busy="true" aria-label="Memuat draft">
      <div className="skeleton-shimmer h-10 w-full rounded-2xl" />
      <div className="card-surface flex flex-col gap-4 rounded-[22px] p-5">
        <div className="flex items-center justify-between">
          <div className="skeleton-shimmer h-6 w-32 rounded-full" />
          <div className="skeleton-shimmer h-6 w-28 rounded-lg" />
        </div>
        <div className="skeleton-shimmer h-12 w-full rounded-xl" />
        <div className="grid grid-cols-2 gap-3">
          <div className="skeleton-shimmer h-12 rounded-xl" />
          <div className="skeleton-shimmer h-12 rounded-xl" />
          <div className="skeleton-shimmer h-12 rounded-xl" />
          <div className="skeleton-shimmer h-12 rounded-xl" />
        </div>
        <div className="flex gap-2 pt-2">
          <div className="skeleton-shimmer h-11 flex-1 rounded-full" />
          <div className="skeleton-shimmer h-11 flex-1 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function FamilyDailySkeleton() {
  return (
    <div className="card-surface flex flex-col gap-4 rounded-[20px] p-6" aria-busy="true" aria-label="Memuat pertanyaan harian">
      <div className="flex items-center justify-between">
        <div className="skeleton-shimmer h-8 w-44 rounded-full" />
        <div className="skeleton-shimmer h-7 w-28 rounded-full" />
      </div>
      <div className="space-y-2">
        <div className="skeleton-shimmer h-6 w-3/4 rounded-lg" />
        <div className="skeleton-shimmer h-6 w-1/2 rounded-lg" />
      </div>
      <div className="skeleton-shimmer h-24 w-full rounded-2xl" />
    </div>
  );
}

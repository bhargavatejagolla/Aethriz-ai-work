/** A failed load must never look like an empty record. */
export default function LoadError() {
  return (
    <div role="alert" className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
      <span>AETHRIZ could not load your records. Anything shown as empty or zero may be wrong.</span>
      <button type="button" onClick={() => window.location.reload()} className="underline cursor-pointer">
        Try again
      </button>
    </div>
  );
}

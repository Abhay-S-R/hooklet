export default function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-6 py-10 sm:px-10">
      <header className="flex items-center gap-3">
        <div
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-xl bg-slate-900 text-lg font-bold text-white"
        >
          H
        </div>
        <span className="text-lg font-semibold tracking-tight">Hooklet</span>
      </header>

      <section className="flex flex-1 flex-col justify-center py-20">
        <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
          Webhook inspector
        </p>
        <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-6xl">
          See what your integrations send.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">
          Create a private endpoint, point a service at it, and inspect every
          request in one place.
        </p>
        <div className="mt-9 flex items-center gap-3 text-sm text-slate-500">
          <span className="size-2 rounded-full bg-amber-500" />
          App foundation is ready; dashboard features are being built.
        </div>
      </section>

      <footer className="border-t border-slate-200 py-5 text-sm text-slate-500">
        Built for developers debugging webhooks.
      </footer>
    </main>
  );
}

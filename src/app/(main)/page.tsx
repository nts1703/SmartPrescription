export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-10 shadow-sm">
        <p className="font-semibold text-teal-600">
          SMART PRESCRIPTION
        </p>
        <h1 className="mt-4 text-4xl font-bold">
          SmartPrescription
        </h1>
        <p className="mt-4 text-lg text-slate-600">
          Intelligent Prescription Support System
        </p>
        <div className="mt-6 rounded-lg bg-teal-50 p-4 text-teal-800">
          Next.js + TypeScript + Tailwind CSS
        </div>
        <p className="mt-4 text-sm text-slate-500">
          Development environment initialized.
        </p>
      </section>
    </main>
  );
}
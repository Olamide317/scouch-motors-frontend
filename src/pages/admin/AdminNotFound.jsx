import { Link } from "react-router-dom";

function AdminNotFound() {
  return (
    <section className="mx-auto max-w-[680px] rounded-2xl border border-[#EAECF0] bg-white p-8 text-center shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#F87927]">
        404 · Admin Workspace
      </p>

      <h1 className="mt-3 text-3xl font-bold text-[#233D4D]">
        Admin Page Not Found
      </h1>

      <p className="mt-3 text-sm leading-6 text-[#3D3D3D]/75">
        The administrator route you tried to open does not exist or may have
        moved. Use the links below to return to an active management section.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/admin"
          className="inline-flex min-h-11 items-center rounded-xl bg-[#233D4D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#34596F]"
        >
          Back to Dashboard Overview
        </Link>
        <Link
          to="/admin/bookings"
          className="inline-flex min-h-11 items-center rounded-xl bg-[#F87927] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E96D1B]"
        >
          Manage Bookings
        </Link>
        <Link
          to="/admin/vehicles"
          className="inline-flex min-h-11 items-center rounded-xl border border-[#EAECF0] bg-white px-5 py-2.5 text-sm font-semibold text-[#233D4D] transition-colors hover:bg-[#EAECF0]"
        >
          Fleet Inventory
        </Link>
      </div>
    </section>
  );
}

export default AdminNotFound;

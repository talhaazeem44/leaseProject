import Link from "next/link";
import { Suspense } from "react";
import { getLeasesCollection } from "@/lib/db/collections";
import { getLeaseItemName } from "@/lib/lease-calculations";
import { formatCurrency, formatDate } from "@/lib/format";
import { buildMobileSearchRegex } from "@/lib/search";
import { Table, THead, Th, Td } from "@/components/Table";

export default function LeasesPage({ searchParams }: PageProps<"/leases">) {
  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <h1 className="text-xl font-bold">Leases</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/leases/print-blank"
            className="border border-gold text-sm font-medium px-4 py-2 rounded hover:bg-offwhite-dim"
          >
            Print Blank Form
          </Link>
          <Link
            href="/leases/new"
            className="bg-gold hover:bg-gold-dark text-white text-sm font-medium px-4 py-2 rounded"
          >
            + New Lease
          </Link>
        </div>
      </div>

      <Suspense fallback={<p className="text-sm text-neutral-500">Loading leases…</p>}>
        <LeasesContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function LeasesContent({ searchParams }: Pick<PageProps<"/leases">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";

  const collection = await getLeasesCollection();
  const filter = query ? { "customer.mobileNo": buildMobileSearchRegex(query) } : {};
  const leases = await collection.find(filter).sort({ createdAt: -1 }).toArray();

  return (
    <>
      <form action="/leases" className="mb-4 flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search by customer mobile number…"
          className="flex-1 max-w-sm border border-gold bg-white rounded px-3 py-1.5 text-sm"
        />
        <button
          type="submit"
          className="bg-sidebar hover:bg-sidebar-hover text-white text-sm font-medium px-4 py-1.5 rounded"
        >
          Search
        </button>
        {query && (
          <Link href="/leases" className="text-sm text-neutral-500 hover:underline self-center">
            Clear
          </Link>
        )}
      </form>

      {leases.length === 0 ? (
        <p className="text-sm text-neutral-500">
          {query
            ? `No customers found for mobile number "${query}".`
            : "No leases yet. Create your first one."}
        </p>
      ) : (
        <>
          <div className="sm:hidden space-y-2">
            {leases.map((lease) => {
              const monthly =
                (lease.creditPlan.creditAmount + lease.creditPlan.rentProfitAmount) /
                lease.creditPlan.numberOfInstallments;
              return (
                <Link
                  key={lease._id!.toString()}
                  href={`/leases/${lease._id!.toString()}`}
                  className="block border border-gold rounded p-3 bg-white text-sm space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900">{lease.customer.name}</span>
                    <span className="text-gold-dark text-xs">View →</span>
                  </div>
                  <div className="text-neutral-600">
                    {getLeaseItemName(lease.bike)} · {lease.bike.chassisNo}
                  </div>
                  <div className="text-neutral-600">{lease.customer.mobileNo}</div>
                  <div className="text-neutral-600">
                    {lease.creditPlan.numberOfInstallments} mo · Rs. {formatCurrency(monthly)}/mo
                  </div>
                  <div className="text-neutral-600">
                    Starts {formatDate(lease.creditPlan.startingMonth)}
                  </div>
                  {lease.creditPlan.fileRefNo && (
                    <div className="text-neutral-500 text-xs">
                      File Ref: {lease.creditPlan.fileRefNo}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>

          <div className="hidden sm:block border border-gold rounded overflow-hidden">
            <Table>
              <THead>
                <Th>File Ref</Th>
                <Th>Customer</Th>
                <Th>Mobile No</Th>
                <Th>Bike / Mobile</Th>
                <Th>Chassis #</Th>
                <Th>Tenure</Th>
                <Th>Monthly Installment</Th>
                <Th>Starting Month</Th>
                <Th />
              </THead>
              <tbody>
                {leases.map((lease) => {
                  const monthly =
                    (lease.creditPlan.creditAmount + lease.creditPlan.rentProfitAmount) /
                    lease.creditPlan.numberOfInstallments;
                  return (
                    <tr key={lease._id!.toString()}>
                      <Td>{lease.creditPlan.fileRefNo || "—"}</Td>
                      <Td>{lease.customer.name}</Td>
                      <Td>{lease.customer.mobileNo}</Td>
                      <Td>{getLeaseItemName(lease.bike)}</Td>
                      <Td>{lease.bike.chassisNo}</Td>
                      <Td>{lease.creditPlan.numberOfInstallments} mo</Td>
                      <Td>Rs. {formatCurrency(monthly)}</Td>
                      <Td>{formatDate(lease.creditPlan.startingMonth)}</Td>
                      <Td>
                        <Link
                          href={`/leases/${lease._id!.toString()}`}
                          className="text-gold-dark hover:underline"
                        >
                          View
                        </Link>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </>
      )}
    </>
  );
}

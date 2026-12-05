import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { getLeasesCollection } from "@/lib/db/collections";
import { computeTotals, getLeaseItemName } from "@/lib/lease-calculations";
import { formatCurrency, formatDate } from "@/lib/format";
import { PrintButton } from "./PrintButton";

export default function InstallmentReceiptPage({
  params,
}: PageProps<"/leases/[id]/receipt/[sr]">) {
  return (
    <div className="max-w-2xl mx-auto p-6 print:p-0 print:max-w-none space-y-4">
      <Suspense fallback={<p className="text-sm text-neutral-500">Loading receipt…</p>}>
        <ReceiptContent params={params} />
      </Suspense>
    </div>
  );
}

function ReceiptField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-neutral-500 print:text-neutral-600">{label}</div>
      <div className="text-sm font-medium text-neutral-900 print:text-black">{value || "—"}</div>
    </div>
  );
}

function ReceiptRow({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <tr className={highlight ? "bg-offwhite-dim print:bg-neutral-100 font-semibold" : ""}>
      <td className="border border-gold/40 print:border-black px-3 py-2 text-sm text-neutral-700 print:text-black">
        {label}
      </td>
      <td className="border border-gold/40 print:border-black px-3 py-2 text-sm text-right text-neutral-900 print:text-black">
        {value}
      </td>
    </tr>
  );
}

async function ReceiptContent({
  params,
}: Pick<PageProps<"/leases/[id]/receipt/[sr]">, "params">) {
  const { id, sr } = await params;

  let objectId: ObjectId;
  try {
    objectId = new ObjectId(id);
  } catch {
    notFound();
  }

  const srNum = Number.parseInt(sr, 10);
  if (!Number.isFinite(srNum) || srNum < 0 || String(srNum) !== sr) {
    notFound();
  }

  const collection = await getLeasesCollection();
  const lease = await collection.findOne({ _id: objectId });
  if (!lease) notFound();

  const installment = lease.installments.find((i) => i.sr === srNum);
  if (!installment) notFound();

  const leaseId = lease._id!.toString();

  if (installment.receivedAmount === null) {
    return (
      <div className="border border-gold rounded bg-white p-6 space-y-3">
        <p className="text-sm text-neutral-700">
          Installment #{installment.sr} has not been received yet, so a receipt cannot be printed.
        </p>
        <Link href={`/leases/${leaseId}`} className="inline-block text-sm text-gold-dark hover:underline">
          &larr; Back to Lease
        </Link>
      </div>
    );
  }

  const { bike, customer, creditPlan, installments } = lease;
  const totals = computeTotals(installments);
  const itemName = getLeaseItemName(bike);
  const itemDisplay =
    bike.name?.trim() && bike.model && bike.name.trim() !== bike.model
      ? `${bike.name.trim()} (${bike.model})`
      : itemName;
  const methodLabel = installment.paymentMethod === "bank_transfer" ? "Bank Transfer" : "Cash";
  const installmentLabel =
    installment.sr === 0
      ? "Advance"
      : `${installment.sr} of ${creditPlan.numberOfInstallments}`;
  const receiptNumber = `${leaseId.slice(-6).toUpperCase()}-${installment.sr}`;
  const shortOver = installment.shortOver ?? 0;

  return (
    <>
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link href={`/leases/${leaseId}`} className="text-sm text-gold-dark hover:underline">
          &larr; Back to Lease
        </Link>
        <PrintButton />
      </div>

      <div className="border border-gold print:border-black rounded bg-white overflow-hidden">
        <div className="bg-sidebar text-white px-5 py-4 border-b-2 border-gold print:bg-white print:text-black print:border-b print:border-black flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold tracking-wide uppercase">Sami Electronics</h1>
            <p className="text-xs text-gold-light print:text-black">
              Installment Payment Receipt
            </p>
          </div>
          <div className="text-xs sm:text-right space-y-0.5">
            <div>
              <span className="text-white/70 print:text-neutral-600">Receipt #: </span>
              <span className="font-semibold">{receiptNumber}</span>
            </div>
            {creditPlan.fileRefNo && (
              <div>
                <span className="text-white/70 print:text-neutral-600">File Ref: </span>
                <span className="font-semibold">{creditPlan.fileRefNo}</span>
              </div>
            )}
            <div>
              <span className="text-white/70 print:text-neutral-600">Date: </span>
              <span className="font-semibold">{formatDate(installment.receivedDate)}</span>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 border-b border-gold/30 print:border-black/30 pb-4">
            <ReceiptField label="Customer Name" value={customer.name} />
            <ReceiptField label="Father Name" value={customer.fatherName} />
            <ReceiptField label="Mobile No" value={customer.mobileNo} />
            <ReceiptField label="NIC" value={customer.nic} />
            <ReceiptField label="Bike / Mobile" value={itemDisplay} />
            <ReceiptField label="Chassis # / Serial" value={bike.chassisNo} />
          </div>

          <table className="w-full border-collapse">
            <tbody>
              <ReceiptRow label="Installment" value={installmentLabel} />
              <ReceiptRow label="Due Date" value={formatDate(installment.installmentDate)} />
              <ReceiptRow label="Received Date" value={formatDate(installment.receivedDate)} />
              <ReceiptRow label="Payment Method" value={methodLabel} />
              {installment.bankName && <ReceiptRow label="Bank" value={installment.bankName} />}
              {installment.chequeNo && (
                <ReceiptRow label="Cheque #" value={installment.chequeNo} />
              )}
              {installment.paymentDetails && (
                <ReceiptRow label="Payment Details" value={installment.paymentDetails} />
              )}
              <ReceiptRow
                label="Scheduled Amount"
                value={`Rs. ${formatCurrency(installment.scheduledAmount)}`}
              />
              {installment.latePaymentCharges > 0 && (
                <ReceiptRow
                  label="Late Payment Charges"
                  value={`Rs. ${formatCurrency(installment.latePaymentCharges)}`}
                />
              )}
              <ReceiptRow
                label="Amount Received"
                value={`Rs. ${formatCurrency(installment.receivedAmount)}`}
                highlight
              />
              {shortOver !== 0 && (
                <ReceiptRow
                  label="Short(-) / Over(+)"
                  value={`${shortOver > 0 ? "+" : ""}Rs. ${formatCurrency(shortOver)}`}
                />
              )}
              <ReceiptRow
                label="Total Paid to Date"
                value={`Rs. ${formatCurrency(totals.totalReceived)}`}
              />
              <ReceiptRow
                label="Remaining Balance"
                value={`Rs. ${formatCurrency(installment.remainingBalance)}`}
                highlight
              />
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-8 pt-8">
            <div className="text-center">
              <div className="border-b border-gold/60 print:border-black h-8" />
              <p className="text-xs mt-1 text-neutral-500 print:text-black">Customer Signature</p>
            </div>
            <div className="text-center">
              <div className="border-b border-gold/60 print:border-black h-8" />
              <p className="text-xs mt-1 text-neutral-500 print:text-black">Authorized Signature</p>
            </div>
          </div>

          <p className="text-center text-xs text-neutral-400 print:text-neutral-600 pt-2">
            Thank you for your payment — Sami Electronics
          </p>
        </div>
      </div>
    </>
  );
}

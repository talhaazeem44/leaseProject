import { addMonths } from "date-fns";
import type { Installment } from "./models/lease";

/** Installments recorded before the payment-method field existed are treated as cash. */
function effectivePaymentMethod(inst: Installment): "cash" | "bank_transfer" {
  return inst.paymentMethod ?? "cash";
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface MarkupRateLookup {
  tenureMonths: number;
  ratePercent: number;
}

export function getMarkupRate(rates: MarkupRateLookup[], tenureMonths: number): number {
  const match = rates.find((r) => r.tenureMonths === tenureMonths);
  if (!match) throw new Error(`No markup rate configured for ${tenureMonths} months`);
  return match.ratePercent;
}

export function computeCreditAmount(retailPrice: number, advance: number): number {
  return round2(retailPrice - advance);
}

export function computeProfitAmount(creditAmount: number, ratePercent: number): number {
  return round2((creditAmount * ratePercent) / 100);
}

/** Discount is taken off the profit amount, not the retail price or credit amount. */
export function computeDiscountAmount(profitAmount: number, discountPercent: number): number {
  return round2((profitAmount * discountPercent) / 100);
}

/** Total price under the credit/installment scheme: retail price plus the markup. */
export function computeRentCreditPrice(retailPrice: number, profitAmount: number): number {
  return round2(retailPrice + profitAmount);
}

export function computeMonthlyInstallmentBase(
  creditAmount: number,
  profitAmount: number,
  numberOfInstallments: number
): number {
  return round2((creditAmount + profitAmount) / numberOfInstallments);
}

export interface ScheduleInput {
  startingMonth: Date;
  numberOfInstallments: number;
  creditAmount: number;
  profitAmount: number;
  advance: number;
}

/** Generates the full schedule, including the ADVANCE row (sr=0). */
export function generateInstallmentSchedule(input: ScheduleInput): Installment[] {
  const totalPayable = round2(input.creditAmount + input.profitAmount);
  const base = computeMonthlyInstallmentBase(
    input.creditAmount,
    input.profitAmount,
    input.numberOfInstallments
  );

  const advanceRow: Installment = {
    sr: 0,
    installmentDate: input.startingMonth,
    scheduledAmount: input.advance,
    receivedDate: input.startingMonth,
    receivedAmount: input.advance,
    shortOver: 0,
    remainingBalance: totalPayable,
    latePaymentCharges: 0,
    paymentDetails: "ADVANCE",
    chequeNo: "",
    bankName: "",
    paymentMethod: "cash",
  };

  const rows: Installment[] = [];
  let runningScheduledSum = 0;
  for (let i = 1; i <= input.numberOfInstallments; i++) {
    const isLast = i === input.numberOfInstallments;
    const amount = isLast ? round2(totalPayable - runningScheduledSum) : base;
    runningScheduledSum = round2(runningScheduledSum + amount);
    rows.push({
      sr: i,
      installmentDate: addMonths(input.startingMonth, i),
      scheduledAmount: amount,
      receivedDate: null,
      receivedAmount: null,
      shortOver: null,
      remainingBalance: 0,
      latePaymentCharges: 0,
      paymentDetails: "",
      chequeNo: "",
      bankName: "",
      paymentMethod: null,
    });
  }

  return recalcRemainingBalance([advanceRow, ...rows], totalPayable);
}

/**
 * Recomputes the running remaining-balance column from the advance row forward.
 * Unpaid rows subtract their scheduled projection so the column stays meaningful
 * before payments are recorded; paid rows subtract the actual received amount.
 */
export function recalcRemainingBalance(
  installments: Installment[],
  totalPayable: number
): Installment[] {
  let running = totalPayable;
  return installments.map((inst) => {
    if (inst.sr === 0) return { ...inst, remainingBalance: totalPayable };
    const applied = inst.receivedAmount ?? inst.scheduledAmount;
    running = round2(running - applied);
    return { ...inst, remainingBalance: running };
  });
}

export interface PaymentInput {
  receivedDate: Date;
  receivedAmount: number;
  latePaymentCharges?: number;
  paymentDetails?: string;
  chequeNo?: string;
  bankName?: string;
  paymentMethod: "cash" | "bank_transfer";
}

/** Records a payment against one row and recomputes short/over + cascaded balance. */
export function applyPayment(
  installments: Installment[],
  index: number,
  payment: PaymentInput,
  totalPayable: number
): Installment[] {
  const updated = installments.map((inst, i) =>
    i === index
      ? {
          ...inst,
          receivedDate: payment.receivedDate,
          receivedAmount: payment.receivedAmount,
          shortOver: round2(payment.receivedAmount - inst.scheduledAmount),
          latePaymentCharges: payment.latePaymentCharges ?? inst.latePaymentCharges,
          paymentDetails: payment.paymentDetails ?? inst.paymentDetails,
          chequeNo: payment.chequeNo ?? inst.chequeNo,
          bankName: payment.bankName ?? inst.bankName,
          paymentMethod: payment.paymentMethod,
        }
      : inst
  );
  return recalcRemainingBalance(updated, totalPayable);
}

export function computeTotals(installments: Installment[]) {
  const totalReceived = installments.reduce((s, i) => s + (i.receivedAmount ?? 0), 0);
  const totalShortOver = installments.reduce((s, i) => s + (i.shortOver ?? 0), 0);
  return { totalReceived: round2(totalReceived), totalShortOver: round2(totalShortOver) };
}

/** Splits received amounts by how they came in; legacy entries (no method recorded) count as cash. */
export function computeMethodTotals(installments: Installment[]) {
  let cashReceived = 0;
  let bankTransferReceived = 0;
  for (const inst of installments) {
    if (inst.receivedAmount === null) continue;
    if (effectivePaymentMethod(inst) === "bank_transfer") {
      bankTransferReceived += inst.receivedAmount;
    } else {
      cashReceived += inst.receivedAmount;
    }
  }
  return { cashReceived: round2(cashReceived), bankTransferReceived: round2(bankTransferReceived) };
}

/**
 * Total still owed for installments scheduled within [monthStart, monthEnd) that
 * haven't been paid yet. Falls as each matching installment gets recorded, since
 * paid ones (receivedAmount !== null) are excluded.
 */
export function computeDueThisMonth(
  installments: Installment[],
  monthStart: Date,
  monthEnd: Date
): number {
  const total = installments.reduce((sum, inst) => {
    if (inst.receivedAmount !== null) return sum;
    const date = new Date(inst.installmentDate);
    if (date < monthStart || date >= monthEnd) return sum;
    return sum + inst.scheduledAmount;
  }, 0);
  return round2(total);
}

export function computeExpensesTotal(expenses: { amount: number }[]): number {
  return round2(expenses.reduce((sum, e) => sum + e.amount, 0));
}

export function computeInvestmentsTotal(investments: { amount: number }[]): number {
  return round2(investments.reduce((sum, i) => sum + i.amount, 0));
}

/**
 * Profit on a single bike/lease: what the customer ultimately pays (retail
 * price plus the financing markup) minus what the bike cost to acquire and
 * any expenses recorded against this specific lease.
 */
export function computeLeaseProfit(params: {
  rentCreditPrice: number;
  costPrice: number;
  expensesTotal: number;
}): number {
  return round2(params.rentCreditPrice - params.costPrice - params.expensesTotal);
}

/**
 * Display label for the leased item (bike name like "CG 125" / "CD 70" or mobile name).
 * Falls back to `model` for older leases created before `name` was added.
 */
export function getLeaseItemName(bike: { name?: string; model: string }): string {
  const name = bike.name?.trim();
  return name ? name : bike.model;
}

/**
 * Total liquid funds across physical cash in hand and bank transfers received.
 */
export function computeTotalCashAndBank(params: {
  cashInHand: number;
  totalBankTransferReceived: number;
}): number {
  return round2(params.cashInHand + params.totalBankTransferReceived);
}

/**
 * Actual physical cash on hand: capital you've put into the business plus
 * money customers have paid in as cash (bank transfers sit in the bank, not
 * in your hand, so they're excluded here), minus money actually spent
 * (buying bikes, lease expenses, business expenses). Unlike profit, this
 * doesn't count revenue that's still sitting in unpaid future installments,
 * and unlike profit, capital you invest isn't "earnings" so it's added here
 * but deliberately left out of the profit calculations.
 */
export function computeCashInHand(params: {
  totalCashReceived: number;
  totalInvestment: number;
  totalCostPrice: number;
  totalLeaseExpenses: number;
  totalGeneralExpenses: number;
}): number {
  return round2(
    params.totalCashReceived +
      params.totalInvestment -
      params.totalCostPrice -
      params.totalLeaseExpenses -
      params.totalGeneralExpenses
  );
}

export type ReminderBucket = "overdue" | "upcoming";

export function classifyInstallment(
  installmentDate: Date,
  receivedAmount: number | null,
  today: Date,
  upcomingWindowDays = 30
): ReminderBucket | null {
  if (receivedAmount !== null) return null;
  const msPerDay = 24 * 60 * 60 * 1000;
  const diffDays = Math.floor((installmentDate.getTime() - today.getTime()) / msPerDay);
  if (diffDays < 0) return "overdue";
  if (diffDays <= upcomingWindowDays) return "upcoming";
  return null;
}

/**
 * Splits a lease's installments into overdue and upcoming reminder buckets.
 * All past-due unpaid installments go into `overdue`. Only the single earliest
 * upcoming unpaid installment is returned in `upcoming`, and only when the lease
 * has no overdue installments — so a customer with an unpaid overdue installment
 * is not also listed under Upcoming for the following month.
 */
export function classifyLeaseReminders(
  installments: Installment[],
  today: Date,
  upcomingWindowDays = 30
): { overdue: Installment[]; upcoming: Installment[] } {
  const ordered = [...installments].sort((a, b) => a.sr - b.sr);
  const overdue: Installment[] = [];
  const upcoming: Installment[] = [];

  for (const inst of ordered) {
    const bucket = classifyInstallment(
      inst.installmentDate,
      inst.receivedAmount,
      today,
      upcomingWindowDays
    );
    if (bucket === "overdue") {
      overdue.push(inst);
    } else if (bucket === "upcoming" && overdue.length === 0 && upcoming.length === 0) {
      upcoming.push(inst);
    }
  }

  return { overdue, upcoming };
}

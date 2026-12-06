import type Stripe from 'stripe';

type Invoice = Pick<Stripe.Invoice, 'id' | 'status' | 'billing_reason' | 'amount_paid' | 'customer' | 'parent'>;
type Payment = Pick<Stripe.InvoicePayment, 'status' | 'amount_paid' | 'invoice' | 'payment'>;

export type StripePaymentEvidence = {
  invoices: { list(params: Stripe.InvoiceListParams): AsyncIterable<Invoice> };
  invoicePayments: { list(params: Stripe.InvoicePaymentListParams): AsyncIterable<Payment> };
};

function idOf(value: string | { id: string } | null | undefined) {
  return typeof value === 'string' ? value : value?.id;
}

/** Stripeが記録した、同一契約の初回請求に対する実決済を探す。 */
export async function findInitialPaidInvoice(
  stripe: StripePaymentEvidence,
  subscriptionId: string,
  customerId: string,
): Promise<string | null> {
  for await (const invoice of stripe.invoices.list({ subscription: subscriptionId, status: 'paid', limit: 100 })) {
    if (invoice.status !== 'paid' || invoice.billing_reason !== 'subscription_create' || invoice.amount_paid <= 0 ||
        idOf(invoice.customer) !== customerId ||
        idOf(invoice.parent?.subscription_details?.subscription) !== subscriptionId) continue;
    let confirmedTotal = 0;
    for await (const payment of stripe.invoicePayments.list({ invoice: invoice.id, status: 'paid', limit: 100 })) {
      const amount = payment.amount_paid ?? 0;
      if (payment.status !== 'paid' || amount <= 0 || idOf(payment.invoice) !== invoice.id) continue;
      const source = payment.payment;
      if ((source.type === 'payment_intent' && idOf(source.payment_intent)) ||
          (source.type === 'charge' && idOf(source.charge))) {
        confirmedTotal += amount;
        if (confirmedTotal >= invoice.amount_paid) return invoice.id;
      }
    }
  }
  return null;
}

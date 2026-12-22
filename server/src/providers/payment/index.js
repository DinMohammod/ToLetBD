import { getEnv } from '../../config/env.js';

/**
 * Payment providers share one interface:
 *   initSession({ tranId, amountBdt, listingTitle, user }) -> Promise<{ gatewayUrl, providerSessionKey }>
 * "mock" opens an in-app checkout page for local dev/tests; "sslcommerz" integrates SSLCommerz v4.
 */

const mockProvider = {
  async initSession({ tranId }) {
    const base = getEnv().APP_URL.replace(/\/$/, '');
    return {
      gatewayUrl: `${base}/payments/mock/${encodeURIComponent(tranId)}`,
      providerSessionKey: `mock_${tranId}`,
    };
  },
  /**
   * Charges a saved payment method for an automatic plan renewal. The mock has no money to move:
   * it answers with MOCK_RECURRING_RESULT ('failed' unless set), development and tests only.
   * A real gateway (bKash tokenized checkout, SSLCommerz recurring) adds chargeRecurring the same way.
   */
  async chargeRecurring() {
    return getEnv().MOCK_RECURRING_RESULT === 'success'
      ? { ok: true }
      : { ok: false, reason: 'the saved payment method was declined (mock)' };
  },
};

function sslBaseUrl() {
  return getEnv().SSLCOMMERZ_SANDBOX === 'true'
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';
}

export const sslcommerzProvider = {
  async initSession({ tranId, amountBdt, listingTitle, user }) {
    const env = getEnv();
    const apiBase = env.API_PUBLIC_URL.replace(/\/$/, '');
    const form = new URLSearchParams({
      store_id: env.SSLCOMMERZ_STORE_ID || '',
      store_passwd: env.SSLCOMMERZ_STORE_PASSWD || '',
      total_amount: String(amountBdt),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${apiBase}/api/v1/payments/sslcommerz/success`,
      fail_url: `${apiBase}/api/v1/payments/sslcommerz/fail`,
      cancel_url: `${apiBase}/api/v1/payments/sslcommerz/cancel`,
      ipn_url: `${apiBase}/api/v1/payments/sslcommerz/ipn`,
      product_name: (listingTitle || 'Property contact unlock').slice(0, 100),
      product_category: 'Property',
      product_profile: 'non-physical-goods',
      cus_name: user.name || 'Customer',
      cus_email: user.email || 'customer@tolet.local',
      cus_phone: user.phone || '01700000000',
      cus_add1: 'Bangladesh',
      cus_city: 'Cumilla',
      cus_country: 'Bangladesh',
      shipping_method: 'NO',
    });

    const res = await fetch(`${sslBaseUrl()}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status !== 'SUCCESS' || !data?.GatewayPageURL) {
      throw new Error(data?.failedreason || 'Could not start SSLCommerz payment session');
    }
    return {
      gatewayUrl: data.GatewayPageURL,
      providerSessionKey: data.sessionkey || tranId,
    };
  },

  async validatePayment({ valId, expectedAmountBdt, expectedTranId }) {
    const env = getEnv();
    const qs = new URLSearchParams({
      val_id: valId,
      store_id: env.SSLCOMMERZ_STORE_ID || '',
      store_passwd: env.SSLCOMMERZ_STORE_PASSWD || '',
      format: 'json',
    });
    const res = await fetch(`${sslBaseUrl()}/validator/api/validationserverAPI.php?${qs}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) return false;
    const okStatus = data.status === 'VALID' || data.status === 'VALIDATED';
    return (
      okStatus &&
      data.tran_id === expectedTranId &&
      Math.round(Number(data.amount)) === expectedAmountBdt
    );
  },
};

export function getPaymentProvider() {
  switch (getEnv().PAYMENT_PROVIDER) {
    case 'sslcommerz':
      return sslcommerzProvider;
    case 'mock':
    default:
      return mockProvider;
  }
}

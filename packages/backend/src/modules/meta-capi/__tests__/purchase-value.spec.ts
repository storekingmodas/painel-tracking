import { purchaseValue } from '../meta-capi.service';

describe('purchaseValue', () => {
  it('Hotmart com "Valor da venda": manda o preço da oferta, não o pago menos a taxa', () => {
    expect(
      purchaseValue({ amount: 40.67, gross_amount: 47.9, checkout_integrations: { platform: 'hotmart', use_commission_value: false } }),
    ).toBe(47.9);
  });

  it('Hotmart com "Valor da comissão": continua mandando o que está gravado', () => {
    expect(
      purchaseValue({ amount: 40.67, gross_amount: 47.9, checkout_integrations: { platform: 'hotmart', use_commission_value: true } }),
    ).toBe(40.67);
  });

  it('Hotmart sem gross_amount (venda antiga): cai no amount', () => {
    expect(purchaseValue({ amount: 40.67, gross_amount: null, checkout_integrations: { platform: 'hotmart' } })).toBe(40.67);
  });

  it('Kiwify e outras: amount, como antes', () => {
    expect(purchaseValue({ amount: 39.9, gross_amount: 39.9, checkout_integrations: { platform: 'kiwify' } })).toBe(39.9);
    expect(purchaseValue({ amount: 39.9, gross_amount: 50, checkout_integrations: [{ platform: 'kiwify' }] })).toBe(39.9);
  });
});

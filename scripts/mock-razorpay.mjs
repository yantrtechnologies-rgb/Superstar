// Stands in for Razorpay in the browser tests: checkout links say which plan, amount and currency would be charged.
const send = globalThis.fetch;
let count = 0;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== 'https://api.razorpay.com') return send(input, init);
  const body = init?.body ? JSON.parse(init.body) : {};
  count += 1;
  if (init?.method === 'POST' && url.pathname === '/v1/subscriptions') {
    return Response.json({
      id: `sub_fixture${Date.now()}${count}`, plan_id: body.plan_id, status: 'created',
      short_url: `https://rzp.example.invalid/subscribe/${body.plan_id}`,
    });
  }
  if (init?.method === 'POST' && url.pathname === '/v1/payment_links') {
    return Response.json({
      id: `plink_fixture${Date.now()}${count}`, status: 'created', amount: body.amount, currency: body.currency,
      short_url: `https://rzp.example.invalid/pay/${body.currency}/${body.amount}`,
    });
  }
  return Response.json({ error: { description: 'Not part of the fixture' } }, { status: 404 });
};

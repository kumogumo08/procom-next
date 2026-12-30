// Only preloaded by isolated integration tests. Never contact Cloudflare from these tests.
if (process.env.PROCOM_EMULATOR !== '1' || process.env.FIREBASE_PROJECT_ID !== 'demo-procom-local') {
  throw new Error('Expected local emulator');
}
process.env.TURNSTILE_SECRET_KEY = 'emulator-only';
process.env.TURNSTILE_HOSTNAMES = 'localhost';
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return original(input, init);
  const params = new URLSearchParams(init.body);
  const success = params.get('secret') === 'emulator-only' && params.get('response') === 'emulator-token';
  return Response.json({ success, action: 'register', hostname: 'localhost' });
};

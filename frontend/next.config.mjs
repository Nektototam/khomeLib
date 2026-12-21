const allowedDevOrigins = Array.from(
  new Set([
    ...(process.env.NEXT_ALLOWED_DEV_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    ...(process.env.NODE_ENV !== 'production' ? ['127.0.0.1', 'localhost'] : []),
  ]),
);

function buildConnectSources() {
  const sources = new Set(["'self'"]);
  const publicApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  if (/^https?:\/\//i.test(publicApiBaseUrl)) {
    try {
      sources.add(new URL(publicApiBaseUrl).origin);
    } catch {
      // Ignore invalid override URL.
    }
  }
  if (process.env.NODE_ENV !== 'production') {
    sources.add('http://127.0.0.1:8000');
    sources.add('http://localhost:8000');
  }
  return Array.from(sources).join(' ');
}

function buildContentSecurityPolicy() {
  const scriptSrc =
    process.env.NODE_ENV === 'production'
      ? "'self' 'unsafe-inline'"
      : "'self' 'unsafe-inline' 'unsafe-eval'";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "img-src 'self' data: blob:",
    "font-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline' blob:",
    `script-src ${scriptSrc}`,
    `connect-src ${buildConnectSources()} blob:`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join('; ');
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(allowedDevOrigins.length > 0 ? { allowedDevOrigins } : {}),
  reactStrictMode: true,
  async headers() {
    const contentSecurityPolicy = buildContentSecurityPolicy();
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;

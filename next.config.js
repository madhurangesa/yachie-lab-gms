/** @type {import('next').NextConfig} */
// Sent with every page and file:
//  - the site may not be shown inside another site's page (stops click tricks)
//  - links out do not reveal the address they came from (invite links stay private)
//  - browsers must use HTTPS and must not guess file types
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
module.exports = {
  reactStrictMode: true,
  async headers() { return [{ source: "/:path*", headers: SECURITY_HEADERS }]; },
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverComponentsExternalPackages: ["pdfkit"] },
  async rewrites() {
    return [{ source: "/mesa", destination: "/mesa/index.html" }, { source: "/cartera", destination: "/cartera/index.html" }];
  },
  async redirects() {
    return [{ source: "/mesa/index.html", destination: "/mesa", permanent: false }, { source: "/cartera/index.html", destination: "/cartera", permanent: false }];
  },
  async headers() {
    return [{
      source: "/mesa/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, {
      source: "/mesa",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, {
      source: "/((?!mesa).*)",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
};
export default nextConfig;

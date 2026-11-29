export function GET() {
  const lastModified = new Date().toISOString()
  const urls = ['/', '/living-live']
    .map((path) => `<url><loc>https://xn--oi2bm5bw2c73c.com${path}</loc><lastmod>${lastModified}</lastmod></url>`)
    .join('')

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}

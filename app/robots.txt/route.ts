export function GET() {
  return new Response(
    'User-Agent: *\nAllow: /\n\nSitemap: https://xn--oi2bm5bw2c73c.com/sitemap.xml\n',
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  )
}

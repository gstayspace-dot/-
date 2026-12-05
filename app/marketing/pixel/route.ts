import { NextRequest } from 'next/server'
import { consent, marketingEnabled } from '@/lib/marketing/server'
export const dynamic = 'force-dynamic'
export function GET(request: NextRequest) {
  const id = process.env.TIKTOK_PIXEL_ID || ''
  if (!marketingEnabled() || !consent(request) || !/^[a-zA-Z0-9]{8,64}$/.test(id)) return new Response(null, { status: 204 })
  // Opaque-origin sandbox, no referrer, no parent access, no page() / identify().
  // Automatic Advanced Matching must also be disabled in TikTok Events Manager.
  const html = '<!doctype html><meta charset="utf-8"><script>' +
    '(function(w,d,t){w.TiktokAnalyticsObject=t;var q=w[t]=w[t]||[];q.methods=["track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];q.setAndDefer=function(o,n){o[n]=function(){o.push([n].concat([].slice.call(arguments)))}};for(var i=0;i<q.methods.length;i++)q.setAndDefer(q,q.methods[i]);q.instance=function(t){var o=q._i[t]||[];for(var i=0;i<q.methods.length;i++)q.setAndDefer(o,q.methods[i]);return o};q.load=function(t,o){var a="https://analytics.tiktok.com/i18n/pixel/events.js";q._i=q._i||{};q._i[t]=[];q._i[t]._u=a;q._t=q._t||{};q._t[t]=+new Date;q._o=q._o||{};q._o[t]=o||{};var s=d.createElement("script");s.async=true;s.src=a+"?sdkid="+t+"&lib=ttq";d.head.appendChild(s)};q.load(' + JSON.stringify(id) + ',{autoConfig:false});q.disableCookie()})(window,document,"ttq");' +
    'addEventListener("message",function(e){var x=e.data;if(e.source!==parent||!x||x.type!=="living-marketing"||! /^[0-9a-f-]{36}$/i.test(x.eventId||""))return;var names={visit:"ViewContent",add_to_cart:"AddToCart",begin_checkout:"InitiateCheckout"};if(!names[x.event])return;var p={};if(/^[0-9a-f-]{36}$/i.test(x.productId||""))p.content_id=x.productId;ttq.track(names[x.event],p,{event_id:x.eventId})});</script>'
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline' https://analytics.tiktok.com; connect-src https://*.tiktok.com https://*.tiktokv.com; img-src https://*.tiktok.com data:; frame-ancestors 'self'" } })
}

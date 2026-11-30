import { NextRequest, NextResponse } from 'next/server'
import { receiptAdmin } from '@/lib/receipt-admin-auth'
import { marketingDb } from '@/lib/marketing/server'
import { TRAFFIC_SOURCES, SOURCE_LABELS, isTrafficSource, type TrafficSource } from '@/lib/marketing/traffic'
export const dynamic = 'force-dynamic'
const headers = {'Cache-Control':'private, no-store'}
export async function GET(request: NextRequest) {
  if (!(await receiptAdmin(request))) return NextResponse.json({error:'관리자로 다시 로그인해주세요.'},{status:401,headers})
  const db=marketingDb()
  if (!db) return NextResponse.json({error:'마케팅 분석이 비활성화되어 있습니다.'},{status:503,headers})
  const to=new Date(request.nextUrl.searchParams.get('to') || Date.now()),from=new Date(request.nextUrl.searchParams.get('from') || to.getTime()-30*86400000)
  if (!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||to<=from||to.getTime()-from.getTime()>366*86400000) return NextResponse.json({error:'조회 기간을 확인해주세요. 최대 366일입니다.'},{status:400,headers})
  const stats=new Map<TrafficSource,{visits:number;visitors:Set<string>}>(TRAFFIC_SOURCES.map(key=>[key,{visits:0,visitors:new Set<string>()}]))
  const allVisitors=new Set<string>();let total=0
  try {
    for(let offset=0;offset<50000;offset+=1000) {
      const {data,error}=await db.from('marketing_visit_sources').select('source,visitor_id').gte('created_at',from.toISOString()).lt('created_at',to.toISOString()).order('created_at',{ascending:true}).order('session_id',{ascending:true}).range(offset,offset+999)
      if(error) {
        if(['PGRST205','42P01'].includes(error.code)) return NextResponse.json({ready:false,rows:[],total:0,visitors:0},{headers})
        throw new Error('read')
      }
      for(const row of data || []) {const source=isTrafficSource(row.source)?row.source:'direct';const bucket=stats.get(source)!;bucket.visits++;bucket.visitors.add(row.visitor_id);allVisitors.add(row.visitor_id);total++}
      if(!data || data.length<1000) return NextResponse.json({ready:true,total,visitors:allVisitors.size,rows:TRAFFIC_SOURCES.map(source=>({source,label:SOURCE_LABELS[source],visits:stats.get(source)!.visits,visitors:stats.get(source)!.visitors.size,share:total?stats.get(source)!.visits/total*100:0})).sort((a,b)=>b.visits-a.visits)},{headers})
    }
    return NextResponse.json({error:'방문 기록이 많습니다. 조회 기간을 줄여주세요.'},{status:422,headers})
  } catch { return NextResponse.json({error:'방문 경로를 불러오지 못했습니다. 다시 시도해주세요.'},{status:503,headers}) }
}

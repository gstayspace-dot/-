'use client'
import { useEffect, useState } from 'react'
type Report = {ready:boolean;total:number;visitors:number;rows:{source:string;label:string;visits:number;visitors:number;share:number}[]}
export default function VisitSources({from,to}:{from:string;to:string}) {
  const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[reload,setReload]=useState(0)
  useEffect(()=>{
    const controller=new AbortController();let active=true
    setLoading(true);setError('');setReport(null)
    const start=new Date(from+'T00:00:00+09:00'),end=new Date(new Date(to+'T00:00:00+09:00').getTime()+86400000)
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())) {setError('조회 날짜를 확인해주세요.');setLoading(false);return ()=>controller.abort()}
    void fetch('/api/admin/marketing/traffic?from='+encodeURIComponent(start.toISOString())+'&to='+encodeURIComponent(end.toISOString()),{cache:'no-store',signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'조회 실패');if(active)setReport(data)})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'방문 경로 조회 실패')})
      .finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false;controller.abort()}
  },[from,to,reload])
  return <section aria-labelledby="visit-sources-heading" className="bg-white border rounded-2xl overflow-hidden">
    <div className="p-4 sm:p-5 border-b flex flex-wrap items-start justify-between gap-3"><div><h2 id="visit-sources-heading" className="font-bold">홈페이지 방문 경로</h2><p className="text-xs text-gray-500 mt-1">위에서 선택한 기간의 전체 홈페이지 유입입니다. 담당자별 필터와는 별도로 집계합니다.</p></div><button type="button" disabled={loading} onClick={()=>setReload(v=>v+1)} className="border rounded-lg px-3 py-2 text-sm disabled:opacity-50">방문 경로 새로고침</button></div>
    {loading?<p role="status" className="p-4 text-sm text-gray-500">방문 경로를 불러오는 중입니다…</p>:error?<p role="alert" className="p-4 text-sm text-red-700">{error}</p>:report&&!report.ready?<p role="status" className="p-4 text-sm text-amber-800 bg-amber-50">방문 경로 집계 설정을 준비 중입니다. 기존 영상 통계는 계속 이용할 수 있습니다.</p>:report&&<>
      <div className="p-4 flex flex-wrap gap-x-6 gap-y-2 text-sm"><p>방문 <strong>{report.total.toLocaleString()}회</strong></p><p>방문자 <strong>{report.visitors.toLocaleString()}명</strong></p></div>
      {report.total===0?<p className="px-4 pb-4 text-sm text-gray-500">선택한 기간에 수집된 방문 경로가 없습니다.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><thead className="bg-gray-50 text-gray-600"><tr>{['방문 경로','방문','방문자','방문 비중'].map(label=><th key={label} className="p-3 text-left">{label}</th>)}</tr></thead><tbody>{report.rows.filter(row=>row.visits>0).map(row=><tr key={row.source} className="border-t"><td className="p-3 font-semibold">{row.label}</td><td className="p-3">{row.visits.toLocaleString()}회</td><td className="p-3">{row.visitors.toLocaleString()}명</td><td className="p-3">{row.share.toFixed(1)}%</td></tr>)}</tbody></table></div>}
    </>}
    <p className="p-4 text-xs text-gray-500 leading-relaxed border-t">기능 적용 후 수집한 기록부터 표시됩니다. 방문은 30분 세션 기준이며 방문자는 익명 브라우저 기준입니다. 앱이나 브라우저가 출처를 숨기면 ‘직접 방문·경로 확인 불가’로 표시됩니다. 검색어와 원본 유입 주소는 저장하지 않습니다.</p>
  </section>
}

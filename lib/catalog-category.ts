// Match established administrator category names to the storefront labels.
export function storefrontCategory(category: string) {
  const aliases: Record<string,string> = {
    '냄비류':'냄비', '저압냄비':'냄비', '팬':'프라이팬', '후라이팬':'프라이팬',
    '도자기류':'도자기', '가전류':'주방가전', '기타류':'기타', '기타제품':'기타',
  }
  const compact = category.trim().replace(/\s+/g, '')
  if (!compact) return '미분류'
  const names: Record<string,string> = { '칼/가위':'칼&가위', '칼·가위':'칼&가위', '칼가위':'칼&가위', '프라이팬류':'프라이팬', '후라이팬류':'프라이팬', '생활잡화':'생활용품', '생활용품류':'생활용품', '주방가전제품':'주방가전' }
  return aliases[compact] || names[compact] || compact
}

// Internal reporting labels only: never include these in external event payloads.
export function managerName(value: unknown): string {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('담당자 이름을 확인해주세요.')
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ')
  if (!name || name.length > 40) throw new Error('담당자 이름은 1~40자로 입력해주세요.')
  if (['전체', '담당자 미지정', '영상 미확인'].includes(name)) throw new Error('통계 구분 이름과 다른 담당자 이름을 사용해주세요.')
  return name
}

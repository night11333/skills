// 병원 설정의 '재고' 탭: 품목 분류, 유효기간 알림 날 수, 단가와 재고 금액을 보는 사람.
// 값은 병원 설정 화면의 초안에 담고, 저장은 그 화면의 [저장]이 한다. 단가를 보는 사람은 대표원장만 바꾼다(DB도 막는다).
import { useState } from 'react'
import { Card, CardHeader, Field, Input, Note, Select, Textarea } from '@/components/ui'
import { cleanList, type Settings, type StockSettings } from '@/domain/settings'
import { useMe } from '@/lib/auth'

interface TabProps {
  draft: Settings
  setDraft: (next: Settings) => void
}

export function StockTab({ draft, setDraft }: TabProps) {
  const me = useMe()
  const s = draft.stock
  const set = <K extends keyof StockSettings>(key: K, value: StockSettings[K]) => setDraft({ ...draft, stock: { ...draft.stock, [key]: value } })
  // 목록은 글 상자에 치는 그대로 두고, 초안에는 빈 줄과 겹치는 이름을 뺀 목록을 담는다.
  const [categoryText, setCategoryText] = useState(s.categories.join('\n'))

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="품목 분류" sub="한 줄에 하나씩 적어요. 품목 관리의 분류 목록에 나와요." />
          <div className="space-y-3 p-4">
            <Textarea
              rows={8}
              value={categoryText}
              onChange={(e) => {
                setCategoryText(e.target.value)
                set('categories', cleanList(e.target.value.split('\n')))
              }}
            />
            <Note>목록에서 이름을 지워도 그 분류로 넣어 둔 품목은 그대로 남아요. '기타'는 목록에 없어도 쓸 수 있어요.</Note>
          </div>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="유효기간 알림" sub="입고할 때 유효기간을 적은 품목만 알려요." />
            <div className="p-4">
              <Field label="며칠 앞에서 알릴지" className="sm:w-60" help="유효기간이 이 날 수 안으로 들어오면 재고 현황과 홈의 재고 카드에 보여요. 14일 안이면 더 눈에 띄게 보여요.">
                <Input type="number" min={1} max={365} value={s.expiry_days} onChange={(e) => set('expiry_days', Math.max(1, Math.min(365, Math.round(Number(e.target.value) || 1))))} />
              </Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="단가와 재고 금액을 보는 사람" sub="수량은 직원 이상이 모두 봐요. 단가, 재고 금액, 품목 이력만 가려요." />
            <div className="space-y-3 p-4">
              <Field label="보는 사람" className="sm:w-60" help={me.role === 'owner' ? undefined : '대표원장만 바꿀 수 있어요.'}>
                <Select value={s.cost_viewer} onChange={(e) => set('cost_viewer', e.target.value === 'owner' ? 'owner' : 'admin')} disabled={me.role !== 'owner'}>
                  <option value="admin">총괄실장 이상</option>
                  <option value="owner">대표원장만</option>
                </Select>
              </Field>
            </div>
          </Card>
        </div>
      </div>
      <Note>
        재고 기록(입출고, 실사, 발주함 표시)은 실장·팀장 이상과 계정에 '재고 입출고' 표시가 있는 직원이 적어요. 표시는 [설정 &gt; 계정·권한]에서 직원마다 켜요. 품목과 시술별 재료는 실장·팀장 이상이 고쳐요.
      </Note>
    </div>
  )
}

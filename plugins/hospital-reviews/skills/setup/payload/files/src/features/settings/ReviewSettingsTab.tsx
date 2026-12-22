// 설정 > 병원 설정 > 고객 후기(후기관리 스킬): 쓰는 플랫폼, 확인할 후기 별점 기준, 시술 목록과 다른 이름.
// 병원 설정 화면 맨 위의 [저장]으로 다른 탭과 함께 저장한다. 총괄실장 이상만 저장할 수 있다(RLS).
import { useState } from 'react'
import { Card, CardHeader, Checkbox, Field, Note, Select, Textarea } from '@/components/ui'
import { DEFAULT_TREATMENTS } from '@/domain/reviewExtract'
import { REVIEW_PLATFORMS } from '@/domain/reviews'
import { ALERT_RATING_OPTIONS, treatmentsFromText, treatmentsToText, type ReviewSettings } from '@/domain/reviewSettings'

export default function ReviewSettingsTab({ value, onChange }: { value: ReviewSettings; onChange: (next: ReviewSettings) => void }) {
  const [text, setText] = useState(() => treatmentsToText(value.treatments))
  const parsed = treatmentsFromText(text)

  function setTreatments(next: string) {
    setText(next)
    onChange({ ...value, treatments: treatmentsFromText(next).list })
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="쓰는 플랫폼" sub="병원 후기가 올라오는 곳만 켜요. 끈 플랫폼의 후기는 [후기 넣기]에서 넣지 않아요." />
        <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {REVIEW_PLATFORMS.map((p) => (
            <Checkbox
              key={p}
              checked={value.platforms.includes(p)}
              onChange={(on) => {
                const next = on ? REVIEW_PLATFORMS.filter((x) => x === p || value.platforms.includes(x)) : value.platforms.filter((x) => x !== p)
                if (next.length > 0) onChange({ ...value, platforms: next })
              }}
              label={p}
            />
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="확인할 후기" sub="불만으로 나뉜 후기와, 별점이 이 점수 이하인 후기를 '확인할 후기'로 올려요. 홈 화면의 카드와 후기 목록 맨 위에 보여요." />
        <div className="p-4">
          <Field label="별점 기준" className="max-w-xs">
            <Select value={value.alert_rating} onChange={(e) => onChange({ ...value, alert_rating: Number(e.target.value) })}>
              {ALERT_RATING_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v === 0 ? '별점은 보지 않아요(불만 후기만)' : `${v}점 이하`}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="시술 목록"
          sub="후기에서 시술을 뽑을 때 써요. 한 줄에 시술 하나를 '시술 이름: 다른 이름, 다른 이름'으로 적어요. 후기의 시술 칸이나 본문에 이름이나 다른 이름이 있으면 그 시술로 세요. 위에 있는 시술부터 찾아요."
        />
        <div className="space-y-3 p-4">
          <Textarea rows={10} value={text} onChange={(e) => setTreatments(e.target.value)} placeholder={treatmentsToText(DEFAULT_TREATMENTS)} />
          {parsed.problems.length > 0 && (
            <Note tone="warn">
              {parsed.problems.map((p) => (
                <div key={p}>{p}</div>
              ))}
              <div>이 줄은 저장하지 않아요.</div>
            </Note>
          )}
          <p className="text-sm text-slate-600">시술 {parsed.list.length}개</p>
          <Note>
            다른 이름은 두 글자부터 적어요. 짧은 이름은 다른 말 안에서도 걸려요. 고친 목록은 [마케팅 &gt; 고객 후기]의 '뽑은 값'과 [뽑은 값 모아 보기]에 바로 반영돼요.
          </Note>
        </div>
      </Card>
    </div>
  )
}
